from fastapi import APIRouter

from ..deps import *  # noqa: F401,F403

router = APIRouter()

@router.post("/submissions", response_model=SubmissionOut, status_code=201)
def create_submission(payload: SubmissionCreate, db: Session = Depends(get_db), user: User = Depends(get_current_user)) -> SubmissionOut:
    station = db.get(Station, payload.station_id)
    if not station:
        raise HTTPException(status_code=404, detail="Monitoring station not found")
    if payload.device_id:
        device = db.query(Device).filter(Device.device_id == payload.device_id).first()
        if not device:
            raise HTTPException(status_code=422, detail="Device identifier is not registered")
        if device.station_id and device.station_id != payload.station_id:
            raise HTTPException(status_code=422, detail="Device is assigned to another monitoring station")
    measurement_at = _submission_datetime(payload.measurement_at)
    duplicate = db.query(SubmissionBatch).filter(SubmissionBatch.user_id == user.id, SubmissionBatch.station_id == payload.station_id, SubmissionBatch.measurement_at == measurement_at, SubmissionBatch.status != "Rejected").first()
    if duplicate:
        raise HTTPException(status_code=409, detail="A submission already exists for this user, station and measurement timestamp")
    warnings = _quality_warnings(payload)
    if any(item["severity"] == "error" for item in warnings):
        raise HTTPException(status_code=422, detail=warnings[0]["detail"])
    groundwater = payload.groundwater.model_dump(exclude_none=True) if payload.groundwater else None
    quality = payload.quality.model_dump(exclude_none=True) if payload.quality else None
    status = "Draft" if payload.save_as_draft else "Submitted"
    submission = SubmissionBatch(user_id=user.id, station_id=payload.station_id, device_id=payload.device_id, measurement_at=measurement_at, submitted_at=None if status == "Draft" else utc_now(), status=status, source=payload.source, measurement_method=payload.measurement_method, remarks=payload.remarks, groundwater_json=json.dumps(groundwater) if groundwater else None, quality_json=json.dumps(quality) if quality else None, validation_json=json.dumps(warnings))
    db.add(submission)
    db.flush()
    for warning in warnings:
        db.add(DataQualityResult(submission_id=submission.id, severity=warning["severity"], code=warning["code"], field=warning.get("field"), detail=warning["detail"]))
    if status != "Draft":
        db.add(SubmissionReview(submission_id=submission.id, reviewer_id=user.id, from_status=None, to_status="Submitted", reason="User submission received"))
        db.add(Alert(owner_id=user.id, station_id=payload.station_id, severity="info", title="New monitoring submission", detail=f"Submission {submission.id} is awaiting administrator review."))
        contact = db.query(UserContact).filter(UserContact.user_id == user.id).first()
        if contact:
            contact.last_submission_at = utc_now()
    db.add(AuditEvent(user_id=user.id, event_type="submission.created", detail=json.dumps({"submission_id": submission.id, "status": status, "warnings": len(warnings)})))
    db.commit()
    db.refresh(submission)
    return as_submission(submission)


@router.get("/submissions/mine", response_model=SubmissionListResponse)
def list_my_submissions(status: str | None = None, limit: int = Query(default=50, ge=1, le=200), offset: int = Query(default=0, ge=0), db: Session = Depends(get_db), user: User = Depends(get_current_user)) -> SubmissionListResponse:
    query = db.query(SubmissionBatch).filter(SubmissionBatch.user_id == user.id)
    if status:
        query = query.filter(SubmissionBatch.status == status)
    total = query.count()
    items = query.order_by(SubmissionBatch.created_at.desc()).offset(offset).limit(limit).all()
    return SubmissionListResponse(items=[as_submission(item) for item in items], total=total)


@router.get("/submissions/{submission_id}", response_model=SubmissionOut)
def get_submission(submission_id: str, db: Session = Depends(get_db), user: User = Depends(get_current_user)) -> SubmissionOut:
    submission = db.get(SubmissionBatch, submission_id)
    if not submission or (submission.user_id != user.id and user.role != "admin"):
        raise HTTPException(status_code=404, detail="Submission not found")
    return as_submission(submission)


@router.post("/submissions/{submission_id}/correction", response_model=SubmissionOut, status_code=201)
def submit_correction(submission_id: str, payload: SubmissionCreate, db: Session = Depends(get_db), user: User = Depends(get_current_user)) -> SubmissionOut:
    original = db.get(SubmissionBatch, submission_id)
    if not original or (original.user_id != user.id and user.role != "admin"):
        raise HTTPException(status_code=404, detail="Submission not found")
    if original.status not in ("Correction Requested", "Rejected", "Draft"):
        raise HTTPException(status_code=409, detail="Only a draft, rejected, or correction-requested submission can be corrected")
    payload = payload.model_copy(update={"save_as_draft": False, "station_id": original.station_id, "device_id": payload.device_id or original.device_id})
    measurement_at = _submission_datetime(payload.measurement_at)
    warnings = _quality_warnings(payload)
    groundwater = payload.groundwater.model_dump(exclude_none=True) if payload.groundwater else None
    quality = payload.quality.model_dump(exclude_none=True) if payload.quality else None
    version = (db.query(SubmissionBatch).filter(SubmissionBatch.parent_submission_id == original.id).count() + 2)
    submission = SubmissionBatch(user_id=original.user_id, station_id=original.station_id, device_id=payload.device_id, measurement_at=measurement_at, submitted_at=utc_now(), status="Submitted", source=payload.source, measurement_method=payload.measurement_method, remarks=payload.remarks, groundwater_json=json.dumps(groundwater) if groundwater else None, quality_json=json.dumps(quality) if quality else None, validation_json=json.dumps(warnings), version=version, parent_submission_id=original.id)
    db.add(submission)
    db.flush()
    db.add(SubmissionReview(submission_id=submission.id, reviewer_id=user.id, from_status=original.status, to_status="Submitted", reason="Correction submitted"))
    db.add(Alert(owner_id=original.user_id, station_id=original.station_id, severity="info", title="Corrected submission received", detail=f"Submission {submission.id} supersedes {original.id}."))
    db.add(AuditEvent(user_id=user.id, event_type="submission.corrected", detail=json.dumps({"submission_id": submission.id, "parent_submission_id": original.id})))
    db.commit()
    db.refresh(submission)
    return as_submission(submission)


