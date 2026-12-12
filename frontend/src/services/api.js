export const API_BASE_URL = import.meta.env.VITE_API_URL || 'http://127.0.0.1:8000';

async function requestJson(path, options = {}, timeoutMs = 8000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${API_BASE_URL}${path}`, {
      ...options,
      signal: controller.signal,
    });
    if (!res.ok) {
      let msg = `Request failed (${res.status})`;
      try {
        const errBody = await res.json();
        if (errBody?.detail) {
          msg = typeof errBody.detail === 'string' ? errBody.detail : JSON.stringify(errBody.detail);
        }
      } catch {
        // Ignore parse failure
      }
      throw new Error(msg);
    }
    return await res.json();
  } catch (err) {
    if (err.name === 'AbortError') {
      throw new Error('Request timed out. Backend may be unreachable.');
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

export const api = {
  // 0. Health & Sensors
  async checkHealth() {
    try {
      return await requestJson('/api/health', {}, 4000);
    } catch {
      return { status: 'offline', database: 'disconnected' };
    }
  },

  async getSensorsStatus() {
    return requestJson('/api/sensors/status');
  },

  // 1. Water telemetry
  async getWaterData(limit = 30) {
    return requestJson(`/api/water-data?limit=${limit}`);
  },

  async postWaterData(reading) {
    return requestJson('/api/water-data', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(reading),
    });
  },

  async postIoTTelemetry(payload) {
    return requestJson('/api/telemetry', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  },

  // 2. Digital Twin Network, Valves & Operator Approvals
  async getNetwork() {
    return requestJson('/api/network');
  },

  async getValves() {
    return requestJson('/api/valves');
  },

  async commandValve(valveId, action, metadata = null) {
    return requestJson(`/api/valves/${valveId}/${action}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action,
        operator_approved: true,
        operator_name: metadata?.operator_name || 'Field Operator',
        operator_role: metadata?.operator_role || 'AUTHORIZED_OPERATOR',
        reason: metadata?.reason || `Manual operator command: ${valveId} -> ${action}`,
      }),
    });
  },

  async getApprovals(limit = 50, status = null) {
    const query = status ? `?limit=${limit}&status=${encodeURIComponent(status)}` : `?limit=${limit}`;
    return requestJson(`/api/approvals${query}`);
  },

  async requestApproval(payload) {
    return requestJson('/api/approvals/request', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  },

  async approveAction(actionId, operatorName = 'Field Operator', notes = '', operatorRole = 'AUTHORIZED_OPERATOR') {
    return requestJson(`/api/approvals/${actionId}/approve`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ operator_name: operatorName, operator_role: operatorRole, notes }),
    });
  },

  async rejectAction(actionId, operatorName = 'Field Operator', notes = '') {
    return requestJson(`/api/approvals/${actionId}/reject`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ operator_name: operatorName, notes }),
    });
  },

  // 3. Pipeline Defect Detection (Computer Vision)
  async analyzeDefectImage(file) {
    const formData = new FormData();
    formData.append('file', file);
    return requestJson('/api/defects/analyze', { method: 'POST', body: formData }, 20000);
  },

  async analyzeSampleDefect(sampleKind) {
    const imgRes = await fetch(`${API_BASE_URL}/api/defects/samples/${sampleKind}`);
    if (!imgRes.ok) throw new Error('Failed to load sample pipeline image');
    const blob = await imgRes.blob();
    const file = new File([blob], `sample_${sampleKind}.png`, { type: 'image/png' });
    return this.analyzeDefectImage(file);
  },

  async getDefects(limit = 30) {
    return requestJson(`/api/defects?limit=${limit}`);
  },

  async verifyDefect(defectId, verificationStatus, operatorNotes = '') {
    return requestJson(`/api/defects/${defectId}/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        verification_status: verificationStatus,
        operator_notes: operatorNotes,
      }),
    });
  },

  // 4. Alerts
  async getAlerts(limit = 50, status = null) {
    const url = status
      ? `/api/alerts?limit=${limit}&status=${encodeURIComponent(status)}`
      : `/api/alerts?limit=${limit}`;
    return requestJson(url);
  },

  async resolveAlert(alertId) {
    return requestJson(`/api/alerts/${alertId}/resolve`, { method: 'POST' });
  },

  // 5. Direct Anomaly Analysis
  async analyzeReading(data) {
    return requestJson('/api/analyze', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });
  },

  // 6. System Status, Statistics & Analytics
  async getSystemStatus() {
    return requestJson('/api/system-status');
  },

  async getStatistics() {
    return requestJson('/api/statistics');
  },

  async getAnalyticsSummary() {
    return requestJson('/api/analytics/summary');
  },

  getExportCsvUrl(scope = 'all') {
    return `${API_BASE_URL}/api/reports/export?scope=${encodeURIComponent(scope)}`;
  },

  // 7. Events & Offline Batch Sync
  async getEvents() {
    return requestJson('/api/events');
  },

  async syncOfflineBatch(items, deviceLabel = 'Rural Field Device') {
    return requestJson('/api/sync/batch', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ items, device_label: deviceLabel }),
    });
  },

  // 8. Simulation Scenarios & Demo Controls
  async setNormalScenario() {
    return requestJson('/api/simulation/normal', { method: 'POST' });
  },

  async simulateLeak() {
    return requestJson('/api/simulation/leak', { method: 'POST' });
  },

  async simulateLeakStep(step) {
    return requestJson(`/api/simulation/leak-step/${step}`, { method: 'POST' });
  },

  async simulateAbnormalPressure() {
    return requestJson('/api/simulation/abnormal-pressure', { method: 'POST' });
  },

  async simulateDepletion() {
    return requestJson('/api/simulation/depletion', { method: 'POST' });
  },

  async submitManualReading(reading) {
    return requestJson('/api/simulation/manual', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(reading),
    });
  },

  async resetSimulation() {
    return requestJson('/api/simulation/reset', { method: 'POST' });
  },

  async setSimulationSpeed(multiplier) {
    return requestJson(`/api/simulation/speed/${multiplier}`, { method: 'POST' });
  },

  async toggleStream(enabled) {
    return requestJson('/api/simulation/toggle-stream', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ enabled }),
    });
  },
};
