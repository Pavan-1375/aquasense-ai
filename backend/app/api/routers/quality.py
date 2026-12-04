from fastapi import APIRouter

from ..deps import *  # noqa: F401,F403

router = APIRouter()

@router.post("/quality", response_model=QualityObservationOut, status_code=201)
def create_quality(payload: QualityObservationIn, db: Session = Depends(get_db), user: User = Depends(get_current_user)) -> QualityObservation:
    values = payload.model_dump()
    wqi, classification, missing = calculate_wqi(values)
    model_result = _run_quality_model(values)
    if model_result.get("status") == "model":
        classification = model_result.get("class") or classification
    observation = QualityObservation(owner_id=user.id, **values, wqi=wqi, classification=classification, data_quality="pending_review" if user.role != "admin" else ("partial" if missing else "valid"))
    db.add(observation)
    db.add(AuditEvent(user_id=user.id, event_type="quality.created", detail=json.dumps({"station_id": payload.station_id, "missing": missing})))
    db.commit()
    db.refresh(observation)
    return observation


@router.get("/quality", response_model=list[QualityObservationOut])
def list_quality(station_id: str | None = None, limit: int = Query(default=200, ge=1, le=2000), db: Session = Depends(get_db), user: User = Depends(get_current_user)) -> list[QualityObservation]:
    query = db.query(QualityObservation)
    if user.role != "admin":
        query = query.filter(QualityObservation.owner_id == user.id)
    if station_id:
        query = query.filter(QualityObservation.station_id == station_id)
    return query.order_by(desc(QualityObservation.measured_at)).limit(limit).all()


@router.post("/imports/inspect")
async def inspect_dataset(file: UploadFile = File(...), user: User = Depends(require_admin)) -> dict:
    if not file.filename or not file.filename.lower().endswith((".csv", ".tsv")):
        raise HTTPException(status_code=422, detail="Upload a CSV or TSV dataset")
    content = await file.read()
    try:
        import pandas as pd

        separator = "\t" if file.filename.lower().endswith(".tsv") else ","
        frame = pd.read_csv(io.BytesIO(content), sep=separator, nrows=5000)
        columns = [str(column) for column in frame.columns]
        lower_columns = {column.lower(): column for column in columns}
        datetime_candidates = [column for column in columns if any(token in column.lower() for token in ("date", "time", "timestamp"))]
        station_candidates = [column for column in columns if any(token in column.lower() for token in ("station", "well", "site", "location"))]
        level_candidates = [column for column in columns if any(token in column.lower() for token in ("water_level", "groundwater", "depth", "level"))]
        return {"filename": file.filename, "sample_rows": len(frame), "columns": columns, "datetime_candidates": datetime_candidates, "station_candidates": station_candidates, "groundwater_candidates": level_candidates, "missing_values": {str(key): int(value) for key, value in frame.isna().sum().items()}, "note": "Inspection only. Confirm mappings before importing observations."}
    except Exception as error:
        raise HTTPException(status_code=422, detail=f"Could not inspect dataset: {error}") from error

