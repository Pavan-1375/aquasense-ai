from fastapi import APIRouter

from ..deps import *  # noqa: F401,F403

router = APIRouter()

@router.post("/auth/signup", response_model=AuthResponse, status_code=201)
def signup(payload: UserCreate, response: Response, db: Session = Depends(get_db)) -> AuthResponse:
    if db.query(User).filter(User.email == payload.email).first():
        raise HTTPException(status_code=409, detail="An account with this email already exists")
    if db.query(UserContact).filter(UserContact.mobile_e164 == payload.mobile_number).first():
        raise HTTPException(status_code=409, detail="An account with this mobile number already exists")
    has_active_admin = db.query(User).filter(User.role == "admin", User.is_active.is_(True)).first() is not None
    bootstrap_email = settings.bootstrap_admin_email.strip().lower()
    if settings.app_env.lower() == "production" and not has_active_admin:
        if not bootstrap_email:
            raise HTTPException(status_code=503, detail="Initial administrator email is not configured. Set BOOTSTRAP_ADMIN_EMAIL before account creation.")
        if payload.email != bootstrap_email:
            raise HTTPException(status_code=403, detail="The initial production account must use the configured administrator email")
    bootstrap_admin = not has_active_admin and (settings.app_env.lower() != "production" or payload.email == bootstrap_email)
    role = "admin" if bootstrap_admin else "user"
    user = User(name=payload.name.strip(), email=payload.email, password_hash=hash_password(payload.password), role=role)
    db.add(user)
    db.flush()
    contact = UserContact(
        user_id=user.id,
        mobile_e164=payload.mobile_number,
        reminder_consent=payload.reminder_consent,
        preferred_reminder_channel=payload.preferred_reminder_channel,
        timezone=payload.timezone,
    )
    db.add(contact)
    db.flush()
    schedule = ensure_schedule(db, user, contact)
    schedule.enabled = payload.reminder_consent
    db.add(AuditEvent(user_id=user.id, event_type="auth.signup", detail=json.dumps({"role": role})))
    db.commit()
    db.refresh(user)
    token = issue_token(db, user)
    csrf = secrets.token_urlsafe(32)
    cross_site = settings.app_env.lower() == "production"
    response.set_cookie("aquasense_session", token, httponly=True, secure=cross_site, samesite="none" if cross_site else "lax", max_age=604800, path="/")
    response.set_cookie("aquasense_csrf", csrf, httponly=False, secure=cross_site, samesite="none" if cross_site else "lax", max_age=604800, path="/")
    return AuthResponse(user=as_user(user, contact), csrf_token=csrf)


@router.post("/auth/signin", response_model=AuthResponse)
def signin(payload: SignIn, response: Response, db: Session = Depends(get_db)) -> AuthResponse:
    user = db.query(User).filter(User.email == payload.email).first()
    if not user or not verify_password(payload.password, user.password_hash):
        raise HTTPException(status_code=401, detail="Email or password is incorrect")
    token = issue_token(db, user)
    csrf = secrets.token_urlsafe(32)
    cross_site = settings.app_env.lower() == "production"
    response.set_cookie("aquasense_session", token, httponly=True, secure=cross_site, samesite="none" if cross_site else "lax", max_age=604800, path="/")
    response.set_cookie("aquasense_csrf", csrf, httponly=False, secure=cross_site, samesite="none" if cross_site else "lax", max_age=604800, path="/")
    return AuthResponse(user=as_user(user, db.query(UserContact).filter(UserContact.user_id == user.id).first()), csrf_token=csrf)


@router.post("/auth/forgot-password")
def forgot_password(payload: ForgotPassword, db: Session = Depends(get_db)) -> dict:
    user = db.query(User).filter(User.email == payload.email).first()
    response = {"status": "accepted", "channel": payload.channel, "message": "If the account exists, recovery instructions are ready."}
    if not user:
        return response
    expires_at = datetime.now(timezone.utc).replace(tzinfo=None) + timedelta(minutes=30)
    if payload.channel == "email":
        token = secrets.token_urlsafe(32)
        db.add(PasswordResetToken(token=token, user_id=user.id, expires_at=expires_at))
        reset_link = f"{settings.app_base_url}/?reset_token={token}"
        if settings.app_env != "production":
            response["development_link"] = reset_link
            response["development_token"] = token
            response["message"] = "Development fallback: use the reset link below. Configure email delivery for production."
        else:
            try:
                send_reset_email(user.email, reset_link)
            except RuntimeError:
                raise HTTPException(status_code=503, detail="Email recovery delivery is not configured")
    else:
        code = f"{secrets.randbelow(1_000_000):06d}"
        db.add(PasswordRecoveryCode(user_id=user.id, code_hash=_otp_hash(code), expires_at=expires_at))
        if settings.app_env != "production":
            response["development_otp"] = code
            response["message"] = "Development fallback: use the returned SMS OTP. Configure an SMS provider for production."
        else:
            contact = db.query(UserContact).filter(UserContact.user_id == user.id).first()
            if not contact:
                raise HTTPException(status_code=400, detail="No registered mobile number is available")
            try:
                send_reset_sms(contact.mobile_e164, code)
            except RuntimeError:
                raise HTTPException(status_code=503, detail="SMS recovery delivery is not configured")
    db.commit()
    return response


