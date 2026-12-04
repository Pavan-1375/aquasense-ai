from fastapi import APIRouter

from ..deps import *  # noqa: F401,F403

router = APIRouter()

@router.post("/admin/reminders/test")
def test_reminder(user_id: str | None = None, db: Session = Depends(get_db), admin: User = Depends(require_admin)) -> dict:
    target_id = user_id or admin.id
    schedule = db.query(ReminderSchedule).filter(ReminderSchedule.user_id == target_id).first()
    if not schedule:
        target = db.get(User, target_id)
        contact = db.query(UserContact).filter(UserContact.user_id == target_id).first() if target else None
        if not target or not contact:
            raise HTTPException(status_code=404, detail="User contact profile not found")
        schedule = ensure_schedule(db, target, contact)
    schedule.next_run_at = utc_now() - timedelta(seconds=1)
    # SessionLocal deliberately disables autoflush. Persist the temporary due
    # timestamp before the reminder worker queries due schedules.
    db.flush()
    delivered = run_reminder_cycle(db, force_user_id=target_id)
    db.add(AuditEvent(user_id=admin.id, event_type="reminders.tested", detail=json.dumps({"user_id": target_id, "delivered": delivered})))
    db.commit()
    return {"status": "processed", "user_id": target_id, "delivered": delivered, "note": "Development mode records simulated delivery; it does not send real messages."}


@router.get("/admin/submissions", response_model=SubmissionListResponse)
def admin_submissions(status: str | None = None, user_id: str | None = None, station_id: str | None = None, limit: int = Query(default=100, ge=1, le=500), offset: int = Query(default=0, ge=0), db: Session = Depends(get_db), admin: User = Depends(require_admin)) -> SubmissionListResponse:
    query = db.query(SubmissionBatch)
    if status:
        query = query.filter(SubmissionBatch.status == status)
    if user_id:
        query = query.filter(SubmissionBatch.user_id == user_id)
    if station_id:
        query = query.filter(SubmissionBatch.station_id == station_id)
    total = query.count()
    items = query.order_by(SubmissionBatch.created_at.desc()).offset(offset).limit(limit).all()
    return SubmissionListResponse(items=[as_submission(item) for item in items], total=total)


@router.post("/admin/submissions/{submission_id}/review", response_model=SubmissionOut)
def review_submission(submission_id: str, payload: SubmissionReviewIn, db: Session = Depends(get_db), admin: User = Depends(require_admin)) -> SubmissionOut:
    submission = db.get(SubmissionBatch, submission_id)
    if not submission:
        raise HTTPException(status_code=404, detail="Submission not found")
    if payload.status in ("Rejected", "Correction Requested") and not payload.reason:
        raise HTTPException(status_code=422, detail="A reason is required for rejection or correction requests")
    previous = submission.status
    submission.status = payload.status
    submission.review_feedback = payload.reason
    submission.reviewed_by = admin.id
    submission.reviewed_at = utc_now()
    db.add(SubmissionReview(submission_id=submission.id, reviewer_id=admin.id, from_status=previous, to_status=payload.status, reason=payload.reason))
    db.add(AuditEvent(user_id=admin.id, event_type="submission.reviewed", detail=json.dumps({"submission_id": submission.id, "from": previous, "to": payload.status})))
    if payload.status == "Approved":
        _persist_quality_and_groundwater(db, submission)
    db.commit()
    db.refresh(submission)
    return as_submission(submission)


@router.get("/admin/stats", response_model=AdminStats)
def admin_stats(db: Session = Depends(get_db), admin: User = Depends(require_admin)) -> AdminStats:
    total_submissions = db.query(SubmissionBatch).count()
    return AdminStats(
        total_users=db.query(User).count(),
        verified_users=db.query(UserContact).filter(UserContact.email_verified.is_(True), UserContact.mobile_verified.is_(True)).count(),
        active_stations=db.query(Station).count(),
        total_submissions=total_submissions,
        awaiting_review=db.query(SubmissionBatch).filter(SubmissionBatch.status.in_(["Submitted", "Under Review"])).count(),
        approved_submissions=db.query(SubmissionBatch).filter(SubmissionBatch.status == "Approved").count(),
        rejected_submissions=db.query(SubmissionBatch).filter(SubmissionBatch.status == "Rejected").count(),
        failed_reminders=db.query(NotificationDelivery).filter(NotificationDelivery.status.in_(["failed", "blocked_unverified"])).count(),
        warning_count=db.query(DataQualityResult).filter(DataQualityResult.severity != "error").count(),
    )


