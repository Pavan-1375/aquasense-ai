from fastapi import APIRouter

from ..deps import *  # noqa: F401,F403

router = APIRouter()

@router.get("/stations", response_model=list[StationOut])
def list_stations(db: Session = Depends(get_db), user: User = Depends(get_current_user)) -> list[Station]:
    query = db.query(Station)
    if user.role != "admin":
        query = query.filter(Station.owner_id == user.id)
    return query.order_by(Station.name.asc()).all()


@router.post("/stations", response_model=StationOut, status_code=201)
def create_station(payload: StationCreate, db: Session = Depends(get_db), user: User = Depends(require_admin)) -> Station:
    station = Station(owner_id=user.id, **payload.model_dump())
    db.add(station)
    db.add(AuditEvent(user_id=user.id, event_type="station.created", detail=station.name))
    db.commit()
    db.refresh(station)
    return station


@router.patch("/stations/{station_id}", response_model=StationOut)
def update_station(station_id: str, payload: StationCreate, db: Session = Depends(get_db), user: User = Depends(require_admin)) -> Station:
    station = db.get(Station, station_id)
    if not station:
        raise HTTPException(status_code=404, detail="Monitoring station not found")
    for key, value in payload.model_dump().items():
        setattr(station, key, value)
    db.add(AuditEvent(user_id=user.id, event_type="station.updated", detail=station.name))
    db.commit()
    db.refresh(station)
    return station


@router.delete("/stations/{station_id}")
def delete_station(station_id: str, db: Session = Depends(get_db), user: User = Depends(require_admin)) -> dict:
    station = db.get(Station, station_id)
    if not station:
        raise HTTPException(status_code=404, detail="Monitoring station not found")
    if db.query(Measurement).filter(Measurement.station_id == station_id).first() or db.query(SubmissionBatch).filter(SubmissionBatch.station_id == station_id).first():
        raise HTTPException(status_code=409, detail="Station has stored readings or submissions and cannot be deleted")
    db.add(AuditEvent(user_id=user.id, event_type="station.deleted", detail=station.name))
    db.delete(station)
    db.commit()
    return {"status": "deleted", "station_id": station_id}


@router.get("/devices", response_model=list[DeviceOut])
def list_devices(db: Session = Depends(get_db), user: User = Depends(get_current_user)) -> list[DeviceOut]:
    query = db.query(Device)
    if user.role != "admin":
        query = query.join(Station, Device.station_id == Station.id).filter(Station.owner_id == user.id)
    now = utc_now()
    devices = query.order_by(Device.created_at.desc()).all()
    result: list[DeviceOut] = []
    for device in devices:
        status = device.status
        if status == "online" and (not device.last_seen_at or device.last_seen_at < now - timedelta(seconds=10)):
            status = "offline"
        result.append(DeviceOut.model_validate(device).model_copy(update={"status": status}))
    return result


@router.post("/devices", response_model=DeviceOut, status_code=201)
def create_device(payload: DeviceCreate, db: Session = Depends(get_db), user: User = Depends(require_admin)) -> Device:
    if db.query(Device).filter(Device.device_id == payload.device_id).first():
        raise HTTPException(status_code=409, detail="Device identifier already registered")
    if not payload.ingest_key:
        raise HTTPException(status_code=422, detail="A unique device ingestion key is required")
    if payload.station_id and not db.get(Station, payload.station_id):
        raise HTTPException(status_code=404, detail="Monitoring station not found")
    device = Device(device_id=payload.device_id, name=payload.name, device_type=payload.device_type, station_id=payload.station_id, ingest_key=payload.ingest_key)
    db.add(device)
    db.add(AuditEvent(user_id=user.id, event_type="device.created", detail=device.device_id))
    db.commit()
    db.refresh(device)
    return device


@router.patch("/devices/{device_id}", response_model=DeviceOut)
def update_device(device_id: str, payload: DeviceUpdate, db: Session = Depends(get_db), user: User = Depends(require_admin)) -> Device:
    device = db.query(Device).filter(Device.device_id == device_id).first()
    if not device:
        raise HTTPException(status_code=404, detail="Device not found")
    values = payload.model_dump(exclude_unset=True)
    if values.get("station_id") and not db.get(Station, values["station_id"]):
        raise HTTPException(status_code=404, detail="Monitoring station not found")
    for key, value in values.items():
        setattr(device, key, value)
    db.add(AuditEvent(user_id=user.id, event_type="device.updated", detail=json.dumps({"device_id": device_id, "fields": list(values)})))
    db.commit()
    db.refresh(device)
    return device


@router.delete("/devices/{device_id}")
def delete_device(device_id: str, db: Session = Depends(get_db), user: User = Depends(require_admin)) -> dict:
    device = db.query(Device).filter(Device.device_id == device_id).first()
    if not device:
        raise HTTPException(status_code=404, detail="Device not found")
    if db.query(Measurement).filter(Measurement.device_id == device_id).first():
        raise HTTPException(status_code=409, detail="Device has measurement history; mark it offline instead of deleting it")
    db.add(AuditEvent(user_id=user.id, event_type="device.deleted", detail=device_id))
    db.delete(device)
    db.commit()
    return {"status": "deleted", "device_id": device_id}

