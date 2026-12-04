from datetime import datetime, timedelta, timezone
import csv
import hashlib
import io
import json
from pathlib import Path
import secrets
from typing import Annotated

from fastapi import APIRouter, Cookie, Depends, File, Header, HTTPException, Query, Request, UploadFile, WebSocket, WebSocketDisconnect
from fastapi.responses import FileResponse, StreamingResponse
from fastapi import Response
from sqlalchemy import desc, text
from sqlalchemy.orm import Session

from ..config import get_settings
from ..db import get_db
from ..models import (
    Alert,
    AuditEvent,
    DataQualityResult,
    Device,
    Measurement,
    ModelExecutionRecord,
    NotificationDelivery,
    PasswordResetToken,
    PasswordRecoveryCode,
    QualityObservation,
    ReminderSchedule,
    SessionToken,
    Station,
    SubmissionAttachment,
    SubmissionBatch,
    SubmissionReview,
    User,
    UserContact,
    VerificationCode,
    utc_now,
)
from ..schemas import (
    AdvisorRequest,
    AdvisorResponse,
    AlertOut,
    AlertStateUpdate,
    AccountRoleUpdate,
    AuthResponse,
    DashboardResponse,
    DeviceCreate,
    DeviceOut,
    DeviceUpdate,
    ForgotPassword,
    GroundwaterSubmission,
    MeasurementIn,
    MeasurementOut,
    LocationSyncIn,
    NotificationDeliveryOut,
    ProfileUpdate,
    QualityObservationIn,
    QualityObservationOut,
    ReminderScheduleIn,
    ReminderScheduleOut,
    SignIn,
    ResetPassword,
    SmsPasswordReset,
    SubmissionCreate,
    SubmissionListResponse,
    SubmissionOut,
    SubmissionReviewIn,
    StationCreate,
    StationOut,
    AdminStats,
    UserCreate,
    UserOut,
    VerificationConfirm,
    VerificationRequest,
)
from ..security import get_current_user, hash_password, issue_token, require_admin, verify_password
from ..services.forecast import fallback_forecast
from ..services.ingestion import save_measurement, save_measurement_with_key
from ..services.quality import calculate_wqi
from ..services.uploads import sanitize_image_upload
from ml.quality_inference import predict_quality
from ..services.reminders import ensure_schedule, next_occurrence, run_reminder_cycle
from ..services.recovery_delivery import send_reset_email, send_reset_sms


PROJECT_ROOT = Path(__file__).resolve().parents[3]
QUALITY_MODEL_DIR = PROJECT_ROOT / "ml" / "artifacts"
settings = get_settings()


class SocketManager:
    def __init__(self) -> None:
        self.connections: list[tuple[WebSocket, str]] = []

    async def connect(self, websocket: WebSocket, user_id: str) -> None:
        await websocket.accept()
        self.connections.append((websocket, user_id))

    def disconnect(self, websocket: WebSocket) -> None:
        self.connections = [(connection, user_id) for connection, user_id in self.connections if connection is not websocket]

    async def broadcast(self, payload: dict) -> None:
        owner_id = payload.get("measurement", {}).get("owner_id")
        for websocket, user_id in list(self.connections):
            role = getattr(websocket.state, "aquasense_role", "user")
            if role != "admin" and (not owner_id or user_id != owner_id):
                continue
            try:
                await websocket.send_json(payload)
            except Exception:
                self.disconnect(websocket)


socket_manager = SocketManager()


def as_user(user: User, contact: UserContact | None = None) -> UserOut:
    return UserOut(
        id=user.id,
        name=user.name,
        email=user.email,
        role=user.role,
        created_at=user.created_at,
        mobile_number=contact.mobile_e164 if contact else None,
        email_verified=contact.email_verified if contact else False,
        mobile_verified=contact.mobile_verified if contact else False,
        account_status=contact.account_status if contact else "active",
        reminder_consent=contact.reminder_consent if contact else False,
        preferred_reminder_channel=contact.preferred_reminder_channel if contact else "email",
        timezone=contact.timezone if contact else "Asia/Kolkata",
    )


