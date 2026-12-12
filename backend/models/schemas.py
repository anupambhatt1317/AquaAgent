from pydantic import BaseModel, Field, field_validator
from typing import List, Optional, Dict, Any


class WaterReadingCreate(BaseModel):
    flow_rate: float = Field(..., ge=0.0, le=500.0, description="Flow rate in Liters per minute (L/min)")
    pressure: float = Field(..., ge=0.0, le=20.0, description="Pipeline pressure in bar")
    water_level: Optional[float] = Field(75.0, ge=0.0, le=100.0, description="Reservoir or tank water level in %")
    timestamp: Optional[str] = Field(None, max_length=32)
    zone: Optional[str] = Field("Main", max_length=64)
    source: Optional[str] = Field("API_INGEST", max_length=32)


class IoTTelemetryRequest(BaseModel):
    flow_in: float = Field(..., ge=0.0, le=500.0, description="Inflow rate in L/min")
    flow_out: float = Field(..., ge=0.0, le=500.0, description="Outflow rate in L/min")
    pressure: float = Field(..., ge=0.0, le=20.0, description="Pipeline pressure in bar")
    water_level: Optional[float] = Field(75.0, ge=0.0, le=100.0)
    zone: Optional[str] = Field("Zone B", max_length=64)
    device_id: Optional[str] = Field("ESP32-NODE-01", max_length=64)
    rssi: Optional[int] = Field(None, ge=-120, le=0)
    battery_v: Optional[float] = Field(None, ge=0.0, le=15.0)


class WaterReadingResponse(BaseModel):
    id: int
    timestamp: str
    flow_rate: float
    pressure: float
    water_level: float


class AnalyzeRequest(BaseModel):
    flow_rate: float = Field(..., ge=0.0, le=500.0)
    pressure: float = Field(..., ge=0.0, le=20.0)
    water_level: Optional[float] = Field(75.0, ge=0.0, le=100.0)


class AnalyzeResponse(BaseModel):
    is_anomaly: bool
    status: str
    severity: str
    alert_type: str
    possible_cause: str
    recommended_action: str
    suggested_valve_action: Optional[str] = "NONE"
    confidence: float
    decision_stage: str
    anomalies: List[str]
    rules_triggered: List[str] = []
    rate_of_change: Dict[str, Any] = {}
    evaluated_metrics: Dict[str, Any]
    timestamp: str


class AlertItem(BaseModel):
    id: int
    timestamp: str
    alert_type: str
    severity: str
    message: str
    recommended_action: str
    status: str


class SystemStatusResponse(BaseModel):
    app_name: str = "AquaAgent 2.0"
    subtitle: str = "AI-Powered Smart Water Distribution & Conservation"
    status: str  # NORMAL, WARNING, CRITICAL
    total_water_monitored: float
    current_flow_rate: float
    current_pressure: float
    current_water_level: float
    reservoir_capacity: float
    water_usage: float
    water_saved_liters: float
    active_alerts_count: int
    detected_defects_count: int = 0
    pending_approvals_count: int = 0
    telemetry_source: str = "DEMO_SIMULATION"
    sensor_connection_status: str = "DEMO_SIMULATED"
    system_mode: str
    timestamp: str
    decision_stage: str
    possible_cause: str
    recommended_action: str
    suggested_valve_action: Optional[str] = None
    rules_triggered: List[str] = []
    rate_of_change: Dict[str, Any] = {}
    is_streaming: bool
    leak_active: bool
    leak_zone: Optional[str]
    leak_isolated: bool
    threat_contained: bool


class StatisticsResponse(BaseModel):
    total_water_monitored_liters: float
    total_samples: int
    avg_flow_rate: float
    peak_flow_rate: float
    min_flow_rate: float
    avg_pressure: float
    peak_pressure: float
    avg_water_level: float
    active_alerts_count: int
    total_alerts_count: int
    detected_defects_count: int = 0
    water_saved_estimated_liters: float
    water_wastage_estimated_liters: float = 0.0
    efficiency_score: float


class ValveActionRequest(BaseModel):
    action: str = Field(..., description="OPEN, CLOSED, or AUTO")
    operator_approved: bool = Field(False, description="Explicit operator confirmation")
    operator_name: Optional[str] = Field("Field Operator", max_length=64)
    operator_role: Optional[str] = Field("AUTHORIZED_OPERATOR", max_length=32)
    reason: Optional[str] = Field("", max_length=256)

    @field_validator("action")
    @classmethod
    def validate_action(cls, v: str) -> str:
        val = v.strip().upper()
        if val not in {"OPEN", "CLOSED", "AUTO"}:
            raise ValueError("Action must be OPEN, CLOSED, or AUTO")
        return val


class ApprovalCreateRequest(BaseModel):
    action_type: str = Field("VALVE_COMMAND", max_length=32)
    target_id: str = Field(..., min_length=1, max_length=32)
    requested_action: str = Field(..., min_length=1, max_length=32)
    proposed_by: str = Field("AI_ADVISORY", max_length=32)
    reason: str = Field(..., min_length=3, max_length=300)
    operator_name: Optional[str] = Field("Operator", max_length=64)


class ApprovalDecisionRequest(BaseModel):
    operator_name: Optional[str] = Field("Field Operator", max_length=64)
    operator_role: Optional[str] = Field("AUTHORIZED_OPERATOR", max_length=32)
    notes: Optional[str] = Field("", max_length=256)


class DefectVerifyRequest(BaseModel):
    verification_status: str = Field(..., description="CONFIRMED or DISMISSED")
    operator_notes: Optional[str] = Field("", max_length=256)

    @field_validator("verification_status")
    @classmethod
    def validate_verification(cls, v: str) -> str:
        val = v.strip().upper()
        if val not in {"CONFIRMED", "DISMISSED", "PENDING"}:
            raise ValueError("verification_status must be CONFIRMED, DISMISSED, or PENDING")
        return val


class ManualReadingRequest(BaseModel):
    flow_rate: float = Field(..., ge=0.0, le=500.0)
    pressure: float = Field(..., ge=0.0, le=20.0)
    water_level: float = Field(75.0, ge=0.0, le=100.0)


class ToggleStreamRequest(BaseModel):
    enabled: bool


class OfflineSyncItem(BaseModel):
    client_id: str = Field(..., min_length=1, max_length=64)
    item_type: str = Field(..., description="READING, ALERT_RESOLVE, or FIELD_NOTE")
    created_at_local: Optional[str] = Field(None, max_length=64)
    payload: Dict[str, Any]


class OfflineSyncBatchRequest(BaseModel):
    items: List[OfflineSyncItem] = Field(..., max_length=100)
    device_label: Optional[str] = Field("Rural Field Tablet", max_length=64)
