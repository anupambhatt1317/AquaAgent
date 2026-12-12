import asyncio
import csv
import io
import time
from contextlib import asynccontextmanager
from datetime import datetime
from typing import Any, Dict, List, Optional

from fastapi import Body, FastAPI, File, Header, HTTPException, Query, Request, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, Response, StreamingResponse

import database as db
from agent.anomaly_detector import agent_engine
from config import logger, settings
from models.schemas import (
    AnalyzeRequest,
    AnalyzeResponse,
    ApprovalCreateRequest,
    ApprovalDecisionRequest,
    DefectVerifyRequest,
    IoTTelemetryRequest,
    ManualReadingRequest,
    OfflineSyncBatchRequest,
    StatisticsResponse,
    SystemStatusResponse,
    ToggleStreamRequest,
    ValveActionRequest,
    WaterReadingCreate,
)
from simulation.engine import sim_engine
from vision.defect_detector import defect_detector, generate_sample_pipeline_image


def _sanitize_csv_cell(value: Any) -> str:
    """Prevent CSV formula injection in spreadsheet tools."""
    text = str(value if value is not None else "")
    if text and text[0] in ("=", "+", "-", "@", "\t", "\r"):
        return f"'{text}"
    return text


async def background_simulation_loop():
    """Continuous telemetry loop (Demo Simulation) and IoT hardware heartbeat monitor."""
    while True:
        try:
            # Check for any timed-out ESP32 hardware nodes
            disconnected_nodes = db.check_and_mark_stale_iot_nodes(settings.SENSOR_TIMEOUT_SEC)
            for node in disconnected_nodes:
                logger.warning("IoT node %s disconnected (timeout > %ss)", node["node_id"], settings.SENSOR_TIMEOUT_SEC)
                db.insert_alert(
                    alert_type="SENSOR_DISCONNECTED",
                    severity="MEDIUM",
                    message=f"Hardware node {node['node_id']} ({node['zone']}) stopped reporting telemetry.",
                    recommended_action="Check ESP32 power/Wi-Fi link and switch to manual backup or Demo Simulation.",
                    status="ACTIVE",
                )
                sim_engine.add_event(
                    "SENSOR_DISCONNECTED",
                    "MEDIUM",
                    f"Node {node['node_id']} heartbeat lost; switching display fallback awareness.",
                )

            if sim_engine.is_streaming and sim_engine.telemetry_source != "ESP32_HARDWARE":
                sim_data = sim_engine.tick()
                analysis = agent_engine.analyze(
                    flow_rate=sim_data["flow_rate"],
                    pressure=sim_data["pressure"],
                    water_level=sim_data["water_level"],
                    leak_active=sim_engine.leak_active,
                    leak_isolated=sim_engine.leak_isolated,
                )
                db.insert_reading(
                    flow_rate=sim_data["flow_rate"],
                    pressure=sim_data["pressure"],
                    water_level=sim_data["water_level"],
                    timestamp=sim_data["timestamp"],
                    zone="Main",
                    source="SIMULATION",
                )
                db.upsert_iot_node(
                    node_id="SIM-DIGITAL-TWIN",
                    zone="All Zones (A, B, C)",
                    source_type="DEMO_SIMULATION",
                    status="DEMO_SIMULATED",
                )
                if analysis["is_anomaly"]:
                    recent_alerts = db.get_alerts(limit=1, status_filter="ACTIVE")
                    if not recent_alerts or recent_alerts[0]["alert_type"] != analysis["alert_type"]:
                        db.insert_alert(
                            alert_type=analysis["alert_type"],
                            severity=analysis["severity"],
                            message=analysis["possible_cause"],
                            recommended_action=analysis["recommended_action"],
                            status="ACTIVE",
                            timestamp=sim_data["timestamp"],
                        )
                        sim_engine.add_event(
                            event_name=f"ALERT_{analysis['severity']}",
                            severity=analysis["severity"],
                            details=f"{analysis['alert_type']}: {analysis['possible_cause']}",
                        )
        except Exception as exc:
            logger.error("Error in background simulation loop: %s", exc)

        await asyncio.sleep(2.0)


@asynccontextmanager
async def lifespan(app: FastAPI):
    db.init_db()
    task = asyncio.create_task(background_simulation_loop())
    logger.info("%s v%s backend started", settings.APP_NAME, settings.APP_VERSION)
    yield
    task.cancel()


