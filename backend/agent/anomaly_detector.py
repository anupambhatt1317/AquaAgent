from collections import deque
from datetime import datetime
from typing import Any, Deque, Dict, List, Optional
import math


class AquaAgentDecisionEngine:
    """
    AquaAgent 2.0 Decision-Support & Anomaly Detection Layer.
    Implements transparent deterministic + statistical rolling-window hydraulic anomaly detection:
    MONITOR -> DETECT -> ANALYZE -> PRIORITIZE -> ACT -> REPORT
    """

    NORMAL_FLOW_MIN = 40.0
    NORMAL_FLOW_MAX = 60.0
    NORMAL_PRESSURE_MIN = 3.0
    NORMAL_PRESSURE_MAX = 4.5
    NORMAL_LEVEL_MIN = 60.0
    NORMAL_LEVEL_MAX = 85.0

    def __init__(self, window_size: int = 20):
        self._flow_window: Deque[float] = deque(maxlen=window_size)
        self._pressure_window: Deque[float] = deque(maxlen=window_size)
        self._last_flow: Optional[float] = None
        self._last_pressure: Optional[float] = None
        self._last_roc: Dict[str, Any] = {
            "flow_delta_lpm": 0.0,
            "pressure_delta_bar": 0.0,
            "z_score_flow": 0.0,
            "z_score_pressure": 0.0,
        }

    def get_last_rate_of_change(self) -> Dict[str, Any]:
        return dict(self._last_roc)

    def _compute_stats(self, flow_rate: float, pressure: float) -> Dict[str, Any]:
        flow_delta = round(flow_rate - self._last_flow, 2) if self._last_flow is not None else 0.0
        pressure_delta = round(pressure - self._last_pressure, 2) if self._last_pressure is not None else 0.0

        z_flow = 0.0
        z_pressure = 0.0
        if len(self._flow_window) >= 6:
            mean_f = sum(self._flow_window) / len(self._flow_window)
            std_f = max(1.0, math.sqrt(sum((x - mean_f) ** 2 for x in self._flow_window) / len(self._flow_window)))
            z_flow = round((flow_rate - mean_f) / std_f, 2)

            mean_p = sum(self._pressure_window) / len(self._pressure_window)
            std_p = max(0.08, math.sqrt(sum((x - mean_p) ** 2 for x in self._pressure_window) / len(self._pressure_window)))
            z_pressure = round((pressure - mean_p) / std_p, 2)

        self._flow_window.append(flow_rate)
        self._pressure_window.append(pressure)
        self._last_flow = flow_rate
        self._last_pressure = pressure

        roc = {
            "flow_delta_lpm": flow_delta,
            "pressure_delta_bar": pressure_delta,
            "z_score_flow": z_flow,
            "z_score_pressure": z_pressure,
        }
        self._last_roc = roc
        return roc

    def analyze(
        self,
        flow_rate: float,
        pressure: float,
        water_level: float = 75.0,
        leak_active: bool = False,
        leak_isolated: bool = False,
        sensor_disconnected: bool = False,
        record_history: bool = True,
    ) -> Dict[str, Any]:
        """
        Evaluates current flow, pressure, and water level against normal operating ranges
        and rolling rate-of-change statistics.
        """
        roc = self._compute_stats(flow_rate, pressure) if record_history else {
            "flow_delta_lpm": 0.0,
            "pressure_delta_bar": 0.0,
            "z_score_flow": 0.0,
            "z_score_pressure": 0.0,
        }

        anomalies_detected: List[str] = []
        rules_triggered: List[str] = []
        severity = "NORMAL"
        status = "NORMAL"
        alert_type = "NOMINAL_TELEMETRY"
        possible_cause = "All hydraulic metrics within nominal operating baseline."
        recommended_action = "Maintain continuous automated monitoring."
        suggested_valve_action = "NONE"
        confidence = 0.98
        decision_stage = "MONITOR"

        if sensor_disconnected:
            severity = "MEDIUM"
            status = "WARNING"
            alert_type = "SENSOR_DISCONNECTED"
            possible_cause = "Hardware IoT sensor node failed to send heartbeat packet within timeout window."
            recommended_action = "Check ESP32 Wi-Fi/LoRa power supply, inspect field node wiring, and switch to manual reading backup."
            suggested_valve_action = "HOLD CURRENT"
            anomalies_detected.append("HEARTBEAT_TIMEOUT")
            rules_triggered.append("IOT_HEARTBEAT_TIMEOUT_EXCEEDED")
            confidence = 0.99
            decision_stage = "ALERT"

        elif leak_isolated:
            severity = "LOW"
            status = "NORMAL"
            alert_type = "BURST_CONTAINED"
            possible_cause = "Zone B pipe rupture successfully isolated by Valve V3."
            recommended_action = "Dispatch field crew for physical pipe inspection & repair."
            suggested_valve_action = "KEEP V3 CLOSED"
            rules_triggered.append("ZONE_B_ISOLATED_PRESSURE_RECOVERED")
            confidence = 0.99
            decision_stage = "REPORT"

        # Critical Anomaly: High Flow + Low Pressure (Major Pipe Rupture / Leak)
        elif flow_rate > 75.0 or (flow_rate > 60.0 and pressure < 2.9) or leak_active:
            severity = "HIGH"
            status = "CRITICAL"
            alert_type = "PIPE_RUPTURE_LEAK"
            possible_cause = "Unusual flow-pressure pattern (Major pipeline rupture / active leakage detected in Zone B)."
            recommended_action = "Request operator approval to close Valve V3, isolate Zone B, and inspect pipeline section."
            suggested_valve_action = "CLOSE V3"
            anomalies_detected.append("SURGE_FLOW_WITH_PRESSURE_COLLAPSE")
            if flow_rate > 75.0:
                rules_triggered.append(f"FLOW_GT_75_LPM ({flow_rate} L/min)")
            if flow_rate > 60.0 and pressure < 2.9:
                rules_triggered.append(f"CROSS_CORRELATION_SURGE_DROP (Flow {flow_rate} > 60 & Press {pressure} < 2.9)")
            if leak_active:
                rules_triggered.append("ZONE_B_ACTIVE_LEAK_SIGNATURE")
            if roc["pressure_delta_bar"] <= -0.5:
                rules_triggered.append(f"RAPID_PRESSURE_DROP ({roc['pressure_delta_bar']} bar/tick)")
            confidence = 0.96
            decision_stage = "PRIORITIZE"

        # High Pressure / Downstream Blockage
        elif pressure > 4.8 or (flow_rate < 30.0 and pressure > 4.2):
            severity = "HIGH"
            status = "CRITICAL"
            alert_type = "PRESSURE_SURGE_BLOCKAGE"
            possible_cause = "Abnormal pressure surge / downstream valve obstruction detected."
            recommended_action = "Inspect downstream control valves for blockage and authorize pressure relief throttling on V1."
            suggested_valve_action = "THROTTLE V1"
            anomalies_detected.append("HYDRAULIC_PRESSURE_OVERLOAD")
            if pressure > 4.8:
                rules_triggered.append(f"PRESSURE_GT_4_8_BAR ({pressure} bar)")
            if flow_rate < 30.0 and pressure > 4.2:
                rules_triggered.append(f"LOW_FLOW_HIGH_PRESSURE_BLOCKAGE (Flow {flow_rate} < 30 & Press {pressure} > 4.2)")
            confidence = 0.93
            decision_stage = "PRIORITIZE"

        # Reservoir Depletion
        elif water_level < 30.0:
            severity = "MEDIUM"
            status = "WARNING"
            alert_type = "RESERVOIR_LOW_LEVEL"
            possible_cause = "Reservoir storage critically low / upstream supply interruption."
            recommended_action = "Switch to secondary auxiliary reservoir and throttle non-essential agricultural/industrial outflow."
            suggested_valve_action = "THROTTLE V1"
            anomalies_detected.append("WATER_LEVEL_DEPLETION")
            rules_triggered.append(f"RESERVOIR_LEVEL_LT_30_PCT ({water_level}%)")
            confidence = 0.95
            decision_stage = "ANALYZE"

        # Tank High Level / Overflow Risk
        elif water_level > 92.0:
            severity = "LOW"
            status = "WARNING"
            alert_type = "TANK_OVERFLOW_RISK"
            possible_cause = "Storage tank approaching maximum overflow threshold."
            recommended_action = "Approve throttling main inlet valve V1 or divert overflow line to auxiliary storage."
            suggested_valve_action = "THROTTLE V1"
            anomalies_detected.append("HIGH_WATER_LEVEL_WARNING")
            rules_triggered.append(f"RESERVOIR_LEVEL_GT_92_PCT ({water_level}%)")
            confidence = 0.92
            decision_stage = "ANALYZE"

        # Moderate Flow Surge
        elif flow_rate > 60.0:
            severity = "MEDIUM"
            status = "WARNING"
            alert_type = "HIGH_FLOW_WARNING"
            possible_cause = "Flow rate exceeds upper normal threshold (40-60 L/min)."
            recommended_action = "Verify downstream consumption schedules and inspect feeder lines for developing leaks."
            suggested_valve_action = "MONITOR V2, V3, V4"
            anomalies_detected.append("ELEVATED_FLOW_RATE")
            rules_triggered.append(f"FLOW_GT_60_LPM ({flow_rate} L/min)")
            confidence = 0.88
            decision_stage = "DETECT"

        # Unusual Low Flow (possible pump stall or upstream supply cut)
        elif flow_rate < 22.0 and pressure < 3.0:
            severity = "MEDIUM"
            status = "WARNING"
            alert_type = "LOW_FLOW_SUPPLY_DROP"
            possible_cause = "Abnormally low flow and weak line pressure (possible pump trip or upstream supply interruption)."
            recommended_action = "Inspect main booster pump status and intake strainer."
            suggested_valve_action = "CHECK V1 PUMP"
            anomalies_detected.append("SUPPLY_STARVATION")
            rules_triggered.append(f"LOW_FLOW_LOW_PRESSURE ({flow_rate} L/min, {pressure} bar)")
            confidence = 0.87
            decision_stage = "DETECT"

        elif pressure < 2.9:
            severity = "MEDIUM"
            status = "WARNING"
            alert_type = "LOW_PRESSURE_WARNING"
            possible_cause = "Distribution line pressure below normal operating threshold (3.0-4.5 bar)."
            recommended_action = "Check booster pump output and inspect feeder manifold for pressure loss."
            suggested_valve_action = "CHECK V1 INLET"
            anomalies_detected.append("DEPRESSED_PRESSURE")
            rules_triggered.append(f"PRESSURE_LT_2_9_BAR ({pressure} bar)")
            confidence = 0.89
            decision_stage = "DETECT"

        elif abs(roc["z_score_flow"]) >= 2.8 or abs(roc["flow_delta_lpm"]) >= 12.0:
            severity = "LOW"
            status = "WARNING"
            alert_type = "UNUSUAL_FLOW_PATTERN"
            possible_cause = f"Rapid flow fluctuation detected (Δ {roc['flow_delta_lpm']} L/min, Z-score {roc['z_score_flow']})."
            recommended_action = "Monitor branch consumption and verify no unauthorized tapping or valve cycling."
            suggested_valve_action = "MONITOR"
            anomalies_detected.append("STATISTICAL_FLOW_SPIKE")
            rules_triggered.append(f"ROLLING_Z_SCORE_FLOW ({roc['z_score_flow']})")
            confidence = 0.81
            decision_stage = "DETECT"

        is_anomaly = severity != "NORMAL"

        return {
            "is_anomaly": is_anomaly,
            "status": status,
            "severity": severity,
            "alert_type": alert_type,
            "possible_cause": possible_cause,
            "recommended_action": recommended_action,
            "suggested_valve_action": suggested_valve_action,
            "confidence": confidence,
            "decision_stage": decision_stage if is_anomaly else "MONITOR",
            "anomalies": anomalies_detected,
            "rules_triggered": rules_triggered,
            "rate_of_change": roc,
            "evaluated_metrics": {
                "flow_rate": flow_rate,
                "flow_range": f"{self.NORMAL_FLOW_MIN} - {self.NORMAL_FLOW_MAX} L/min",
                "pressure": pressure,
                "pressure_range": f"{self.NORMAL_PRESSURE_MIN} - {self.NORMAL_PRESSURE_MAX} bar",
                "water_level": water_level,
                "water_level_range": f"{self.NORMAL_LEVEL_MIN} - {self.NORMAL_LEVEL_MAX} %",
            },
            "timestamp": datetime.now().strftime("%H:%M:%S"),
        }


agent_engine = AquaAgentDecisionEngine()
