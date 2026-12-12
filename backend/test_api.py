from fastapi.testclient import TestClient

import database as db
from agent.anomaly_detector import agent_engine
from main import app
from simulation.engine import sim_engine
from vision.defect_detector import generate_sample_pipeline_image


client = TestClient(app)


def test_health_and_system_status():
    db.init_db()
    res = client.get("/api/health")
    assert res.status_code == 200
    body = res.json()
    assert body["status"] == "online"
    assert body["database"] == "connected"

    status_res = client.get("/api/system-status")
    assert status_res.status_code == 200
    status_data = status_res.json()
    assert status_data["app_name"] == "AquaAgent 2.0"
    assert "sensor_connection_status" in status_data
    assert "detected_defects_count" in status_data


def test_anomaly_detection_rules():
    normal_res = agent_engine.analyze(flow_rate=48.0, pressure=3.8, water_level=75.0, record_history=False)
    assert normal_res["is_anomaly"] is False
    assert normal_res["status"] == "NORMAL"

    leak_res = agent_engine.analyze(flow_rate=95.0, pressure=2.0, water_level=65.0, record_history=False)
    assert leak_res["is_anomaly"] is True
    assert leak_res["status"] == "CRITICAL"
    assert leak_res["alert_type"] == "PIPE_RUPTURE_LEAK"
    assert len(leak_res["rules_triggered"]) >= 1

    surge_res = agent_engine.analyze(flow_rate=20.0, pressure=5.6, water_level=75.0, record_history=False)
    assert surge_res["status"] == "CRITICAL"
    assert surge_res["alert_type"] == "PRESSURE_SURGE_BLOCKAGE"

    depletion_res = agent_engine.analyze(flow_rate=45.0, pressure=3.5, water_level=22.0, record_history=False)
    assert depletion_res["severity"] == "MEDIUM"
    assert depletion_res["alert_type"] == "RESERVOIR_LOW_LEVEL"


def test_input_validation_rejects_out_of_bounds():
    bad_reading = client.post("/api/water-data", json={"flow_rate": -10, "pressure": 3.8, "water_level": 50})
    assert bad_reading.status_code == 422

    bad_level = client.post("/api/water-data", json={"flow_rate": 45, "pressure": 3.8, "water_level": 150})
    assert bad_level.status_code == 422


def test_pipeline_defect_detection_samples_and_history():
    # 1. Sample crack image should detect a defect with bounding boxes
    crack_bytes = generate_sample_pipeline_image("crack")
    res_crack = client.post(
        "/api/defects/analyze",
        files={"file": ("pipe_crack.png", crack_bytes, "image/png")},
    )
    assert res_crack.status_code == 200
    det = res_crack.json()["detection"]
    assert det["status"] == "DEFECT_DETECTED"
    assert len(det["bounding_boxes"]) >= 1
    assert 0.5 <= det["confidence"] <= 1.0
    assert det["metrics"]["exif_stripped"] is True

    # 2. Sample corrosion image
    rust_bytes = generate_sample_pipeline_image("corrosion")
    res_rust = client.post(
        "/api/defects/analyze",
        files={"file": ("pipe_rust.png", rust_bytes, "image/png")},
    )
    assert res_rust.status_code == 200
    assert res_rust.json()["detection"]["primary_defect"] == "CORROSION_RUST"

    # 3. Sample healthy pipe
    healthy_bytes = generate_sample_pipeline_image("healthy")
    res_ok = client.post(
        "/api/defects/analyze",
        files={"file": ("pipe_ok.png", healthy_bytes, "image/png")},
    )
    assert res_ok.status_code == 200
    assert res_ok.json()["detection"]["status"] == "NO_DEFECT"

    # 4. Operator verification & history listing
    verify_res = client.post(
        f"/api/defects/{det['id']}/verify",
        json={"verification_status": "CONFIRMED", "operator_notes": "Confirmed visually"},
    )
    assert verify_res.status_code == 200

    history_res = client.get("/api/defects")
    assert history_res.status_code == 200
    assert history_res.json()["total"] >= 3


