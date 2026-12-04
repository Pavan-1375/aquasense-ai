from fastapi import APIRouter

from ..deps import *  # noqa: F401,F403

router = APIRouter()

@router.get("/health")
def health(request: Request, db: Session = Depends(get_db)) -> dict:
    database_status = "ok"
    try:
        db.execute(text("SELECT 1"))
    except Exception:
        database_status = "error"
    scheduler_enabled = bool(settings.scheduler_enabled)
    scheduler_running = bool(getattr(request.app.state, "reminder_worker_running", False))
    artifact_status = "available" if (QUALITY_MODEL_DIR / "quality_model_metadata.json").exists() else "unavailable"
    overall = "ok" if database_status == "ok" else "degraded"
    return {
        "status": overall,
        "service": "aquasense-ai-api",
        "database": {"engine": settings.database_url.split(":", 1)[0], "status": database_status},
        "workers": {"reminders": "running" if scheduler_enabled and scheduler_running else "disabled"},
        "model_service": artifact_status,
        "timestamp": datetime.now(timezone.utc).isoformat(),
        "station_count": db.query(Station).count() if database_status == "ok" else None,
    }


@router.get("/dashboard", response_model=DashboardResponse)
def dashboard(station_id: str | None = None, db: Session = Depends(get_db), user: User = Depends(get_current_user)) -> DashboardResponse:
    # Only reviewed readings are official analytics. Demo and raw live device
    # readings stay out of the official dashboard until an administrator approves them.
    measurement_query = db.query(Measurement).filter(Measurement.quality_status == "reviewed")
    quality_query = db.query(QualityObservation).filter(QualityObservation.data_quality != "pending_review")
    if user.role != "admin":
        measurement_query = measurement_query.filter(Measurement.owner_id == user.id)
        quality_query = quality_query.filter(QualityObservation.owner_id == user.id)
    if station_id:
        measurement_query = measurement_query.filter(Measurement.station_id == station_id)
        quality_query = quality_query.filter(QualityObservation.station_id == station_id)
    measurements = measurement_query.order_by(desc(Measurement.timestamp)).limit(500).all()
    latest = measurements[0] if measurements else None
    latest_quality = quality_query.order_by(desc(QualityObservation.measured_at)).first()
    levels = [item.water_level_percent for item in reversed(measurements) if item.water_level_percent is not None]
    forecast = fallback_forecast(levels) if levels else None
    alert_query = db.query(Alert).filter(Alert.state != "resolved")
    if user.role != "admin":
        alert_query = alert_query.filter(Alert.owner_id == user.id)
    alerts = alert_query.order_by(desc(Alert.created_at)).limit(5).all()
    online = db.query(Device).filter(Device.status == "online").count()
    approved_count = db.query(Measurement).filter(Measurement.quality_status == "reviewed").count()
    return DashboardResponse(status="online" if online else "offline", measurement_count=approved_count, station_count=db.query(Station).count(), device_count=db.query(Device).count(), online_devices=online, latest_measurement=MeasurementOut.model_validate(latest) if latest else None, latest_quality=QualityObservationOut.model_validate(latest_quality) if latest_quality else None, active_alerts=[AlertOut.model_validate(alert) for alert in alerts], forecast=forecast, limitations=["Only administrator-approved readings enter official dashboard analytics.", "Forecast is a transparent trend fallback until a compatible trained groundwater artifact is configured.", "Water quality screening does not certify potability or detect all contaminants."])


@router.get("/alerts", response_model=list[AlertOut])
def list_alerts(state: str | None = None, db: Session = Depends(get_db), user: User = Depends(get_current_user)) -> list[Alert]:
    query = db.query(Alert)
    if user.role != "admin":
        query = query.filter(Alert.owner_id == user.id)
    if state:
        query = query.filter(Alert.state == state)
    return query.order_by(desc(Alert.created_at)).limit(500).all()