def as_submission(submission: SubmissionBatch) -> SubmissionOut:
    return SubmissionOut(
        id=submission.id,
        user_id=submission.user_id,
        station_id=submission.station_id,
        device_id=submission.device_id,
        measurement_at=submission.measurement_at,
        submitted_at=submission.submitted_at,
        status=submission.status,
        source=submission.source,
        measurement_method=submission.measurement_method,
        remarks=submission.remarks,
        groundwater=json.loads(submission.groundwater_json) if submission.groundwater_json else None,
        quality=json.loads(submission.quality_json) if submission.quality_json else None,
        validation_warnings=json.loads(submission.validation_json or "[]"),
        review_feedback=submission.review_feedback,
        reviewed_by=submission.reviewed_by,
        reviewed_at=submission.reviewed_at,
        version=submission.version,
        parent_submission_id=submission.parent_submission_id,
        created_at=submission.created_at,
        updated_at=submission.updated_at,
    )


def as_schedule(schedule: ReminderSchedule) -> ReminderScheduleOut:
    return ReminderScheduleOut(
        id=schedule.id,
        user_id=schedule.user_id,
        enabled=schedule.enabled,
        weekday=schedule.weekday,
        local_time=schedule.local_time,
        timezone=schedule.timezone,
        channels=json.loads(schedule.channels_json or "[]"),
        next_run_at=schedule.next_run_at,
        last_run_at=schedule.last_run_at,
    )


def _otp_hash(code: str) -> str:
    return hashlib.sha256(f"{settings.secret_key}:{code}".encode()).hexdigest()


def _otp_code() -> str:
    return f"{secrets.randbelow(1_000_000):06d}"


def _quality_warnings(payload: SubmissionCreate) -> list[dict[str, str]]:
    warnings: list[dict[str, str]] = []
    if payload.measurement_at.replace(tzinfo=None) > utc_now() + timedelta(minutes=10):
        warnings.append({"severity": "warning", "code": "future_timestamp", "field": "measurement_at", "detail": "Measurement timestamp is in the future."})
    if payload.measurement_at.replace(tzinfo=None) < utc_now() - timedelta(days=30):
        warnings.append({"severity": "warning", "code": "stale_observation", "field": "measurement_at", "detail": "Observation is older than 30 days and should be reviewed."})
    groundwater = payload.groundwater.model_dump(exclude_none=True) if payload.groundwater else {}
    quality = payload.quality.model_dump(exclude_none=True) if payload.quality else {}
    if not groundwater and not quality:
        warnings.append({"severity": "error", "code": "empty_submission", "field": "submission", "detail": "Provide groundwater or water-quality values."})
    if groundwater.get("water_level_percent") is not None and groundwater.get("distance_cm") is not None and groundwater["water_level_percent"] == 0 and groundwater["distance_cm"] == 0:
        warnings.append({"severity": "warning", "code": "sensor_consistency", "field": "groundwater", "detail": "Distance and water-level percentage are both zero; verify the sensor state."})
    if quality.get("tds_mg_l") is not None and quality.get("ec_us_cm") is not None:
        ratio = quality["tds_mg_l"] / quality["ec_us_cm"] if quality["ec_us_cm"] else None
        if ratio is not None and not 0.3 <= ratio <= 0.9:
            warnings.append({"severity": "warning", "code": "tds_ec_mismatch", "field": "quality", "detail": "TDS is not within the expected approximate relationship to EC; check calibration."})
    return warnings


def _run_quality_model(quality: dict) -> dict:
    artifact = QUALITY_MODEL_DIR / "quality_model.joblib"
    if not artifact.exists():
        return {"status": "fallback", "reason": "compatible model artifact unavailable"}
    required = {"pH": quality.get("ph"), "TDS_mg_L": quality.get("tds_mg_l"), "Turbidity_NTU": quality.get("turbidity_ntu"), "Temperature_C": quality.get("temperature_c")}
    if any(value is None for value in required.values()):
        return {"status": "fallback", "reason": "one or more four-parameter inputs are missing"}
    try:
        result = predict_quality(required, artifact)
        return {"status": "model", **result}
    except (ValueError, OSError, RuntimeError) as error:
        return {"status": "fallback", "reason": str(error)}