def test_esp32_iot_telemetry_and_operator_approval_workflow():
    # ESP32 telemetry packet
    iot_res = client.post(
        "/api/telemetry",
        json={
            "flow_in": 88.5,
            "flow_out": 52.0,
            "pressure": 2.2,
            "zone": "Zone B",
            "device_id": "ESP32-TEST-01",
            "rssi": -64,
        },
    )
    assert iot_res.status_code == 200
    assert iot_res.json()["telemetry_source"] == "ESP32_HARDWARE"

    # Request operator approval to close V3
    req_res = client.post(
        "/api/approvals/request",
        json={
            "action_type": "VALVE_COMMAND",
            "target_id": "V3",
            "requested_action": "CLOSED",
            "proposed_by": "AI_ADVISORY",
            "reason": "Isolate Zone B leak detected by ESP32-TEST-01",
        },
    )
    assert req_res.status_code == 200
    action_id = req_res.json()["action"]["id"]

    # Unauthorized VIEWER role cannot approve or actuate valves
    viewer_app = client.post(
        f"/api/approvals/{action_id}/approve",
        json={"operator_name": "Guest", "operator_role": "VIEWER"},
    )
    assert viewer_app.status_code == 403

    viewer_valve = client.post(
        "/api/valves/V3/CLOSED",
        json={"action": "CLOSED", "operator_approved": True, "operator_role": "VIEWER"},
    )
    assert viewer_valve.status_code == 403

    # Approve and execute with authorized operator
    app_res = client.post(
        f"/api/approvals/{action_id}/approve",
        json={"operator_name": "Ramesh", "operator_role": "AUTHORIZED_OPERATOR"},
    )
    assert app_res.status_code == 200
    assert app_res.json()["approval_status"] == "APPROVED_AND_EXECUTED"
    assert sim_engine.valves["V3"]["status"] == "CLOSED"

    # Verify alerts contain both date and time
    alerts_res = client.get("/api/alerts?limit=5")
    assert alerts_res.status_code == 200
    if alerts_res.json()["alerts"]:
        latest_ts = alerts_res.json()["alerts"][0]["timestamp"]
        assert len(latest_ts) >= 16  # YYYY-MM-DD HH:MM:SS

    # Restore normal baseline
    client.post("/api/simulation/normal")
    assert sim_engine.telemetry_source == "DEMO_SIMULATION"


def test_offline_sync_and_analytics_csv_export():
    sync_res = client.post(
        "/api/sync/batch",
        json={
            "device_label": "Gram Panchayat Tablet",
            "items": [
                {
                    "client_id": "offline-test-1",
                    "item_type": "READING",
                    "created_at_local": "10:15:00",
                    "payload": {"flow_rate": 49.5, "pressure": 3.7, "water_level": 74.0, "zone": "Zone A"},
                },
                {
                    "client_id": "offline-test-2",
                    "item_type": "FIELD_NOTE",
                    "created_at_local": "10:16:00",
                    "payload": {"note": "Inspected handpump feeder joint"},
                },
            ],
        },
    )
    assert sync_res.status_code == 200
    assert sync_res.json()["synced_count"] >= 0

    analytics = client.get("/api/analytics/summary")
    assert analytics.status_code == 200
    a_body = analytics.json()
    assert len(a_body["usage"]["daily"]) == 7
    assert len(a_body["usage"]["weekly"]) == 4
    assert len(a_body["usage"]["monthly"]) == 6

    csv_res = client.get("/api/reports/export?scope=all")
    assert csv_res.status_code == 200
    assert "text/csv" in csv_res.headers["content-type"]
    assert "WATER_READINGS" in csv_res.text


def test_manual_override_clears_leak_and_reset_restores_demo():
    # Trigger leak, then override manually with normal readings
    client.post("/api/simulation/leak")
    st_leak = client.get("/api/system-status").json()
    assert st_leak["status"] == "CRITICAL"

    client.post("/api/simulation/manual", json={"flow_rate": 48.0, "pressure": 3.8, "water_level": 75.0})
    st_manual = client.get("/api/system-status").json()
    assert st_manual["status"] == "NORMAL"
    assert st_manual["leak_active"] is False

    # Reset clears stale hardware node records and returns DEMO_SIMULATED
    client.post("/api/simulation/reset")
    st_reset = client.get("/api/system-status").json()
    assert st_reset["sensor_connection_status"] == "DEMO_SIMULATED"