@router.get("/admin/users", response_model=list[UserOut])
def admin_users(limit: int = Query(default=200, ge=1, le=500), db: Session = Depends(get_db), admin: User = Depends(require_admin)) -> list[UserOut]:
    users = db.query(User).order_by(User.created_at.asc()).limit(limit).all()
    contacts = {contact.user_id: contact for contact in db.query(UserContact).filter(UserContact.user_id.in_([user.id for user in users])).all()}
    return [as_user(user, contacts.get(user.id)) for user in users]


@router.patch("/admin/users/{user_id}/role", response_model=UserOut)
def update_user_role(user_id: str, payload: AccountRoleUpdate, db: Session = Depends(get_db), admin: User = Depends(require_admin)) -> UserOut:
    target = db.get(User, user_id)
    if not target:
        raise HTTPException(status_code=404, detail="User not found")
    if target.id == admin.id and payload.role != "admin":
        raise HTTPException(status_code=409, detail="You cannot remove your own administrator role")
    target.role = payload.role
    db.add(AuditEvent(user_id=admin.id, event_type="user.role_changed", detail=json.dumps({"target_user_id": target.id, "role": payload.role})))
    db.commit()
    db.refresh(target)
    return as_user(target, db.query(UserContact).filter(UserContact.user_id == target.id).first())


@router.get("/admin/notifications", response_model=list[NotificationDeliveryOut])
def admin_notifications(limit: int = Query(default=100, ge=1, le=500), db: Session = Depends(get_db), admin: User = Depends(require_admin)) -> list[NotificationDelivery]:
    return db.query(NotificationDelivery).order_by(NotificationDelivery.scheduled_at.desc()).limit(limit).all()


@router.get("/admin/measurements", response_model=list[MeasurementOut])
def admin_measurements(status: str = "pending_review", limit: int = Query(default=200, ge=1, le=2000), db: Session = Depends(get_db), admin: User = Depends(require_admin)) -> list[Measurement]:
    return db.query(Measurement).filter(Measurement.quality_status == status).order_by(desc(Measurement.timestamp)).limit(limit).all()


@router.get("/admin/measurements/live", response_model=list[MeasurementOut])
def admin_live_measurements(limit: int = Query(default=20, ge=1, le=100), db: Session = Depends(get_db), admin: User = Depends(require_admin)) -> list[Measurement]:
    recent = db.query(Measurement).filter(
        Measurement.source == "http",
        Measurement.quality_status == "pending_review",
        Measurement.created_at >= utc_now() - timedelta(seconds=10),
    ).order_by(desc(Measurement.created_at)).limit(2000).all()
    return _latest_measurement_per_device(recent, limit)


@router.post("/admin/measurements/{measurement_id}/review", response_model=MeasurementOut)
async def review_measurement(measurement_id: str, payload: SubmissionReviewIn, db: Session = Depends(get_db), admin: User = Depends(require_admin)) -> Measurement:
    if payload.status not in {"Approved", "Rejected"}:
        raise HTTPException(status_code=422, detail="Live readings can only be approved or rejected")
    measurement = db.get(Measurement, measurement_id)
    if not measurement:
        raise HTTPException(status_code=404, detail="Measurement not found")
    measurement.quality_status = "reviewed" if payload.status == "Approved" else "rejected"
    pending_title = f"Device review required · {measurement.device_id}"
    pending_alerts = db.query(Alert).filter(Alert.title == pending_title, Alert.state == "active").all()
    for alert in pending_alerts:
        alert.state = "resolved"
        alert.resolved_at = utc_now()
    db.add(Alert(owner_id=measurement.owner_id, station_id=measurement.station_id, severity="info", title=f"Device reading {payload.status.lower()} · {measurement.device_id}", detail=f"Measurement {measurement.id} was {payload.status.lower()} by the administrator."))
    db.add(AuditEvent(user_id=admin.id, event_type="measurement.reviewed", detail=json.dumps({"measurement_id": measurement.id, "status": payload.status, "reason": payload.reason})))
    db.commit()
    db.refresh(measurement)
    await socket_manager.broadcast({"event": "measurement.reviewed", "measurement": MeasurementOut.model_validate(measurement).model_dump(mode="json")})
    return measurement