app = FastAPI(
    title="AquaAgent 2.0 API",
    description="AI-Powered Smart Water Distribution, Defect Detection & Conservation System (Code Relay 5.0 - AI for Bharat)",
    version=settings.APP_VERSION,
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.CORS_ORIGINS,
    allow_credentials=False if settings.CORS_ORIGINS == ["*"] else True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.exception_handler(Exception)
async def global_exception_handler(request: Request, exc: Exception):
    logger.exception("Unhandled server error on %s %s", request.method, request.url.path)
    return JSONResponse(
        status_code=500,
        content={"detail": "Internal server error. Please check backend logs or retry."},
    )


# ----------------- 0. HEALTH & SENSOR STATUS ----------------- #

@app.get("/health")
@app.get("/api/health")
def health_check():
    try:
        stats = db.get_statistics()
        db_status = "connected"
    except Exception:
        stats = {}
        db_status = "error"

    return {
        "status": "online" if db_status == "connected" else "degraded",
        "app_name": settings.APP_NAME,
        "version": settings.APP_VERSION,
        "database": db_status,
        "telemetry_source": sim_engine.telemetry_source,
        "cv_engine": "LOCAL_CV_HEURISTIC" + ("+GEMINI" if settings.GEMINI_API_KEY else ""),
        "samples_logged": stats.get("total_samples", 0),
        "timestamp": datetime.now().isoformat(timespec="seconds"),
    }


@app.get("/sensors/status")
@app.get("/api/sensors/status")
def get_sensors_status():
    nodes = db.get_iot_nodes()
    hw_nodes = [n for n in nodes if n["source_type"] == "ESP32_HARDWARE"]
    connected_hw = [n for n in hw_nodes if n["status"] == "CONNECTED"]
    return {
        "telemetry_source": sim_engine.telemetry_source,
        "hardware_connected": len(connected_hw) > 0,
        "demo_mode_active": sim_engine.telemetry_source == "DEMO_SIMULATION",
        "sensor_timeout_sec": settings.SENSOR_TIMEOUT_SEC,
        "nodes": nodes,
    }


# ----------------- 1. WATER DATA & ESP32 IOT TELEMETRY ----------------- #

@app.get("/water-data")
@app.get("/api/water-data")
def get_water_data(limit: int = Query(30, ge=1, le=200)):
    readings = db.get_readings(limit=limit)
    current_reading = {
        "timestamp": datetime.now().strftime("%H:%M:%S"),
        "flow_rate": sim_engine.flow_rate,
        "pressure": sim_engine.pressure,
        "water_level": sim_engine.reservoir_level,
        "telemetry_source": sim_engine.telemetry_source,
        "normal_flow_range": [40.0, 60.0],
        "normal_pressure_range": [3.0, 4.5],
        "normal_level_range": [60.0, 85.0],
    }
    return {
        "current": current_reading,
        "history": readings,
        "count": len(readings),
    }


@app.post("/water-data")
@app.post("/api/water-data")
def ingest_water_data(reading: WaterReadingCreate):
    timestamp = reading.timestamp or datetime.now().strftime("%H:%M:%S")
    level = reading.water_level if reading.water_level is not None else 75.0
    analysis = agent_engine.analyze(
        flow_rate=reading.flow_rate,
        pressure=reading.pressure,
        water_level=level,
        leak_active=sim_engine.leak_active,
        leak_isolated=sim_engine.leak_isolated,
    )
    saved_reading = db.insert_reading(
        flow_rate=reading.flow_rate,
        pressure=reading.pressure,
        water_level=level,
        timestamp=timestamp,
        zone=reading.zone or "Main",
        source=reading.source or "API_INGEST",
    )
    sim_engine.set_manual(flow=reading.flow_rate, pressure=reading.pressure, level=level)
    alert_record = None
    if analysis["is_anomaly"]:
        alert_record = db.insert_alert(
            alert_type=analysis["alert_type"],
            severity=analysis["severity"],
            message=analysis["possible_cause"],
            recommended_action=analysis["recommended_action"],
            status="ACTIVE",
            timestamp=timestamp,
        )
        sim_engine.add_event(
            event_name=f"INGEST_ALERT_{analysis['severity']}",
            severity=analysis["severity"],
            details=f"{analysis['alert_type']}: {analysis['possible_cause']}",
        )
    else:
        sim_engine.add_event(
            event_name="NORMAL_INGEST",
            severity="NORMAL",
            details=f"Telemetry received within normal thresholds ({reading.flow_rate} L/min, {reading.pressure} bar).",
        )

    return {
        "reading": saved_reading,
        "analysis": analysis,
        "alert": alert_record,
        "status": analysis["status"],
    }


@app.post("/telemetry")
@app.post("/api/telemetry")
def ingest_esp32_telemetry(
    payload: IoTTelemetryRequest,
    x_api_key: Optional[str] = Header(default=None),
):
    """Hardware-ready telemetry endpoint matching iot/esp32_sensor.ino payload."""
    if settings.IOT_INGEST_KEY and x_api_key != settings.IOT_INGEST_KEY:
        raise HTTPException(status_code=401, detail="Invalid IoT API key")

    device_id = payload.device_id or "ESP32-NODE-01"
    zone = payload.zone or "Zone B"
    level = payload.water_level if payload.water_level is not None else 75.0

    ingested = sim_engine.ingest_iot_telemetry(
        flow_in=payload.flow_in,
        flow_out=payload.flow_out,
        pressure=payload.pressure,
        water_level=level,
        zone=zone,
        device_id=device_id,
    )
    db.upsert_iot_node(
        node_id=device_id,
        zone=zone,
        source_type="ESP32_HARDWARE",
        status="CONNECTED",
        rssi=payload.rssi,
        battery_v=payload.battery_v,
    )
    ts = datetime.now().strftime("%H:%M:%S")
    saved = db.insert_reading(
        flow_rate=payload.flow_in,
        pressure=payload.pressure,
        water_level=level,
        timestamp=ts,
        zone=zone,
        source=device_id,
    )
    analysis = agent_engine.analyze(
        flow_rate=payload.flow_in,
        pressure=payload.pressure,
        water_level=level,
        leak_active=sim_engine.leak_active,
        leak_isolated=sim_engine.leak_isolated,
    )
    alert_record = None
    if analysis["is_anomaly"]:
        alert_record = db.insert_alert(
            alert_type=analysis["alert_type"],
            severity=analysis["severity"],
            message=analysis["possible_cause"],
            recommended_action=analysis["recommended_action"],
            status="ACTIVE",
            timestamp=ts,
        )

    return {
        "success": True,
        "telemetry_source": "ESP32_HARDWARE",
        "ingested": ingested,
        "reading": saved,
        "analysis": analysis,
        "alert": alert_record,
    }


# ----------------- 2. NETWORK, VALVES & OPERATOR APPROVALS ----------------- #

@app.get("/network")
@app.get("/api/network")
def get_network_state():
    now = time.time()
    leak_duration = (
        round(now - sim_engine.leak_start_time, 1)
        if (sim_engine.leak_active and sim_engine.leak_start_time)
        else 0.0
    )
    return {
        "reservoir": {
            "name": "Main City Reservoir",
            "level": sim_engine.reservoir_level,
            "capacity": sim_engine.reservoir_capacity,
            "normal_range": [60.0, 85.0],
        },
        "valves": sim_engine.valves,
        "zones": sim_engine.zones,
        "telemetry_source": sim_engine.telemetry_source,
        "leak_active": sim_engine.leak_active,
        "leak_zone": sim_engine.leak_zone,
        "leak_isolated": sim_engine.leak_isolated,
        "threat_contained": sim_engine.threat_contained,
        "leak_duration_sec": leak_duration,
        "estimated_leak_rate": sim_engine.estimated_leak_rate
        if (sim_engine.leak_active and not sim_engine.leak_isolated)
        else 0.0,
        "leak_loss_liters": round(sim_engine.leak_loss_liters, 1),
        "water_saved_liters": round(sim_engine.water_saved_liters, 1),
        "flow_rate": sim_engine.flow_rate,
        "pressure": sim_engine.pressure,
    }


@app.get("/valves")
@app.get("/api/valves")
def get_valves():
    return {"valves": sim_engine.valves}


@app.post("/valves/{valve_id}/{action}")
@app.post("/api/valves/{valve_id}/{action}")
def command_valve_action(
    valve_id: str,
    action: str,
    body: Optional[ValveActionRequest] = Body(default=None),
):
    """
    Executes OPEN, CLOSED, or AUTO on a specific valve (V1-V4) and records an operator audit entry.
    """
    action_upper = action.strip().upper()
    if action_upper == "CLOSE":
        action_upper = "CLOSED"
    if action_upper not in ["OPEN", "CLOSED", "AUTO"]:
        raise HTTPException(status_code=400, detail="Action must be OPEN, CLOSED, or AUTO")

    if body and (body.operator_role or "").upper() == "VIEWER":
        raise HTTPException(
            status_code=403,
            detail="Authorization denied: Read-only VIEWER role cannot actuate pipeline valves.",
        )

    valve_upper = valve_id.strip().upper()
    res = sim_engine.command_valve(valve_upper, action_upper)
    if not res["success"]:
        raise HTTPException(status_code=404, detail=res["message"])

    operator_name = body.operator_name if body and body.operator_name else "Field Operator"
    role = (body.operator_role if body and body.operator_role else "AUTHORIZED_OPERATOR").upper()
    reason = body.reason if body and body.reason else f"Operator confirmed {valve_upper} -> {action_upper}"
    audit = db.create_operator_action(
        action_type="VALVE_COMMAND",
        target_id=valve_upper,
        requested_action=action_upper,
        proposed_by=role,
        approval_status="EXECUTED",
        operator_name=operator_name,
        reason=reason,
    )
    return {**res, "audit_record": audit}


@app.post("/valves/{valve_id}/open")
@app.post("/api/valves/{valve_id}/open")
def open_valve_alias(valve_id: str):
    return command_valve_action(valve_id, "OPEN")


@app.post("/valves/{valve_id}/close")
@app.post("/api/valves/{valve_id}/close")
def close_valve_alias(valve_id: str):
    return command_valve_action(valve_id, "CLOSED")


@app.post("/valves/{valve_id}/auto")
@app.post("/api/valves/{valve_id}/auto")
def auto_valve_alias(valve_id: str):
    return command_valve_action(valve_id, "AUTO")


@app.get("/approvals")
@app.get("/api/approvals")
def list_operator_approvals(
    limit: int = Query(50, ge=1, le=200),
    status: Optional[str] = None,
):
    actions = db.get_operator_actions(limit=limit, status_filter=status.upper() if status else None)
    pending_count = sum(1 for a in actions if a["approval_status"] == "PENDING_APPROVAL")
    return {"actions": actions, "pending_count": pending_count}


@app.post("/approvals/request")
@app.post("/api/approvals/request")
def request_operator_approval(req: ApprovalCreateRequest):
    """Creates a pending operator authorization request before any consequential control action executes."""
    target = req.target_id.strip().upper()
    action = req.requested_action.strip().upper()
    if req.action_type.upper() == "VALVE_COMMAND" and target not in sim_engine.valves:
        raise HTTPException(status_code=404, detail=f"Unknown valve target '{target}'")

    existing_pending = db.get_operator_actions(limit=20, status_filter="PENDING_APPROVAL")
    for item in existing_pending:
        if item["target_id"] == target and item["requested_action"] == action:
            return {"action": item, "deduplicated": True}

    created = db.create_operator_action(
        action_type=req.action_type.upper(),
        target_id=target,
        requested_action=action,
        proposed_by=req.proposed_by,
        reason=req.reason,
        approval_status="PENDING_APPROVAL",
        operator_name=req.operator_name or "Operator",
    )
    sim_engine.add_event(
        "APPROVAL_REQUESTED",
        "WARNING",
        f"Authorization requested: {target} -> {action} ({req.reason})",
    )
    return {"action": created, "deduplicated": False}


@app.post("/approvals/{action_id}/approve")
@app.post("/api/approvals/{action_id}/approve")
def approve_operator_action(action_id: int, req: Optional[ApprovalDecisionRequest] = Body(default=None)):
    record = db.get_operator_action_by_id(action_id)
    if not record:
        raise HTTPException(status_code=404, detail="Approval request not found")
    if record["approval_status"] != "PENDING_APPROVAL":
        raise HTTPException(status_code=400, detail=f"Request already {record['approval_status']}")

    if req and (req.operator_role or "").upper() == "VIEWER":
        raise HTTPException(
            status_code=403,
            detail="Authorization denied: Read-only VIEWER role cannot approve valve actions.",
        )
    operator_name = req.operator_name if req and req.operator_name else "Field Operator"
    notes = req.notes if req and req.notes else "Approved via control console"

    exec_result = None
    if record["action_type"] == "VALVE_COMMAND":
        act = "CLOSED" if record["requested_action"] in ("CLOSE", "CLOSED") else record["requested_action"]
        exec_result = sim_engine.command_valve(record["target_id"], act)
        if not exec_result.get("success"):
            raise HTTPException(status_code=400, detail=exec_result.get("message", "Execution failed"))

    db.update_operator_action_status(action_id, "APPROVED_AND_EXECUTED", operator_name, notes)
    sim_engine.add_event(
        "OPERATOR_APPROVED_ACTION",
        "NORMAL",
        f"{operator_name} approved & executed {record['target_id']} -> {record['requested_action']}.",
    )
    return {
        "status": "ok",
        "action_id": action_id,
        "approval_status": "APPROVED_AND_EXECUTED",
        "execution": exec_result,
    }


@app.post("/approvals/{action_id}/reject")
@app.post("/api/approvals/{action_id}/reject")
def reject_operator_action(action_id: int, req: Optional[ApprovalDecisionRequest] = Body(default=None)):
    record = db.get_operator_action_by_id(action_id)
    if not record:
        raise HTTPException(status_code=404, detail="Approval request not found")
    if record["approval_status"] != "PENDING_APPROVAL":
        raise HTTPException(status_code=400, detail=f"Request already {record['approval_status']}")

    operator_name = req.operator_name if req and req.operator_name else "Field Operator"
    notes = req.notes if req and req.notes else "Rejected by operator"
    db.update_operator_action_status(action_id, "REJECTED", operator_name, notes)
    sim_engine.add_event(
        "OPERATOR_REJECTED_ACTION",
        "INFO",
        f"{operator_name} declined proposed action {record['target_id']} -> {record['requested_action']}.",
    )
    return {"status": "ok", "action_id": action_id, "approval_status": "REJECTED"}


# ----------------- 3. PIPELINE DEFECT DETECTION (COMPUTER VISION) ----------------- #

@app.post("/defects/analyze")
@app.post("/api/defects/analyze")
async def analyze_pipeline_defect(file: UploadFile = File(...)):
    """Upload a pipeline image to analyze surface cracks, rust corrosion, or seepage moisture."""
    try:
        raw_bytes = await file.read()
        result = defect_detector.analyze_image(raw_bytes, filename=file.filename or "pipeline.jpg")
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    except Exception as exc:
        logger.exception("Defect detection failed")
        raise HTTPException(status_code=500, detail="Failed to process uploaded pipeline image.")

    saved = db.insert_defect_detection(result)

    if result["status"] == "DEFECT_DETECTED":
        db.insert_alert(
            alert_type=f"CV_{result['primary_defect']}",
            severity=result["severity"],
            message=result["summary"],
            recommended_action=result["recommended_action"],
            status="ACTIVE",
            timestamp=result["timestamp"],
        )
        sim_engine.add_event(
            "DEFECT_IMAGE_FLAGGED",
            result["severity"],
            f"Vision Inspector flagged {result['primary_defect']} ({int(result['confidence'] * 100)}% conf) in {result['filename']}.",
        )
    else:
        sim_engine.add_event(
            "DEFECT_IMAGE_CLEAR",
            "NORMAL",
            f"Vision Inspector cleared {result['filename']} with no significant surface defects.",
        )

    return {"detection": saved}


@app.get("/defects")
@app.get("/api/defects")
def list_defect_detections(limit: int = Query(30, ge=1, le=100)):
    items = db.get_defect_detections(limit=limit)
    return {"detections": items, "total": len(items)}


@app.post("/defects/{defect_id}/verify")
@app.post("/api/defects/{defect_id}/verify")
def verify_defect(defect_id: int, req: DefectVerifyRequest):
    ok = db.verify_defect_detection(defect_id, req.verification_status, req.operator_notes or "")
    if not ok:
        raise HTTPException(status_code=404, detail="Defect detection record not found")
    sim_engine.add_event(
        "DEFECT_OPERATOR_VERIFIED",
        "INFO",
        f"Defect record #{defect_id} marked as {req.verification_status} by operator.",
    )
    return {"status": "ok", "id": defect_id, "operator_verified": req.verification_status}


@app.get("/defects/samples/{kind}")
@app.get("/api/defects/samples/{kind}")
def get_sample_pipeline_image(kind: str):
    normalized = kind.strip().lower()
    if normalized not in {"crack", "corrosion", "healthy"}:
        raise HTTPException(status_code=404, detail="Sample kind must be 'crack', 'corrosion', or 'healthy'")
    png_bytes = generate_sample_pipeline_image(normalized)
    return Response(content=png_bytes, media_type="image/png")


# ----------------- 4. ALERTS ENDPOINTS ----------------- #

@app.get("/alerts")
@app.get("/api/alerts")
def get_alerts(limit: int = Query(50, ge=1, le=200), status: Optional[str] = None):
    alerts = db.get_alerts(limit=limit, status_filter=status)
    return {"alerts": alerts, "total": len(alerts)}


@app.post("/alerts/{alert_id}/resolve")
@app.post("/api/alerts/{alert_id}/resolve")
def resolve_alert_endpoint(alert_id: int):
    success = db.resolve_alert(alert_id)
    if not success:
        raise HTTPException(status_code=404, detail="Alert not found")
    sim_engine.add_event("ALERT_RESOLVED", "NORMAL", f"Alert #{alert_id} marked as resolved by operator.")
    return {"status": "ok", "alert_id": alert_id, "resolved": True}


# ----------------- 5. ANOMALY DETECTION / ANALYZE ----------------- #

@app.post("/analyze", response_model=AnalyzeResponse)
@app.post("/api/analyze", response_model=AnalyzeResponse)
def analyze_telemetry(req: AnalyzeRequest):
    level = req.water_level if req.water_level is not None else 75.0
    result = agent_engine.analyze(
        flow_rate=req.flow_rate,
        pressure=req.pressure,
        water_level=level,
        leak_active=sim_engine.leak_active,
        leak_isolated=sim_engine.leak_isolated,
        record_history=False,
    )
    return result


# ----------------- 6. SYSTEM STATUS OVERVIEW ----------------- #

@app.get("/system-status", response_model=SystemStatusResponse)
@app.get("/api/system-status", response_model=SystemStatusResponse)
@app.get("/api/system/status", response_model=SystemStatusResponse)
def get_system_status():
    nodes = db.get_iot_nodes()
    hw_disconnected = any(n["source_type"] == "ESP32_HARDWARE" and n["status"] == "DISCONNECTED" for n in nodes)
    hw_connected = any(n["source_type"] == "ESP32_HARDWARE" and n["status"] == "CONNECTED" for n in nodes)

    analysis = agent_engine.analyze(
        flow_rate=sim_engine.flow_rate,
        pressure=sim_engine.pressure,
        water_level=sim_engine.reservoir_level,
        leak_active=sim_engine.leak_active,
        leak_isolated=sim_engine.leak_isolated,
        sensor_disconnected=hw_disconnected and not hw_connected and sim_engine.telemetry_source == "ESP32_HARDWARE",
        record_history=False,
    )
    stats = db.get_statistics()
    conn_status = "ESP32_CONNECTED" if hw_connected else "DISCONNECTED" if hw_disconnected else "DEMO_SIMULATED"

    return {
        "app_name": settings.APP_NAME,
        "subtitle": "AI-Powered Smart Water Distribution & Conservation",
        "status": analysis["status"],
        "total_water_monitored": round(sim_engine.total_water_monitored, 1),
        "current_flow_rate": round(sim_engine.flow_rate, 1),
        "current_pressure": round(sim_engine.pressure, 2),
        "current_water_level": round(sim_engine.reservoir_level, 1),
        "reservoir_capacity": sim_engine.reservoir_capacity,
        "water_usage": round(sim_engine.water_usage_today, 1),
        "water_saved_liters": round(sim_engine.water_saved_liters, 1),
        "active_alerts_count": stats["active_alerts_count"],
        "detected_defects_count": stats["detected_defects_count"],
        "pending_approvals_count": stats["pending_approvals_count"],
        "telemetry_source": sim_engine.telemetry_source,
        "sensor_connection_status": conn_status,
        "system_mode": sim_engine.mode,
        "timestamp": datetime.now().strftime("%H:%M:%S"),
        "decision_stage": analysis["decision_stage"],
        "possible_cause": analysis["possible_cause"],
        "recommended_action": analysis["recommended_action"],
        "suggested_valve_action": analysis.get("suggested_valve_action", "NONE"),
        "rules_triggered": analysis.get("rules_triggered", []),
        "rate_of_change": agent_engine.get_last_rate_of_change(),
        "is_streaming": sim_engine.is_streaming,
        "leak_active": sim_engine.leak_active,
        "leak_zone": sim_engine.leak_zone if sim_engine.leak_active else None,
        "leak_isolated": sim_engine.leak_isolated,
        "threat_contained": sim_engine.threat_contained,
    }


# ----------------- 7. STATISTICS, ANALYTICS, EXPORTS & OFFLINE SYNC ----------------- #

@app.get("/statistics", response_model=StatisticsResponse)
@app.get("/api/statistics", response_model=StatisticsResponse)
def get_statistics_endpoint():
    return db.get_statistics()


@app.get("/analytics/summary")
@app.get("/api/analytics/summary")
def get_analytics_summary():
    stats = db.get_statistics()
    daily = db.get_usage_rollups("DAILY")
    weekly = db.get_usage_rollups("WEEKLY")
    monthly = db.get_usage_rollups("MONTHLY")
    alerts = db.get_alerts(limit=100)
    defects = db.get_defect_detections(limit=50)
    readings = db.get_readings(limit=60)

    alert_by_type: Dict[str, int] = {}
    for a in alerts:
        if a["severity"] != "NORMAL":
            alert_by_type[a["alert_type"]] = alert_by_type.get(a["alert_type"], 0) + 1

    defect_by_type: Dict[str, int] = {}
    for d in defects:
        defect_by_type[d["primary_defect"]] = defect_by_type.get(d["primary_defect"], 0) + 1

    return {
        "statistics": stats,
        "usage": {
            "daily": daily,
            "weekly": weekly,
            "monthly": monthly,
            "note": "Daily/Weekly/Monthly usage and wastage figures combine live SQLite telemetry with seeded baseline rollups (clearly flagged as estimates where applicable).",
        },
        "trends": readings,
        "alerts_summary": {
            "total": len(alerts),
            "active": stats["active_alerts_count"],
            "by_type": alert_by_type,
            "recent": alerts[:15],
        },
        "defects_summary": {
            "total_scans": len(defects),
            "defects_found": stats["detected_defects_count"],
            "by_type": defect_by_type,
            "recent": [{k: v for k, v in d.items() if k != "thumbnail_b64"} for d in defects[:15]],
        },
    }


@app.get("/reports/export")
@app.get("/api/reports/export")
def export_report_csv(scope: str = Query("all", pattern="^(all|readings|alerts|defects)$")):
    output = io.StringIO()
    writer = csv.writer(output)

    if scope in ("all", "readings"):
        writer.writerow(["SECTION", "WATER_READINGS"])
        writer.writerow(["id", "timestamp", "flow_rate_lpm", "pressure_bar", "water_level_pct", "zone", "source"])
        for r in db.get_readings(limit=200):
            writer.writerow([
                r["id"],
                _sanitize_csv_cell(r["timestamp"]),
                r["flow_rate"],
                r["pressure"],
                r["water_level"],
                _sanitize_csv_cell(r.get("zone", "Main")),
                _sanitize_csv_cell(r.get("source", "SIMULATION")),
            ])
        writer.writerow([])

    if scope in ("all", "alerts"):
        writer.writerow(["SECTION", "ALERTS_HISTORY"])
        writer.writerow(["id", "timestamp", "alert_type", "severity", "status", "message", "recommended_action"])
        for a in db.get_alerts(limit=200):
            writer.writerow([
                a["id"],
                _sanitize_csv_cell(a["timestamp"]),
                _sanitize_csv_cell(a["alert_type"]),
                _sanitize_csv_cell(a["severity"]),
                _sanitize_csv_cell(a["status"]),
                _sanitize_csv_cell(a["message"]),
                _sanitize_csv_cell(a["recommended_action"]),
            ])
        writer.writerow([])

    if scope in ("all", "defects"):
        writer.writerow(["SECTION", "PIPELINE_DEFECT_DETECTIONS"])
        writer.writerow(["id", "timestamp", "filename", "status", "primary_defect", "severity", "confidence", "operator_verified"])
        for d in db.get_defect_detections(limit=100):
            writer.writerow([
                d["id"],
                _sanitize_csv_cell(d["timestamp"]),
                _sanitize_csv_cell(d["filename"]),
                _sanitize_csv_cell(d["status"]),
                _sanitize_csv_cell(d["primary_defect"]),
                _sanitize_csv_cell(d["severity"]),
                d["confidence"],
                _sanitize_csv_cell(d["operator_verified"]),
            ])

    csv_bytes = output.getvalue().encode("utf-8")
    filename = f"aquaagent_report_{scope}_{datetime.now().strftime('%Y%m%d_%H%M%S')}.csv"
    return StreamingResponse(
        io.BytesIO(csv_bytes),
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@app.post("/sync/batch")
@app.post("/api/sync/batch")
def sync_offline_batch(batch: OfflineSyncBatchRequest):
    """Synchronizes locally buffered offline rural field data when connectivity returns."""
    synced_count = 0
    skipped_duplicates = 0
    errors: List[Dict[str, str]] = []

    for item in batch.items:
        if db.is_client_synced(item.client_id):
            skipped_duplicates += 1
            continue

        try:
            itype = item.item_type.upper()
            if itype == "READING":
                flow = float(item.payload.get("flow_rate", 48.0))
                pres = float(item.payload.get("pressure", 3.8))
                lvl = float(item.payload.get("water_level", 75.0))
                if not (0 <= flow <= 500 and 0 <= pres <= 20 and 0 <= lvl <= 100):
                    raise ValueError("Reading values out of valid physical bounds")
                ts = item.created_at_local or datetime.now().strftime("%H:%M:%S")
                db.insert_reading(flow, pres, lvl, timestamp=ts, zone=str(item.payload.get("zone", "Rural-Offline")), source="OFFLINE_BUFFER_SYNC")
                analysis = agent_engine.analyze(flow, pres, lvl, record_history=False)
                if analysis["is_anomaly"]:
                    db.insert_alert(
                        alert_type=analysis["alert_type"],
                        severity=analysis["severity"],
                        message=f"[Synced Offline] {analysis['possible_cause']}",
                        recommended_action=analysis["recommended_action"],
                        status="ACTIVE",
                        timestamp=ts,
                    )
            elif itype == "ALERT_RESOLVE":
                aid = int(item.payload.get("alert_id", 0))
                if aid > 0:
                    db.resolve_alert(aid)
            elif itype == "FIELD_NOTE":
                note = str(item.payload.get("note", "")).strip()[:240]
                if note:
                    sim_engine.add_event("OFFLINE_FIELD_NOTE", "INFO", f"[{batch.device_label}] {note}")
            else:
                raise ValueError(f"Unsupported offline item_type '{item.item_type}'")

            db.record_sync_receipt(item.client_id, itype)
            synced_count += 1
        except Exception as exc:
            errors.append({"client_id": item.client_id, "error": str(exc)})

    if synced_count > 0:
        sim_engine.add_event(
            "OFFLINE_SYNC_COMPLETE",
            "NORMAL",
            f"Synchronized {synced_count} buffered record(s) from {batch.device_label}.",
        )

    return {
        "status": "ok",
        "synced_count": synced_count,
        "skipped_duplicates": skipped_duplicates,
        "errors": errors,
    }


# ----------------- 8. RECENT EVENTS FEED ----------------- #

@app.get("/events")
@app.get("/api/events")
def get_events():
    return {"events": sim_engine.events}


# ----------------- 9. DEMONSTRATION & SIMULATION CONTROLS ----------------- #

@app.post("/simulation/normal")
@app.post("/simulate/normal")
@app.post("/api/simulation/normal")
@app.post("/api/simulate/normal")
def set_normal():
    sim_engine.set_normal()
    return {"status": "ok", "mode": "NORMAL", "message": "Normal baseline data activated (Flow: ~48 L/min, Pressure: ~3.8 bar)."}


@app.post("/simulation/leak")
@app.post("/simulate/leak")
@app.post("/api/simulation/leak")
@app.post("/api/simulate/leak")
def simulate_leak():
    sim_engine.simulate_leak(flow=95.0, pressure=2.0, level=65.0)
    analysis = agent_engine.analyze(95.0, 2.0, 65.0, leak_active=True, leak_isolated=False)
    db.insert_reading(95.0, 2.0, 65.0)
    alert = db.insert_alert(
        alert_type=analysis["alert_type"],
        severity=analysis["severity"],
        message=analysis["possible_cause"],
        recommended_action=analysis["recommended_action"],
        status="ACTIVE",
    )
    return {
        "status": "ok",
        "mode": "LEAK",
        "flow_rate": 95.0,
        "pressure": 2.0,
        "alert": alert,
        "analysis": analysis,
    }


@app.post("/simulation/leak-step/{step}")
@app.post("/simulate/leak-step/{step}")
@app.post("/api/simulation/leak-step/{step}")
def simulate_leak_step_endpoint(step: int):
    sim_engine.simulate_leak_step(step)
    analysis = agent_engine.analyze(
        sim_engine.flow_rate,
        sim_engine.pressure,
        sim_engine.reservoir_level,
        leak_active=True,
        leak_isolated=False,
    )
    db.insert_reading(sim_engine.flow_rate, sim_engine.pressure, sim_engine.reservoir_level)
    alert = None
    if analysis["is_anomaly"]:
        alert = db.insert_alert(
            alert_type=analysis["alert_type"],
            severity=analysis["severity"],
            message=analysis["possible_cause"],
            recommended_action=analysis["recommended_action"],
            status="ACTIVE",
        )
    return {
        "status": "ok",
        "mode": "LEAK",
        "step": step,
        "flow_rate": sim_engine.flow_rate,
        "pressure": sim_engine.pressure,
        "alert": alert,
        "analysis": analysis,
    }


@app.post("/simulation/abnormal-pressure")
@app.post("/simulate/high-pressure")
@app.post("/simulate/abnormal-pressure")
@app.post("/api/simulation/abnormal-pressure")
@app.post("/api/simulate/high-pressure")
def simulate_abnormal_pressure():
    sim_engine.simulate_abnormal_pressure(flow=20.0, pressure=5.6, level=75.0)
    analysis = agent_engine.analyze(20.0, 5.6, 75.0)
    db.insert_reading(20.0, 5.6, 75.0)
    alert = db.insert_alert(
        alert_type=analysis["alert_type"],
        severity=analysis["severity"],
        message=analysis["possible_cause"],
        recommended_action=analysis["recommended_action"],
        status="ACTIVE",
    )
    return {
        "status": "ok",
        "mode": "ABNORMAL_PRESSURE",
        "flow_rate": 20.0,
        "pressure": 5.6,
        "alert": alert,
        "analysis": analysis,
    }


@app.post("/simulation/depletion")
@app.post("/simulate/tank-low")
@app.post("/simulate/depletion")
@app.post("/api/simulation/depletion")
@app.post("/api/simulate/tank-low")
def simulate_depletion():
    sim_engine.simulate_depletion(flow=45.0, pressure=3.4, level=22.0)
    analysis = agent_engine.analyze(45.0, 3.4, 22.0)
    db.insert_reading(45.0, 3.4, 22.0)
    alert = db.insert_alert(
        alert_type=analysis["alert_type"],
        severity=analysis["severity"],
        message=analysis["possible_cause"],
        recommended_action=analysis["recommended_action"],
        status="ACTIVE",
    )
    return {
        "status": "ok",
        "mode": "DEPLETION",
        "water_level": 22.0,
        "alert": alert,
        "analysis": analysis,
    }


@app.post("/simulation/manual")
@app.post("/api/simulation/manual")
def simulate_manual(req: ManualReadingRequest):
    sim_engine.set_manual(flow=req.flow_rate, pressure=req.pressure, level=req.water_level)
    analysis = agent_engine.analyze(req.flow_rate, req.pressure, req.water_level)
    db.insert_reading(req.flow_rate, req.pressure, req.water_level, source="MANUAL_INPUT")
    alert = None
    if analysis["is_anomaly"]:
        alert = db.insert_alert(
            alert_type=analysis["alert_type"],
            severity=analysis["severity"],
            message=analysis["possible_cause"],
            recommended_action=analysis["recommended_action"],
            status="ACTIVE",
        )
    return {
        "status": "ok",
        "mode": "MANUAL",
        "reading": {"flow_rate": req.flow_rate, "pressure": req.pressure, "water_level": req.water_level},
        "analysis": analysis,
        "alert": alert,
    }


@app.post("/simulation/speed/{multiplier}")
@app.post("/api/simulation/speed/{multiplier}")
def set_sim_speed(multiplier: float):
    if multiplier not in [1.0, 2.0, 5.0]:
        raise HTTPException(status_code=400, detail="Speed must be 1.0, 2.0, or 5.0")
    sim_engine.sim_speed = multiplier
    return {"status": "ok", "sim_speed": multiplier}


@app.post("/simulation/reset")
@app.post("/simulate/reset")
@app.post("/api/simulation/reset")
@app.post("/api/simulate/reset")
def reset_all():
    sim_engine.reset()
    db.clear_data()
    return {"status": "ok", "mode": "NORMAL", "message": "System and telemetry reset to baseline."}


@app.post("/simulation/toggle-stream")
@app.post("/api/simulation/toggle-stream")
def toggle_stream(req: ToggleStreamRequest):
    sim_engine.is_streaming = req.enabled
    return {"is_streaming": sim_engine.is_streaming}
