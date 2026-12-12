import json
import random
import sqlite3
import time
from datetime import datetime, timedelta
from typing import Any, Dict, List, Optional

from config import logger, settings

DB_PATH = settings.DB_PATH


def get_connection() -> sqlite3.Connection:
    conn = sqlite3.connect(DB_PATH, check_same_thread=False)
    conn.row_factory = sqlite3.Row
    return conn


def init_db() -> None:
    """Create SQLite tables for telemetry, alerts, defect detections, operator approvals, IoT nodes, and analytics rollups."""
    conn = get_connection()
    try:
        cursor = conn.cursor()
        cursor.execute("PRAGMA journal_mode=WAL;")

        # Table 1: water_readings (preserved + source/zone metadata)
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS water_readings (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                timestamp TEXT NOT NULL,
                flow_rate REAL NOT NULL,
                pressure REAL NOT NULL,
                water_level REAL NOT NULL,
                zone TEXT DEFAULT 'Main',
                source TEXT DEFAULT 'SIMULATION',
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        """)
        # Safe column migration if upgrading an existing aquaagent.db
        existing_cols = {row["name"] for row in cursor.execute("PRAGMA table_info(water_readings)").fetchall()}
        if "zone" not in existing_cols:
            cursor.execute("ALTER TABLE water_readings ADD COLUMN zone TEXT DEFAULT 'Main'")
        if "source" not in existing_cols:
            cursor.execute("ALTER TABLE water_readings ADD COLUMN source TEXT DEFAULT 'SIMULATION'")

        # Table 2: alerts
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS alerts (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                timestamp TEXT NOT NULL,
                alert_type TEXT NOT NULL,
                severity TEXT NOT NULL,
                message TEXT NOT NULL,
                recommended_action TEXT NOT NULL,
                status TEXT NOT NULL DEFAULT 'ACTIVE',
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        """)

        # Table 3: defect_detections (AI Computer Vision history)
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS defect_detections (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                filename TEXT NOT NULL,
                timestamp TEXT NOT NULL,
                status TEXT NOT NULL,
                primary_defect TEXT NOT NULL,
                severity TEXT NOT NULL,
                confidence REAL NOT NULL,
                bounding_boxes_json TEXT NOT NULL,
                analysis_mode TEXT NOT NULL,
                summary TEXT NOT NULL,
                recommended_action TEXT NOT NULL,
                metrics_json TEXT NOT NULL,
                thumbnail_b64 TEXT,
                operator_verified TEXT NOT NULL DEFAULT 'PENDING',
                operator_notes TEXT DEFAULT '',
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        """)

        # Table 4: operator_actions (Approval queue & audit log)
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS operator_actions (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                timestamp TEXT NOT NULL,
                action_type TEXT NOT NULL,
                target_id TEXT NOT NULL,
                requested_action TEXT NOT NULL,
                proposed_by TEXT NOT NULL,
                approval_status TEXT NOT NULL DEFAULT 'PENDING_APPROVAL',
                operator_name TEXT DEFAULT 'Operator',
                reason TEXT NOT NULL,
                notes TEXT DEFAULT '',
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        """)

        # Table 5: iot_nodes (ESP32 / Gateway status tracking)
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS iot_nodes (
                node_id TEXT PRIMARY KEY,
                zone TEXT NOT NULL,
                source_type TEXT NOT NULL,
                status TEXT NOT NULL,
                last_seen_epoch REAL NOT NULL,
                last_seen_str TEXT NOT NULL,
                rssi INTEGER,
                battery_v REAL
            )
        """)

        # Table 6: usage_rollups (Daily / Weekly / Monthly analytics baseline + estimates)
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS usage_rollups (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                period_type TEXT NOT NULL,
                period_label TEXT NOT NULL,
                usage_liters REAL NOT NULL,
                wastage_estimate_liters REAL NOT NULL,
                avg_flow REAL NOT NULL,
                avg_pressure REAL NOT NULL,
                is_estimate INTEGER NOT NULL DEFAULT 1,
                sort_order INTEGER NOT NULL DEFAULT 0
            )
        """)

        # Table 7: sync_receipts (Offline synchronization idempotency)
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS sync_receipts (
                client_id TEXT PRIMARY KEY,
                item_type TEXT NOT NULL,
                synced_at TEXT NOT NULL
            )
        """)

        # Seed water_readings if empty
        cursor.execute("SELECT COUNT(*) as count FROM water_readings")
        if cursor.fetchone()["count"] == 0:
            seed_baseline_data(cursor)

        # Seed usage_rollups if empty
        cursor.execute("SELECT COUNT(*) as count FROM usage_rollups")
        if cursor.fetchone()["count"] == 0:
            seed_usage_rollups(cursor)

        # Seed default simulation node entry if empty
        cursor.execute("SELECT COUNT(*) as count FROM iot_nodes")
        if cursor.fetchone()["count"] == 0:
            now_epoch = time.time()
            cursor.execute("""
                INSERT INTO iot_nodes (node_id, zone, source_type, status, last_seen_epoch, last_seen_str, rssi, battery_v)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            """, (
                "SIM-DIGITAL-TWIN",
                "All Zones (A, B, C)",
                "DEMO_SIMULATION",
                "DEMO_SIMULATED",
                now_epoch,
                datetime.now().strftime("%H:%M:%S"),
                None,
                None,
            ))

        conn.commit()
        logger.info("SQLite database initialized at %s", DB_PATH)
    finally:
        conn.close()


def seed_baseline_data(cursor: sqlite3.Cursor) -> None:
    """Seed initial 20 realistic readings so dashboard charts and stats are rich on first load."""
    now_ts = time.time()
    for i in range(20, 0, -1):
        t_str = datetime.fromtimestamp(now_ts - i * 5).strftime("%H:%M:%S")
        flow = round(48.0 + random.uniform(-2.5, 2.5), 1)
        pressure = round(3.8 + random.uniform(-0.15, 0.15), 2)
        level = round(75.0 + random.uniform(-1.0, 1.0), 1)
        cursor.execute("""
            INSERT INTO water_readings (timestamp, flow_rate, pressure, water_level, zone, source)
            VALUES (?, ?, ?, ?, 'Main', 'SIMULATION')
        """, (t_str, flow, pressure, level))


def seed_usage_rollups(cursor: sqlite3.Cursor) -> None:
    """Seed clearly-labeled historical baseline estimates for Daily, Weekly, and Monthly analytics."""
    today = datetime.now()
    # Daily (last 7 days)
    daily_flows = [46.8, 47.4, 49.1, 52.3, 47.9, 46.2, 48.0]
    daily_waste = [110, 130, 145, 680, 120, 95, 105]
    for idx in range(7):
        dt = today - timedelta(days=6 - idx)
        label = dt.strftime("%d %b")
        usage = round(daily_flows[idx] * 60 * 14.5, 0)  # ~14.5 active supply hrs/day
        cursor.execute("""
            INSERT INTO usage_rollups (period_type, period_label, usage_liters, wastage_estimate_liters, avg_flow, avg_pressure, is_estimate, sort_order)
            VALUES ('DAILY', ?, ?, ?, ?, ?, 1, ?)
        """, (label, usage, daily_waste[idx], daily_flows[idx], round(3.82 - (idx % 3) * 0.04, 2), idx))

    # Weekly (last 4 weeks)
    weekly_data = [
        ("Week -3", 278400, 1850, 47.2, 3.81),
        ("Week -2", 284100, 2120, 48.1, 3.76),
        ("Week -1", 271900, 1420, 46.5, 3.84),
        ("This Week", 286500, 1385, 48.4, 3.79),
    ]
    for idx, (lbl, use_l, waste_l, fl, pr) in enumerate(weekly_data):
        cursor.execute("""
            INSERT INTO usage_rollups (period_type, period_label, usage_liters, wastage_estimate_liters, avg_flow, avg_pressure, is_estimate, sort_order)
            VALUES ('WEEKLY', ?, ?, ?, ?, ?, 1, ?)
        """, (lbl, use_l, waste_l, fl, pr, idx))

    # Monthly (last 6 months)
    for idx in range(6):
        m_dt = today - timedelta(days=(5 - idx) * 30)
        lbl = m_dt.strftime("%b %Y")
        usage = 1140000 + (idx % 3) * 42000
        waste = max(3200, 7800 - idx * 750)  # Declining wastage after AquaAgent rollout
        cursor.execute("""
            INSERT INTO usage_rollups (period_type, period_label, usage_liters, wastage_estimate_liters, avg_flow, avg_pressure, is_estimate, sort_order)
            VALUES ('MONTHLY', ?, ?, ?, ?, ?, 1, ?)
        """, (lbl, usage, waste, round(47.5 + (idx % 2) * 0.8, 1), round(3.78 + (idx % 2) * 0.05, 2), idx))


def insert_reading(
    flow_rate: float,
    pressure: float,
    water_level: float,
    timestamp: Optional[str] = None,
    zone: str = "Main",
    source: str = "SIMULATION",
) -> Dict[str, Any]:
    if not timestamp:
        timestamp = datetime.now().strftime("%H:%M:%S")
    conn = get_connection()
    try:
        cursor = conn.cursor()
        cursor.execute("""
            INSERT INTO water_readings (timestamp, flow_rate, pressure, water_level, zone, source)
            VALUES (?, ?, ?, ?, ?, ?)
        """, (timestamp, round(flow_rate, 2), round(pressure, 2), round(water_level, 2), zone, source))
        reading_id = cursor.lastrowid
        conn.commit()
        return {
            "id": reading_id,
            "timestamp": timestamp,
            "flow_rate": round(flow_rate, 2),
            "pressure": round(pressure, 2),
            "water_level": round(water_level, 2),
            "zone": zone,
            "source": source,
        }
    finally:
        conn.close()


def insert_alert(
    alert_type: str,
    severity: str,
    message: str,
    recommended_action: str,
    status: str = "ACTIVE",
    timestamp: Optional[str] = None,
) -> Dict[str, Any]:
    if not timestamp:
        timestamp = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    elif len(timestamp) <= 8:
        timestamp = f"{datetime.now().strftime('%Y-%m-%d')} {timestamp}"
    conn = get_connection()
    try:
        cursor = conn.cursor()
        cursor.execute("""
            INSERT INTO alerts (timestamp, alert_type, severity, message, recommended_action, status)
            VALUES (?, ?, ?, ?, ?, ?)
        """, (timestamp, alert_type, severity, message, recommended_action, status))
        alert_id = cursor.lastrowid
        conn.commit()
        return {
            "id": alert_id,
            "timestamp": timestamp,
            "alert_type": alert_type,
            "severity": severity,
            "message": message,
            "recommended_action": recommended_action,
            "status": status,
        }
    finally:
        conn.close()


def get_readings(limit: int = 30) -> List[Dict[str, Any]]:
    conn = get_connection()
    try:
        cursor = conn.cursor()
        cursor.execute("""
            SELECT id, timestamp, flow_rate, pressure, water_level, zone, source, created_at
            FROM water_readings
            ORDER BY id DESC
            LIMIT ?
        """, (limit,))
        rows = cursor.fetchall()
        return [dict(r) for r in reversed(rows)]
    finally:
        conn.close()


def get_alerts(limit: int = 50, status_filter: Optional[str] = None) -> List[Dict[str, Any]]:
    conn = get_connection()
    try:
        cursor = conn.cursor()
        if status_filter:
            cursor.execute("""
                SELECT id, timestamp, alert_type, severity, message, recommended_action, status, created_at
                FROM alerts
                WHERE status = ?
                ORDER BY id DESC
                LIMIT ?
            """, (status_filter.upper(), limit))
        else:
            cursor.execute("""
                SELECT id, timestamp, alert_type, severity, message, recommended_action, status, created_at
                FROM alerts
                ORDER BY id DESC
                LIMIT ?
            """, (limit,))
        return [dict(r) for r in cursor.fetchall()]
    finally:
        conn.close()


def resolve_alert(alert_id: int) -> bool:
    conn = get_connection()
    try:
        cursor = conn.cursor()
        cursor.execute("UPDATE alerts SET status = 'RESOLVED' WHERE id = ?", (alert_id,))
        success = cursor.rowcount > 0
        conn.commit()
        return success
    finally:
        conn.close()


def insert_defect_detection(record: Dict[str, Any]) -> Dict[str, Any]:
    conn = get_connection()
    try:
        cursor = conn.cursor()
        cursor.execute("""
            INSERT INTO defect_detections (
                filename, timestamp, status, primary_defect, severity, confidence,
                bounding_boxes_json, analysis_mode, summary, recommended_action,
                metrics_json, thumbnail_b64, operator_verified, operator_notes
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """, (
            record["filename"],
            record["timestamp"],
            record["status"],
            record["primary_defect"],
            record["severity"],
            record["confidence"],
            json.dumps(record["bounding_boxes"]),
            record["analysis_mode"],
            record["summary"],
            record["recommended_action"],
            json.dumps(record.get("metrics", {})),
            record.get("thumbnail_b64"),
            record.get("operator_verified", "PENDING"),
            record.get("operator_notes", ""),
        ))
        defect_id = cursor.lastrowid
        conn.commit()
        return {**record, "id": defect_id}
    finally:
        conn.close()


def get_defect_detections(limit: int = 30) -> List[Dict[str, Any]]:
    conn = get_connection()
    try:
        cursor = conn.cursor()
        cursor.execute("""
            SELECT id, filename, timestamp, status, primary_defect, severity, confidence,
                   bounding_boxes_json, analysis_mode, summary, recommended_action,
                   metrics_json, thumbnail_b64, operator_verified, operator_notes, created_at
            FROM defect_detections
            ORDER BY id DESC
            LIMIT ?
        """, (limit,))
        results = []
        for row in cursor.fetchall():
            item = dict(row)
            item["bounding_boxes"] = json.loads(item.pop("bounding_boxes_json") or "[]")
            item["metrics"] = json.loads(item.pop("metrics_json") or "{}")
            results.append(item)
        return results
    finally:
        conn.close()


def verify_defect_detection(defect_id: int, verification_status: str, notes: str = "") -> bool:
    conn = get_connection()
    try:
        cursor = conn.cursor()
        cursor.execute("""
            UPDATE defect_detections
            SET operator_verified = ?, operator_notes = ?
            WHERE id = ?
        """, (verification_status, notes, defect_id))
        ok = cursor.rowcount > 0
        conn.commit()
        return ok
    finally:
        conn.close()


def create_operator_action(
    action_type: str,
    target_id: str,
    requested_action: str,
    proposed_by: str,
    reason: str,
    approval_status: str = "PENDING_APPROVAL",
    operator_name: str = "Operator",
    notes: str = "",
) -> Dict[str, Any]:
    ts = datetime.now().strftime("%H:%M:%S")
    conn = get_connection()
    try:
        cursor = conn.cursor()
        cursor.execute("""
            INSERT INTO operator_actions (
                timestamp, action_type, target_id, requested_action,
                proposed_by, approval_status, operator_name, reason, notes
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        """, (ts, action_type, target_id, requested_action, proposed_by, approval_status, operator_name, reason, notes))
        action_id = cursor.lastrowid
        conn.commit()
        return {
            "id": action_id,
            "timestamp": ts,
            "action_type": action_type,
            "target_id": target_id,
            "requested_action": requested_action,
            "proposed_by": proposed_by,
            "approval_status": approval_status,
            "operator_name": operator_name,
            "reason": reason,
            "notes": notes,
        }
    finally:
        conn.close()


def get_operator_actions(limit: int = 50, status_filter: Optional[str] = None) -> List[Dict[str, Any]]:
    conn = get_connection()
    try:
        cursor = conn.cursor()
        if status_filter:
            cursor.execute("""
                SELECT * FROM operator_actions
                WHERE approval_status = ?
                ORDER BY id DESC LIMIT ?
            """, (status_filter, limit))
        else:
            cursor.execute("SELECT * FROM operator_actions ORDER BY id DESC LIMIT ?", (limit,))
        return [dict(r) for r in cursor.fetchall()]
    finally:
        conn.close()


def get_operator_action_by_id(action_id: int) -> Optional[Dict[str, Any]]:
    conn = get_connection()
    try:
        cursor = conn.cursor()
        cursor.execute("SELECT * FROM operator_actions WHERE id = ?", (action_id,))
        row = cursor.fetchone()
        return dict(row) if row else None
    finally:
        conn.close()


def update_operator_action_status(action_id: int, status: str, operator_name: str, notes: str = "") -> bool:
    conn = get_connection()
    try:
        cursor = conn.cursor()
        cursor.execute("""
            UPDATE operator_actions
            SET approval_status = ?, operator_name = ?, notes = ?
            WHERE id = ?
        """, (status, operator_name, notes, action_id))
        ok = cursor.rowcount > 0
        conn.commit()
        return ok
    finally:
        conn.close()


def upsert_iot_node(
    node_id: str,
    zone: str,
    source_type: str,
    status: str,
    rssi: Optional[int] = None,
    battery_v: Optional[float] = None,
) -> None:
    now_epoch = time.time()
    now_str = datetime.now().strftime("%H:%M:%S")
    conn = get_connection()
    try:
        cursor = conn.cursor()
        cursor.execute("""
            INSERT INTO iot_nodes (node_id, zone, source_type, status, last_seen_epoch, last_seen_str, rssi, battery_v)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(node_id) DO UPDATE SET
                zone = excluded.zone,
                source_type = excluded.source_type,
                status = excluded.status,
                last_seen_epoch = excluded.last_seen_epoch,
                last_seen_str = excluded.last_seen_str,
                rssi = COALESCE(excluded.rssi, iot_nodes.rssi),
                battery_v = COALESCE(excluded.battery_v, iot_nodes.battery_v)
        """, (node_id, zone, source_type, status, now_epoch, now_str, rssi, battery_v))
        conn.commit()
    finally:
        conn.close()


def get_iot_nodes() -> List[Dict[str, Any]]:
    conn = get_connection()
    try:
        cursor = conn.cursor()
        cursor.execute("SELECT * FROM iot_nodes ORDER BY last_seen_epoch DESC")
        now_epoch = time.time()
        nodes = []
        for row in cursor.fetchall():
            d = dict(row)
            d["seconds_since_seen"] = round(max(0.0, now_epoch - d["last_seen_epoch"]), 1)
            nodes.append(d)
        return nodes
    finally:
        conn.close()


def check_and_mark_stale_iot_nodes(timeout_sec: float) -> List[Dict[str, Any]]:
    """Checks hardware ESP32 nodes; if timed out, marks DISCONNECTED and returns newly disconnected nodes."""
    conn = get_connection()
    newly_disconnected = []
    try:
        cursor = conn.cursor()
        now_epoch = time.time()
        cursor.execute("SELECT * FROM iot_nodes WHERE source_type = 'ESP32_HARDWARE' AND status = 'CONNECTED'")
        for row in cursor.fetchall():
            if (now_epoch - row["last_seen_epoch"]) > timeout_sec:
                cursor.execute("UPDATE iot_nodes SET status = 'DISCONNECTED' WHERE node_id = ?", (row["node_id"],))
                newly_disconnected.append(dict(row))
        conn.commit()
        return newly_disconnected
    finally:
        conn.close()


def is_client_synced(client_id: str) -> bool:
    conn = get_connection()
    try:
        cursor = conn.cursor()
        cursor.execute("SELECT 1 FROM sync_receipts WHERE client_id = ?", (client_id,))
        return cursor.fetchone() is not None
    finally:
        conn.close()


def record_sync_receipt(client_id: str, item_type: str) -> None:
    conn = get_connection()
    try:
        cursor = conn.cursor()
        cursor.execute("""
            INSERT OR IGNORE INTO sync_receipts (client_id, item_type, synced_at)
            VALUES (?, ?, ?)
        """, (client_id, item_type, datetime.now().isoformat(timespec="seconds")))
        conn.commit()
    finally:
        conn.close()


def get_usage_rollups(period_type: str) -> List[Dict[str, Any]]:
    conn = get_connection()
    try:
        cursor = conn.cursor()
        cursor.execute("""
            SELECT period_type, period_label, usage_liters, wastage_estimate_liters, avg_flow, avg_pressure, is_estimate
            FROM usage_rollups
            WHERE period_type = ?
            ORDER BY sort_order ASC
        """, (period_type.upper(),))
        return [dict(r) for r in cursor.fetchall()]
    finally:
        conn.close()


def get_statistics() -> Dict[str, Any]:
    conn = get_connection()
    try:
        cursor = conn.cursor()
        cursor.execute("""
            SELECT
                COUNT(*) as total_samples,
                AVG(flow_rate) as avg_flow,
                MAX(flow_rate) as max_flow,
                MIN(flow_rate) as min_flow,
                AVG(pressure) as avg_pressure,
                MAX(pressure) as max_pressure,
                AVG(water_level) as avg_level
            FROM water_readings
        """)
        stats_row = cursor.fetchone()

        cursor.execute("SELECT COUNT(*) as active_alerts FROM alerts WHERE status = 'ACTIVE' AND severity != 'NORMAL'")
        active_alerts = cursor.fetchone()["active_alerts"]

        cursor.execute("SELECT COUNT(*) as total_alerts FROM alerts WHERE severity != 'NORMAL'")
        total_alerts = cursor.fetchone()["total_alerts"]

        cursor.execute("SELECT COUNT(*) as defects_cnt FROM defect_detections WHERE status = 'DEFECT_DETECTED'")
        detected_defects = cursor.fetchone()["defects_cnt"]

        cursor.execute("SELECT COUNT(*) as pending_cnt FROM operator_actions WHERE approval_status = 'PENDING_APPROVAL'")
        pending_approvals = cursor.fetchone()["pending_cnt"]

        total_samples = stats_row["total_samples"] or 1
        avg_flow = stats_row["avg_flow"] or 48.0
        total_water_monitored_l = round(125000 + (avg_flow * (total_samples * 2.5 / 60.0)), 1)

        # Estimate wastage when flow exceeds nominal 60 L/min across samples
        cursor.execute("SELECT SUM(MAX(0, flow_rate - 60.0) * (2.0 / 60.0)) as est_waste FROM water_readings")
        est_waste_row = cursor.fetchone()
        est_waste = round(float(est_waste_row["est_waste"] or 0.0), 1)

        return {
            "total_water_monitored_liters": total_water_monitored_l,
            "total_samples": total_samples,
            "avg_flow_rate": round(avg_flow, 2),
            "peak_flow_rate": round(stats_row["max_flow"] or 0, 2),
            "min_flow_rate": round(stats_row["min_flow"] or 0, 2),
            "avg_pressure": round(stats_row["avg_pressure"] or 0, 2),
            "peak_pressure": round(stats_row["max_pressure"] or 0, 2),
            "avg_water_level": round(stats_row["avg_level"] or 0, 2),
            "active_alerts_count": active_alerts,
            "total_alerts_count": total_alerts,
            "detected_defects_count": detected_defects,
            "pending_approvals_count": pending_approvals,
            "water_saved_estimated_liters": round(1450.0 + (active_alerts * 320.0), 1),
            "water_wastage_estimated_liters": est_waste,
            "efficiency_score": 98.4 if active_alerts == 0 else max(82.0, round(98.4 - active_alerts * 4.5, 1)),
        }
    finally:
        conn.close()


def clear_data() -> None:
    """Clear operational telemetry/alerts and re-seed baseline."""
    conn = get_connection()
    try:
        cursor = conn.cursor()
        cursor.execute("DELETE FROM water_readings")
        cursor.execute("DELETE FROM alerts")
        cursor.execute("DELETE FROM operator_actions WHERE approval_status = 'PENDING_APPROVAL'")
        cursor.execute("DELETE FROM iot_nodes WHERE source_type != 'DEMO_SIMULATION'")
        seed_baseline_data(cursor)
        conn.commit()
    finally:
        conn.close()
