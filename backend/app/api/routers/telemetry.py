from fastapi import APIRouter

from ..deps import *  # noqa: F401,F403

router = APIRouter()

@router.post("/ingest/http", response_model=MeasurementOut, status_code=201)
async def ingest_http(payload: MeasurementIn, x_device_key: Annotated[str | None, Header()] = None, x_idempotency_key: Annotated[str | None, Header()] = None, db: Session = Depends(get_db)) -> Measurement:
    device = db.query(Device).filter(Device.device_id == payload.device_id).first()
    # The deployment key can securely provision the first known ESP32 device.
    # The measurement remains pending_review and still requires admin approval.
    if device is None and x_device_key and secrets.compare_digest(x_device_key, settings.device_ingest_key):
        device = Device(device_id=payload.device_id, name=f"{payload.device_id} ultrasonic level sensor", device_type="ESP32", ingest_key=x_device_key, status="online")
        db.add(device)
        db.flush()
    allowed = bool(x_device_key and device and secrets.compare_digest(x_device_key, device.ingest_key))
    if not allowed:
        raise HTTPException(status_code=401, detail="Valid device ingestion key required")
    measurement = save_measurement_with_key(db, payload, source="http", idempotency_key=x_idempotency_key)
    # Ownerless pending packets are delivered only to admin WebSocket clients;
    # owner-scoped packets remain restricted to that owner and admins.
    await socket_manager.broadcast({"event": "measurement.created", "measurement": MeasurementOut.model_validate(measurement).model_dump(mode="json")})
    return measurement


@router.post("/location/sync")
def sync_live_location(payload: LocationSyncIn, db: Session = Depends(get_db), user: User = Depends(get_current_user)) -> dict:
    """Update the active station so subsequent device packets carry this site snapshot."""
    station = db.query(Station).filter(Station.owner_id == user.id).order_by(Station.created_at.asc()).first()
    if not station:
        station = Station(name="Live browser site", owner_id=user.id)
        db.add(station)
    station.latitude = payload.latitude
    station.longitude = payload.longitude
    station.country = payload.country or station.country
    station.state = payload.state or station.state
    station.district = payload.district or station.district
    if payload.label:
        station.description = payload.label
    db.add(AuditEvent(user_id=user.id, event_type="location.synced", detail=json.dumps(payload.model_dump(mode="json"))))
    db.commit()
    return {"station_id": station.id, "latitude": station.latitude, "longitude": station.longitude, "updated_at": payload.updated_at}


@router.get("/measurements", response_model=list[MeasurementOut])
def list_measurements(station_id: str | None = None, status: str | None = None, limit: int = Query(default=200, ge=1, le=2000), db: Session = Depends(get_db), user: User = Depends(get_current_user)) -> list[Measurement]:
    query = db.query(Measurement)
    if user.role != "admin":
        query = query.filter(Measurement.owner_id == user.id)
        query = query.filter(Measurement.quality_status == (status or "reviewed"))
    elif status:
        query = query.filter(Measurement.quality_status == status)
    else:
        query = query.filter(Measurement.quality_status == "reviewed")
    if station_id:
        query = query.filter(Measurement.station_id == station_id)
    return query.order_by(desc(Measurement.timestamp)).limit(limit).all()


@router.get("/measurements/live", response_model=list[MeasurementOut])
def live_measurements(limit: int = Query(default=20, ge=1, le=100), db: Session = Depends(get_db), user: User = Depends(get_current_user)) -> list[Measurement]:
    """Recent device packets only; this endpoint drives online/offline state."""
    query = db.query(Measurement).filter(
        Measurement.source == "http",
        Measurement.quality_status == "pending_review",
        Measurement.created_at >= utc_now() - timedelta(seconds=10),
    )
    if user.role != "admin":
        query = query.filter(Measurement.owner_id == user.id)
    recent = query.order_by(desc(Measurement.created_at)).limit(2000).all()
    return _latest_measurement_per_device(recent, limit)


@router.get("/measurements/live-preview", response_model=list[MeasurementOut])
def live_measurements_preview(limit: int = Query(default=20, ge=1, le=100), db: Session = Depends(get_db), user: User = Depends(get_current_user)) -> list[Measurement]:
    """Compatibility alias for the authenticated live-reading list."""
    query = db.query(Measurement).filter(Measurement.source == "http")
    if user.role != "admin":
        query = query.filter(Measurement.owner_id == user.id)
    return query.order_by(desc(Measurement.timestamp)).limit(limit).all()


@router.websocket("/ws/measurements")
async def measurements_socket(websocket: WebSocket) -> None:
    # Authenticate from the HttpOnly cookie; never put bearer tokens in URLs.
    token = websocket.cookies.get("aquasense_session")
    from ...db import SessionLocal
    db = SessionLocal()
    try:
        session = db.get(SessionToken, token) if token else None
        if not session or session.expires_at < utc_now():
            await websocket.close(code=4401)
            return
        user = db.get(User, session.user_id)
        if not user or not user.is_active:
            await websocket.close(code=4401)
            return
        websocket.state.aquasense_role = user.role
        await socket_manager.connect(websocket, user.id)
    finally:
        db.close()
    try:
        while True:
            await websocket.receive_text()
    except WebSocketDisconnect:
        socket_manager.disconnect(websocket)

