from fastapi import APIRouter

from ..deps import *  # noqa: F401,F403

router = APIRouter()

@router.get("/reminders", response_model=ReminderScheduleOut)
def get_reminder_schedule(db: Session = Depends(get_db), user: User = Depends(get_current_user)) -> ReminderScheduleOut:
    contact = db.query(UserContact).filter(UserContact.user_id == user.id).first()
    if not contact:
        raise HTTPException(status_code=404, detail="Contact profile not found")
    schedule = ensure_schedule(db, user, contact)
    db.commit()
    return as_schedule(schedule)


@router.put("/reminders", response_model=ReminderScheduleOut)
def update_reminder_schedule(payload: ReminderScheduleIn, db: Session = Depends(get_db), user: User = Depends(get_current_user)) -> ReminderScheduleOut:
    contact = db.query(UserContact).filter(UserContact.user_id == user.id).first()
    if not contact:
        raise HTTPException(status_code=404, detail="Contact profile not found")
    schedule = ensure_schedule(db, user, contact)
    schedule.enabled = payload.enabled and contact.reminder_consent
    schedule.weekday = payload.weekday
    schedule.local_time = payload.local_time
    schedule.timezone = payload.timezone
    schedule.channels_json = json.dumps(payload.channels)
    schedule.next_run_at = next_occurrence(schedule) if schedule.enabled else None
    contact.timezone = payload.timezone
    contact.preferred_reminder_channel = "both" if len(payload.channels) == 2 else payload.channels[0]
    db.add(AuditEvent(user_id=user.id, event_type="reminders.updated", detail=json.dumps(payload.model_dump())))
    db.commit()
    db.refresh(schedule)
    return as_schedule(schedule)


@router.get("/notifications", response_model=list[NotificationDeliveryOut])
def list_notifications(limit: int = Query(default=100, ge=1, le=500), db: Session = Depends(get_db), user: User = Depends(get_current_user)) -> list[NotificationDelivery]:
    return db.query(NotificationDelivery).filter(NotificationDelivery.user_id == user.id).order_by(NotificationDelivery.scheduled_at.desc()).limit(limit).all()