@router.post("/submissions/{submission_id}/attachments")
async def upload_submission_attachment(submission_id: str, file: UploadFile = File(...), db: Session = Depends(get_db), user: User = Depends(get_current_user)) -> dict:
    submission = db.get(SubmissionBatch, submission_id)
    if not submission or (submission.user_id != user.id and user.role != "admin"):
        raise HTTPException(status_code=404, detail="Submission not found")
    allowed_types = {"text/csv", "application/pdf", "text/plain", "application/vnd.ms-excel", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "image/jpeg", "image/png", "image/webp"}
    if file.content_type not in allowed_types:
        raise HTTPException(status_code=422, detail="Only CSV, PDF, text, Excel, JPEG, PNG, or WebP attachments are allowed")
    content = await file.read(settings.max_upload_mb * 1024 * 1024 + 1)
    if len(content) > settings.max_upload_mb * 1024 * 1024:
        raise HTTPException(status_code=413, detail=f"Attachment exceeds {settings.max_upload_mb} MB")
    safe_suffix = Path(file.filename or "attachment").suffix.lower()
    if safe_suffix not in {".csv", ".pdf", ".txt", ".xls", ".xlsx", ".jpg", ".jpeg", ".png", ".webp"}:
        raise HTTPException(status_code=422, detail="Unsupported attachment extension")
    if safe_suffix in {".jpg", ".jpeg", ".png", ".webp"}:
        try:
            content, safe_suffix = sanitize_image_upload(content, safe_suffix)
        except Exception as error:
            raise HTTPException(status_code=422, detail="Image could not be decoded and sanitized") from error
    signatures = {".pdf": b"%PDF", ".png": b"\x89PNG\r\n\x1a\n", ".jpg": b"\xff\xd8\xff", ".jpeg": b"\xff\xd8\xff", ".webp": b"RIFF"}
    signature = signatures.get(safe_suffix)
    if signature and not content.startswith(signature):
        raise HTTPException(status_code=422, detail="File content does not match its extension")
    upload_dir = Path(settings.upload_dir)
    upload_dir.mkdir(parents=True, exist_ok=True)
    target = upload_dir / f"{submission.id}-{secrets.token_hex(8)}{safe_suffix}"
    target.write_bytes(content)
    attachment = SubmissionAttachment(submission_id=submission.id, filename=Path(file.filename or "attachment").name[:255], content_type=file.content_type or "application/octet-stream", size_bytes=len(content), storage_path=str(target), sha256=hashlib.sha256(content).hexdigest())
    db.add(attachment)
    db.add(AuditEvent(user_id=user.id, event_type="submission.attachment_uploaded", detail=json.dumps({"submission_id": submission.id, "filename": attachment.filename})))
    db.commit()
    return {"id": attachment.id, "filename": attachment.filename, "size_bytes": attachment.size_bytes, "status": "stored"}


@router.get("/submissions/{submission_id}/attachments")
def list_submission_attachments(submission_id: str, db: Session = Depends(get_db), user: User = Depends(get_current_user)) -> list[dict]:
    submission = db.get(SubmissionBatch, submission_id)
    if not submission or (submission.user_id != user.id and user.role != "admin"):
        raise HTTPException(status_code=404, detail="Submission not found")
    return [{"id": item.id, "filename": item.filename, "content_type": item.content_type, "size_bytes": item.size_bytes} for item in db.query(SubmissionAttachment).filter(SubmissionAttachment.submission_id == submission_id).all()]


@router.get("/submissions/{submission_id}/attachments/{attachment_id}")
def download_submission_attachment(submission_id: str, attachment_id: str, db: Session = Depends(get_db), user: User = Depends(get_current_user)) -> FileResponse:
    submission = db.get(SubmissionBatch, submission_id)
    attachment = db.get(SubmissionAttachment, attachment_id)
    if not submission or not attachment or attachment.submission_id != submission_id or (submission.user_id != user.id and user.role != "admin"):
        raise HTTPException(status_code=404, detail="Attachment not found")
    path = Path(attachment.storage_path)
    if not path.is_file():
        raise HTTPException(status_code=404, detail="Attachment file is unavailable")
    return FileResponse(path, media_type=attachment.content_type, filename=attachment.filename)

