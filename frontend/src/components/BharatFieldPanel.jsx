import React, { useState } from 'react';
import {
  Wifi,
  WifiOff,
  RefreshCw,
  CheckCircle2,
  Clock,
  Cpu,
  Globe,
  Send,
  Database,
  Radio,
} from 'lucide-react';

export default function BharatFieldPanel({
  lang,
  onToggleLang,
  lowBandwidth,
  onToggleLowBandwidth,
  isOfflineMode,
  onToggleOfflineMode,
  offlineQueue = [],
  onBufferOfflineReading,
  onSyncQueue,
  isSyncing,
  sensorsStatus,
  t,
}) {
  const [ruralFlow, setRuralFlow] = useState('52.0');
  const [ruralPressure, setRuralPressure] = useState('3.6');
  const [ruralZone, setRuralZone] = useState('Gram Panchayat Ward 2');
  const [fieldNote, setFieldNote] = useState('');

  const handleSaveOfflineReading = (e) => {
    e.preventDefault();
    onBufferOfflineReading('READING', {
      flow_rate: parseFloat(ruralFlow) || 48.0,
      pressure: parseFloat(ruralPressure) || 3.8,
      water_level: 74.0,
      zone: ruralZone,
    });
  };

  const handleSaveOfflineNote = (e) => {
    e.preventDefault();
    if (!fieldNote.trim()) return;
    onBufferOfflineReading('FIELD_NOTE', { note: fieldNote.trim() });
    setFieldNote('');
  };

  const nodes = sensorsStatus?.nodes || [];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="bg-white rounded-2xl border border-[#DCE8ED] shadow-sm p-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-slate-100">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#063B5C] text-cyan-300 flex items-center justify-center shrink-0">
              <Globe className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-[#063B5C]">{t.bharat.title}</h2>
              <p className="text-xs text-slate-500 mt-0.5">{t.bharat.subtitle}</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={onToggleLang}
              className="px-3.5 py-2 rounded-xl bg-[#063B5C] text-white text-xs font-bold hover:bg-[#00A8C6] transition"
            >
              {lang === 'en' ? 'Switch to हिन्दी (Hindi)' : 'Switch to English'}
            </button>
            <button
              onClick={onToggleLowBandwidth}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold border transition ${
                lowBandwidth
                  ? 'bg-emerald-600 text-white border-emerald-700'
                  : 'bg-slate-100 text-slate-700 border-slate-200 hover:bg-slate-200'
              }`}
            >
              {lowBandwidth ? 'Low-Bandwidth: ON (~2 KB/min)' : 'Enable Low-Bandwidth Mode'}
            </button>
          </div>
        </div>

        {/* Rural Low-Connectivity Simulation & Offline Buffer */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mt-5">
          {/* Left: Buffer Field Readings / Notes */}
          <div className="p-4 rounded-2xl bg-[#F4F8FA] border border-[#DCE8ED] space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-[#063B5C] flex items-center gap-2">
                <Database className="w-4 h-4 text-[#00A8C6]" />
                <span>{t.bharat.offlineTitle}</span>
              </h3>
              <button
                onClick={onToggleOfflineMode}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold flex items-center gap-1.5 border ${
                  isOfflineMode
                    ? 'bg-amber-100 text-amber-900 border-amber-300'
                    : 'bg-white text-slate-700 border-slate-200'
                }`}
              >
                {isOfflineMode ? <WifiOff className="w-3.5 h-3.5" /> : <Wifi className="w-3.5 h-3.5 text-emerald-600" />}
                <span>{isOfflineMode ? 'Offline Mode Active' : 'Simulate Offline'}</span>
              </button>
            </div>

            <form onSubmit={handleSaveOfflineReading} className="space-y-2.5 text-xs">
              <span className="font-bold text-slate-700 block">Log Field Meter Reading (Buffers locally if offline)</span>
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="text-[10px] text-slate-500 block">Flow (L/min)</label>
                  <input
                    type="number"
                    step="0.5"
                    min="0"
                    max="500"
                    value={ruralFlow}
                    onChange={(e) => setRuralFlow(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white font-mono"
                  />
                </div>
                <div>
                  <label className="text-[10px] text-slate-500 block">Pressure (bar)</label>
                  <input
                    type="number"
                    step="0.1"
                    min="0"
                    max="20"
                    value={ruralPressure}
                    onChange={(e) => setRuralPressure(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white font-mono"
                  />
                </div>
                <div>
                  <label className="text-[10px] text-slate-500 block">Village / Ward</label>
                  <input
                    type="text"
                    value={ruralZone}
                    onChange={(e) => setRuralZone(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white"
                  />
                </div>
              </div>
              <button
                type="submit"
                className="px-3.5 py-1.5 rounded-lg bg-[#063B5C] hover:bg-[#00A8C6] text-white font-bold text-xs flex items-center gap-1.5"
              >
                <Send className="w-3.5 h-3.5" />
                <span>{isOfflineMode ? 'Save to Local Offline Buffer' : 'Buffer & Prepare Sync'}</span>
              </button>
            </form>

            <form onSubmit={handleSaveOfflineNote} className="pt-3 border-t border-slate-200 space-y-2 text-xs">
              <span className="font-bold text-slate-700 block">Field Technician Inspection Note</span>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={fieldNote}
                  onChange={(e) => setFieldNote(e.target.value)}
                  placeholder="e.g., Valve V3 gasket tightened in Ward 2"
                  className="flex-1 px-3 py-1.5 rounded-lg border border-slate-200 bg-white"
                />
                <button
                  type="submit"
                  className="px-3 py-1.5 rounded-lg bg-slate-700 hover:bg-slate-800 text-white font-bold"
                >
                  Buffer Note
                </button>
              </div>
            </form>
          </div>

          {/* Right: Sync Queue Inspector */}
          <div className="p-4 rounded-2xl bg-white border border-[#DCE8ED] flex flex-col justify-between space-y-3">
            <div>
              <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                <span className="text-sm font-bold text-[#063B5C]">
                  Local Buffer Queue ({offlineQueue.length} pending)
                </span>
                <button
                  onClick={onSyncQueue}
                  disabled={offlineQueue.length === 0 || isOfflineMode || isSyncing}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition ${
                    offlineQueue.length === 0 || isOfflineMode
                      ? 'bg-slate-100 text-slate-400 cursor-not-allowed'
                      : 'bg-emerald-600 hover:bg-emerald-700 text-white'
                  }`}
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
                  <span>{isSyncing ? 'Syncing...' : 'Sync Now to SQLite'}</span>
                </button>
              </div>

              {offlineQueue.length === 0 ? (
                <p className="text-xs text-slate-400 py-8 text-center">
                  Local buffer is empty. Toggle "Simulate Offline" to test rural disconnected data collection.
                </p>
              ) : (
                <div className="mt-3 space-y-2 max-h-48 overflow-y-auto">
                  {offlineQueue.map((item) => (
                    <div
                      key={item.client_id}
                      className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-xs flex items-center justify-between"
                    >
                      <div>
                        <span className="font-mono font-bold text-amber-900">{item.item_type}</span>
                        <p className="text-[11px] text-slate-600 font-mono">
                          {JSON.stringify(item.payload)}
                        </p>
                      </div>
                      <span className="text-[10px] font-mono text-slate-500">{item.created_at_local}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 text-[11px] text-slate-600">
              Sync endpoint: <code className="font-mono font-bold">POST /api/sync/batch</code> with idempotent <code className="font-mono">client_id</code> deduplication.
            </div>
          </div>
        </div>
      </div>

      {/* Hardware Readiness & Honest Capability Matrix */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white rounded-2xl border border-emerald-200 p-5 space-y-3">
          <h3 className="text-sm font-bold text-emerald-900 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
            <span>{t.bharat.implementedTitle}</span>
          </h3>
          <ul className="space-y-2 text-xs text-slate-700">
            <li className="p-2.5 rounded-lg bg-emerald-50/50 border border-emerald-100">
              <strong>Live Dashboard &amp; Digital Twin:</strong> FastAPI + SQLite telemetry, real-time Recharts history, zone isolation controls.
            </li>
            <li className="p-2.5 rounded-lg bg-emerald-50/50 border border-emerald-100">
              <strong>Pipeline Defect Detection (Local CV):</strong> Pillow/NumPy edge, rust-hue, and moisture analysis with SVG bounding boxes &amp; EXIF stripping.
            </li>
            <li className="p-2.5 rounded-lg bg-emerald-50/50 border border-emerald-100">
              <strong>Deterministic + Rolling Anomaly Engine:</strong> Transparent threshold &amp; Z-score rule tracing (no random alerts).
            </li>
            <li className="p-2.5 rounded-lg bg-emerald-50/50 border border-emerald-100">
              <strong>Human Approval Gate &amp; Rural Sync:</strong> Operator sign-off before valve shutdowns, Hindi/English UI, low-bandwidth mode, offline buffer sync, CSV export.
            </li>
          </ul>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
          <h3 className="text-sm font-bold text-[#063B5C] flex items-center gap-2">
            <Clock className="w-4 h-4 text-slate-500" />
            <span>{t.bharat.futureTitle}</span>
          </h3>
          <ul className="space-y-2 text-xs text-slate-700">
            <li className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
              <strong>Physical ESP32 + YF-S201 / Pressure Transducers:</strong> Firmware provided in <code className="font-mono">iot/esp32_sensor.ino</code>; currently running in Demo Mode unless hardware posts to <code className="font-mono">/api/telemetry</code>.
            </li>
            <li className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
              <strong>Motorized Solenoid / Latching Valves:</strong> Software approval queue is ready; requires physical relay drivers for field actuation.
            </li>
            <li className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
              <strong>Custom-Trained Vision Model / Gemini Vision:</strong> Current CV uses deterministic spatial heuristics; optional Gemini Vision runs only when <code className="font-mono">GEMINI_API_KEY</code> is set.
            </li>
          </ul>

          {/* Live IoT Node Registry */}
          <div className="pt-2 border-t border-slate-100">
            <span className="text-xs font-bold text-[#063B5C] flex items-center gap-1.5 mb-2">
              <Radio className="w-3.5 h-3.5 text-[#00A8C6]" />
              Registered Telemetry Nodes
            </span>
            <div className="space-y-1.5">
              {nodes.map((n) => (
                <div key={n.node_id} className="p-2 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-between text-[11px] font-mono">
                  <span>
                    <strong>{n.node_id}</strong> ({n.zone})
                  </span>
                  <span className="px-2 py-0.5 rounded bg-white border border-slate-200">
                    {n.status} • {n.last_seen_str}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