def _submission_datetime(value: datetime) -> datetime:
    if value.tzinfo:
        return value.astimezone(timezone.utc).replace(tzinfo=None)
    return value


def _persist_quality_and_groundwater(db: Session, submission: SubmissionBatch) -> None:
    groundwater = json.loads(submission.groundwater_json) if submission.groundwater_json else {}
    quality = json.loads(submission.quality_json) if submission.quality_json else {}
    if groundwater and submission.device_id:
        existing = db.query(Measurement).filter(Measurement.device_id == submission.device_id, Measurement.timestamp == _submission_datetime(submission.measurement_at)).first()
        if existing:
            existing.station_id = submission.station_id
            existing.distance_cm = groundwater.get("distance_cm")
            existing.water_level_percent = groundwater.get("water_level_percent")
            existing.water_depth_cm = groundwater.get("water_depth_cm")
            existing.temperature_c = quality.get("temperature_c")
            existing.source = "user-submission"
            existing.quality_status = "reviewed"
            existing.raw_json = json.dumps({"submission_id": submission.id, "groundwater": groundwater})
        else:
            db.add(Measurement(
                owner_id=submission.user_id,
                device_id=submission.device_id,
                station_id=submission.station_id,
                timestamp=submission.measurement_at,
                distance_cm=groundwater.get("distance_cm"),
                water_level_percent=groundwater.get("water_level_percent"),
                water_depth_cm=groundwater.get("water_depth_cm"),
                temperature_c=quality.get("temperature_c"),
                source="user-submission",
                quality_status="reviewed",
                raw_json=json.dumps({"submission_id": submission.id, "groundwater": groundwater}),
            ))
    if quality:
        wqi, classification, missing = calculate_wqi({"measured_at": submission.measurement_at, "station_id": submission.station_id, **quality})
        model_result = _run_quality_model(quality)
        if model_result.get("status") == "model":
            classification = model_result.get("class") or classification
        db.add(QualityObservation(
            owner_id=submission.user_id,
            station_id=submission.station_id,
            measured_at=submission.measurement_at,
            ph=quality.get("ph"),
            tds_mg_l=quality.get("tds_mg_l"),
            ec_us_cm=quality.get("ec_us_cm"),
            turbidity_ntu=quality.get("turbidity_ntu"),
            temperature_c=quality.get("temperature_c"),
            dissolved_oxygen_mg_l=quality.get("dissolved_oxygen_mg_l"),
            hardness_mg_l=quality.get("hardness_mg_l"),
            chloride_mg_l=quality.get("chloride_mg_l"),
            wqi=wqi,
            classification=classification,
            source="user-submission",
            data_quality="partial" if missing else "valid",
        ))
    db.add(ModelExecutionRecord(submission_id=submission.id, model_name="quality-screening", model_version="extra-trees-four-parameter-0.2" if quality and model_result.get("status") == "model" else "screening-wqi-fallback-0.2", status="completed", input_json=submission.quality_json, output_json=json.dumps({"classification": classification if quality else None, "model": model_result if quality else None})))


def _latest_measurement_per_device(rows: list[Measurement], limit: int) -> list[Measurement]:
    latest: list[Measurement] = []
    seen: set[str] = set()
    for row in rows:
        if row.device_id in seen:
            continue
        seen.add(row.device_id)
        latest.append(row)
        if len(latest) >= limit:
            break
    return latest


__all__ = [name for name in globals() if not name.startswith("__")] + [
    "_otp_hash",
    "_otp_code",
    "_quality_warnings",
    "_run_quality_model",
    "_submission_datetime",
    "_persist_quality_and_groundwater",
    "_latest_measurement_per_device",
]