@router.get("/alerts/live-preview", response_model=list[AlertOut])
def live_alerts_preview(db: Session = Depends(get_db), user: User = Depends(get_current_user)) -> list[Alert]:
    # Retain this route for existing clients, but scope it exactly like /alerts.
    query = db.query(Alert).filter(Alert.state != "resolved")
    if user.role != "admin":
        query = query.filter(Alert.owner_id == user.id)
    return query.order_by(desc(Alert.created_at)).limit(100).all()


@router.patch("/alerts/{alert_id}", response_model=AlertOut)
def update_alert(alert_id: str, payload: AlertStateUpdate, db: Session = Depends(get_db), user: User = Depends(get_current_user)) -> Alert:
    alert = db.query(Alert).filter(Alert.id == alert_id, *( [] if user.role == "admin" else [Alert.owner_id == user.id] )).first()
    if not alert:
        raise HTTPException(status_code=404, detail="Alert not found")
    alert.state = payload.state
    now = datetime.now(timezone.utc).replace(tzinfo=None)
    if payload.state == "acknowledged":
        alert.acknowledged_at = now
    if payload.state == "resolved":
        alert.resolved_at = now
    db.commit()
    db.refresh(alert)
    return alert


@router.post("/advisor", response_model=AdvisorResponse)
def advisor(payload: AdvisorRequest, db: Session = Depends(get_db), user: User = Depends(get_current_user)) -> AdvisorResponse:
    question = payload.question.lower()
    latest = db.query(Measurement).order_by(desc(Measurement.timestamp)).first()
    quality = db.query(QualityObservation).order_by(desc(QualityObservation.measured_at)).first()
    active = db.query(Alert).filter(Alert.state != "resolved").count()
    if "wqi" in question or "quality" in question:
        quality_query = db.query(QualityObservation).filter(QualityObservation.data_quality != "pending_review")
        if user.role != "admin":
            quality_query = quality_query.filter(QualityObservation.owner_id == user.id)
        quality = quality_query.order_by(desc(QualityObservation.measured_at)).first()
        answer = f"The latest available quality screening is {quality.classification or 'not classified'} with WQI {quality.wqi if quality.wqi is not None else 'unavailable'}. This is a screening result, not a potability certificate." if quality else "No approved water-quality observation is available yet. Add or approve an observation to calculate the screening score."
        links = ["/quality", "/reports"]
    elif "alert" in question:
        alert_query = db.query(Alert).filter(Alert.state != "resolved")
        if user.role != "admin":
            alert_query = alert_query.filter(Alert.owner_id == user.id)
        active = alert_query.count()
        answer = f"There are {active} unresolved alerts. Review their severity, evidence and station before taking action." 
        links = ["/alerts"]
    elif "level" in question or "groundwater" in question or "fall" in question:
        measurement_query = db.query(Measurement).filter(Measurement.quality_status == "reviewed")
        if user.role != "admin":
            measurement_query = measurement_query.filter(Measurement.owner_id == user.id)
        latest = measurement_query.order_by(desc(Measurement.timestamp)).first()
        answer = f"The latest stored groundwater reading is {latest.water_level_percent if latest and latest.water_level_percent is not None else 'unavailable'}% level. Forecasts use the transparent fallback unless a trained artifact is configured." if latest else "No groundwater readings are stored yet. Register a device or import a dataset."
        links = ["/groundwater", "/history"]
    elif "conserve" in question:
        answer = "Prioritize leak checks, stagger pumping, record daily levels, protect recharge areas and investigate rapid declines before increasing extraction."
        links = ["/education", "/groundwater"]
    else:
        answer = "I can answer about current groundwater status, WQI, alerts, forecast meaning and conservation using the data currently stored in HydroInsight."
        links = ["/dashboard", "/advisor"]
    return AdvisorResponse(answer=answer, sources=["Stored measurements", "Stored quality observations", "Transparent fallback logic"], links=links)