@router.post("/auth/reset-password")
def reset_password(payload: ResetPassword, db: Session = Depends(get_db)) -> dict:
    reset = db.get(PasswordResetToken, payload.token)
    now = datetime.now(timezone.utc).replace(tzinfo=None)
    if not reset or reset.used or reset.expires_at < now:
        raise HTTPException(status_code=400, detail="Reset token is invalid or expired")
    user = db.get(User, reset.user_id)
    if not user:
        raise HTTPException(status_code=400, detail="Reset token is invalid")
    user.password_hash = hash_password(payload.new_password)
    reset.used = True
    db.query(SessionToken).filter(SessionToken.user_id == user.id).delete(synchronize_session=False)
    db.commit()
    return {"status": "password_reset", "message": "Password updated. Sign in with the new password."}


@router.post("/auth/reset-password-sms")
def reset_password_sms(payload: SmsPasswordReset, db: Session = Depends(get_db)) -> dict:
    user = db.query(User).filter(User.email == payload.email).first()
    recovery = db.query(PasswordRecoveryCode).filter(PasswordRecoveryCode.user_id == (user.id if user else ""), PasswordRecoveryCode.used.is_(False)).order_by(PasswordRecoveryCode.created_at.desc()).first()
    now = utc_now()
    if not recovery or recovery.expires_at < now or recovery.attempts >= 5:
        raise HTTPException(status_code=400, detail="SMS OTP is invalid or expired")
    recovery.attempts += 1
    if recovery.code_hash != _otp_hash(payload.otp):
        db.commit()
        raise HTTPException(status_code=400, detail="SMS OTP is invalid")
    recovery.used = True
    user.password_hash = hash_password(payload.new_password)
    db.query(SessionToken).filter(SessionToken.user_id == user.id).delete(synchronize_session=False)
    db.commit()
    return {"status": "password_reset", "message": "Password updated. Sign in with the new password."}


@router.get("/auth/me", response_model=UserOut)
def me(user: User = Depends(get_current_user), db: Session = Depends(get_db)) -> UserOut:
    return as_user(user, db.query(UserContact).filter(UserContact.user_id == user.id).first())


@router.post("/auth/logout")
def logout(response: Response, authorization: Annotated[str | None, Header()] = None, session_cookie: Annotated[str | None, Cookie(alias="aquasense_session")] = None, user: User = Depends(get_current_user), db: Session = Depends(get_db)) -> dict:
    token = authorization.split(" ", 1)[1].strip() if authorization and authorization.lower().startswith("bearer ") else session_cookie
    if token:
        session = db.get(SessionToken, token)
        if session:
            db.delete(session)
            db.commit()
    response.delete_cookie("aquasense_session", path="/")
    response.delete_cookie("aquasense_csrf", path="/")
    return {"status": "signed_out", "user_id": user.id}


@router.patch("/profile", response_model=UserOut)
def update_profile(payload: ProfileUpdate, db: Session = Depends(get_db), user: User = Depends(get_current_user)) -> UserOut:
    contact = db.query(UserContact).filter(UserContact.user_id == user.id).first()
    if payload.name is not None:
        user.name = payload.name.strip()
    if contact:
        values = payload.model_dump(exclude_none=True)
        values.pop("name", None)
        for key, value in values.items():
            setattr(contact, key, value)
        if payload.reminder_consent is not None:
            schedule = ensure_schedule(db, user, contact)
            schedule.enabled = payload.reminder_consent
            if payload.reminder_consent and not schedule.next_run_at:
                schedule.next_run_at = next_occurrence(schedule)
    db.add(AuditEvent(user_id=user.id, event_type="profile.updated", detail=json.dumps(payload.model_dump(exclude_none=True))))
    db.commit()
    db.refresh(user)
    return as_user(user, contact)


@router.delete("/account")
def delete_account(db: Session = Depends(get_db), user: User = Depends(get_current_user)) -> dict:
    # Preserve audit history but remove the account and its directly owned data.
    if user.role == "admin" and db.query(User).filter(User.role == "admin", User.id != user.id, User.is_active.is_(True)).count() == 0:
        raise HTTPException(status_code=409, detail="Promote another active administrator before deleting the last administrator account")
    owned_submissions = db.query(SubmissionBatch).filter(SubmissionBatch.user_id == user.id).all()
    submission_ids = [item.id for item in owned_submissions]
    if submission_ids:
        db.query(ModelExecutionRecord).filter(ModelExecutionRecord.submission_id.in_(submission_ids)).delete(synchronize_session=False)
        db.query(SubmissionReview).filter(SubmissionReview.submission_id.in_(submission_ids)).delete(synchronize_session=False)
        db.query(DataQualityResult).filter(DataQualityResult.submission_id.in_(submission_ids)).delete(synchronize_session=False)
        attachments = db.query(SubmissionAttachment).filter(SubmissionAttachment.submission_id.in_(submission_ids)).all()
        for attachment in attachments:
            try:
                Path(attachment.storage_path).unlink(missing_ok=True)
            except OSError:
                pass
        db.query(SubmissionAttachment).filter(SubmissionAttachment.submission_id.in_(submission_ids)).delete(synchronize_session=False)
        db.query(SubmissionBatch).filter(SubmissionBatch.id.in_(submission_ids)).delete(synchronize_session=False)
    # Preserve review history while detaching personal identifiers.
    db.query(SubmissionReview).filter(SubmissionReview.reviewer_id == user.id).update({SubmissionReview.reviewer_id: None}, synchronize_session=False)
    db.query(SubmissionBatch).filter(SubmissionBatch.reviewed_by == user.id).update({SubmissionBatch.reviewed_by: None}, synchronize_session=False)
    db.query(Measurement).filter(Measurement.owner_id == user.id).delete(synchronize_session=False)
    db.query(QualityObservation).filter(QualityObservation.owner_id == user.id).delete(synchronize_session=False)
    db.query(Alert).filter(Alert.owner_id == user.id).delete(synchronize_session=False)
    db.query(ReminderSchedule).filter(ReminderSchedule.user_id == user.id).delete(synchronize_session=False)
    db.query(NotificationDelivery).filter(NotificationDelivery.user_id == user.id).delete(synchronize_session=False)
    db.query(VerificationCode).filter(VerificationCode.user_id == user.id).delete(synchronize_session=False)
    db.query(PasswordRecoveryCode).filter(PasswordRecoveryCode.user_id == user.id).delete(synchronize_session=False)
    db.query(PasswordResetToken).filter(PasswordResetToken.user_id == user.id).delete(synchronize_session=False)
    db.query(SessionToken).filter(SessionToken.user_id == user.id).delete(synchronize_session=False)
    db.query(UserContact).filter(UserContact.user_id == user.id).delete(synchronize_session=False)
    db.query(Station).filter(Station.owner_id == user.id).update({Station.owner_id: None}, synchronize_session=False)
    db.query(AuditEvent).filter(AuditEvent.user_id == user.id).update({AuditEvent.user_id: None}, synchronize_session=False)
    user_id = user.id
    db.delete(user)
    db.commit()
    return {"status": "deleted", "user_id": user_id}


@router.post("/verification/request")
def request_verification(payload: VerificationRequest, db: Session = Depends(get_db), user: User = Depends(get_current_user)) -> dict:
    contact = db.query(UserContact).filter(UserContact.user_id == user.id).first()
    if not contact:
        raise HTTPException(status_code=404, detail="Contact profile not found")
    if payload.channel == "email" and contact.email_verified:
        return {"status": "already_verified", "channel": payload.channel}
    if payload.channel == "mobile" and contact.mobile_verified:
        return {"status": "already_verified", "channel": payload.channel}
    code = _otp_code()
    verification = VerificationCode(user_id=user.id, channel=payload.channel, code_hash=_otp_hash(code), expires_at=utc_now() + timedelta(minutes=10))
    db.add(verification)
    db.commit()
    response = {"status": "accepted", "channel": payload.channel, "message": "Verification is queued. Configure an email or SMS provider for real delivery."}
    if settings.app_env != "production":
        response["development_code"] = code
        response["message"] = "Development fallback: use the returned code. No real message was sent."
    return response


@router.post("/verification/confirm", response_model=UserOut)
def confirm_verification(payload: VerificationConfirm, db: Session = Depends(get_db), user: User = Depends(get_current_user)) -> UserOut:
    verification = db.query(VerificationCode).filter(VerificationCode.user_id == user.id, VerificationCode.channel == payload.channel, VerificationCode.used.is_(False)).order_by(VerificationCode.created_at.desc()).first()
    if not verification or verification.expires_at < utc_now():
        raise HTTPException(status_code=400, detail="Verification code is invalid or expired")
    verification.attempts += 1
    if verification.attempts > 5 or verification.code_hash != _otp_hash(payload.code):
        db.commit()
        raise HTTPException(status_code=400, detail="Verification code is invalid")
    verification.used = True
    contact = db.query(UserContact).filter(UserContact.user_id == user.id).first()
    if not contact:
        raise HTTPException(status_code=404, detail="Contact profile not found")
    if payload.channel == "email":
        contact.email_verified = True
    else:
        contact.mobile_verified = True
    db.add(AuditEvent(user_id=user.id, event_type=f"contact.{payload.channel}_verified"))
    db.commit()
    return as_user(user, contact)