@router.get("/reports/measurements.csv")
def measurements_csv(station_id: str | None = None, db: Session = Depends(get_db), user: User = Depends(get_current_user)) -> StreamingResponse:
    query = db.query(Measurement)
    if user.role != "admin":
        query = query.filter(Measurement.owner_id == user.id)
    if station_id:
        query = query.filter(Measurement.station_id == station_id)
    rows = query.order_by(Measurement.timestamp.asc()).all()
    stream = io.StringIO()
    writer = csv.writer(stream)
    writer.writerow(["device_id", "station_id", "timestamp", "distance_cm", "water_level_percent", "water_depth_cm", "temperature_c", "source", "quality_status"])
    for row in rows:
        writer.writerow([row.device_id, row.station_id, row.timestamp.isoformat(), row.distance_cm, row.water_level_percent, row.water_depth_cm, row.temperature_c, row.source, row.quality_status])
    return StreamingResponse(iter([stream.getvalue()]), media_type="text/csv", headers={"Content-Disposition": "attachment; filename=hydroinsight-measurements.csv"})


@router.get("/reports/summary.pdf")
def summary_pdf(db: Session = Depends(get_db), user: User = Depends(get_current_user)) -> StreamingResponse:
    try:
        from reportlab.lib.pagesizes import A4
        from reportlab.pdfgen import canvas
    except ImportError as error:
        raise HTTPException(status_code=503, detail="PDF export requires reportlab; install backend requirements") from error
    stream = io.BytesIO()
    document = canvas.Canvas(stream, pagesize=A4)
    measurement_query = db.query(Measurement)
    quality_query = db.query(QualityObservation)
    station_query = db.query(Station)
    device_query = db.query(Device)
    if user.role != "admin":
        measurement_query = measurement_query.filter(Measurement.owner_id == user.id)
        quality_query = quality_query.filter(QualityObservation.owner_id == user.id)
        station_query = station_query.filter(Station.owner_id == user.id)
        device_query = device_query.outerjoin(Station, Device.station_id == Station.id).filter((Station.owner_id == user.id) | (Device.station_id.is_(None)))
    measurements = measurement_query.filter(Measurement.quality_status == "reviewed").order_by(Measurement.timestamp.desc()).limit(500).all()
    quality_rows = quality_query.order_by(QualityObservation.measured_at.desc()).limit(10).all()
    document.setTitle("AquaSense AI monitoring summary")
    document.drawString(50, 800, "AquaSense AI monitoring summary")
    document.drawString(50, 780, f"Generated: {datetime.now(timezone.utc).isoformat()}")
    document.drawString(50, 750, f"Stations: {station_query.count()}   Devices: {device_query.count()}   Approved measurements: {len(measurements)}")
    document.drawString(50, 720, "Forecast model: transparent-fallback (not a trained model output)")
    document.drawString(50, 700, "Quality limitation: measured inputs do not certify potability or detect all contaminants.")
    y = 670
    document.drawString(50, y, "Latest approved readings (device | timestamp | distance cm | level %)")
    for row in measurements[:25]:
        y -= 18
        if y < 55:
            document.showPage()
            y = 800
        document.drawString(50, y, f"{row.device_id} | {row.timestamp.isoformat()} | {row.distance_cm if row.distance_cm is not None else '—'} | {row.water_level_percent if row.water_level_percent is not None else '—'}")
    y -= 28
    if y < 80:
        document.showPage()
        y = 800
    document.drawString(50, y, "Recent water quality screening")
    for row in quality_rows:
        y -= 18
        if y < 55:
            document.showPage()
            y = 800
        document.drawString(50, y, f"{row.measured_at.isoformat()} | pH {row.ph} | TDS {row.tds_mg_l} mg/L | turbidity {row.turbidity_ntu} NTU | {row.classification or 'unclassified'}")
    document.save()
    stream.seek(0)
    return StreamingResponse(stream, media_type="application/pdf", headers={"Content-Disposition": "attachment; filename=hydroinsight-summary.pdf"})

