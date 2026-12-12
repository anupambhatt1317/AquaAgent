import React from 'react';
import { Gauge, Activity, TrendingUp, Cpu, ShieldCheck, AlertTriangle } from 'lucide-react';

export default function PressureFlowDiagnostics({ status, sensorsStatus, t }) {
  const flow = Number(status?.current_flow_rate ?? 48.0);
  const pressure = Number(status?.current_pressure ?? 3.8);
  const roc = status?.rate_of_change || {};
  const dFlow = Number(roc.flow_delta_lpm ?? 0);
  const dPres = Number(roc.pressure_delta_bar ?? 0);
  const zFlow = Number(roc.z_score_flow ?? 0);
  const zPres = Number(roc.z_score_pressure ?? 0);

  const isAbnormalPressure = pressure > 4.8 || pressure < 2.9 || Math.abs(dPres) >= 0.5;
  const isUnusualFlow = flow > 60 || flow < 22 || Math.abs(zFlow) >= 2.5 || Math.abs(dFlow) >= 12;
  const isDemo = (status?.telemetry_source || 'DEMO_SIMULATION') === 'DEMO_SIMULATION';

  return (
    <div className="bg-white rounded-2xl border border-[#DCE8ED] shadow-sm p-5 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-[#063B5C] text-cyan-300 flex items-center justify-center">
            <Activity className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-[#063B5C]">
              {t?.monitoring?.title || 'Smart Pressure & Flow Monitoring'}
            </h2>
            <p className="text-xs text-slate-500">
              {t?.monitoring?.subtitle || 'Real-time hydraulic pressure, flow rate, delta gradients, and ESP32 sensor readiness'}
            </p>
          </div>
        </div>

        <span
          className={`px-3 py-1 rounded-full text-[11px] font-mono font-bold border flex items-center gap-1.5 ${
            isDemo
              ? 'bg-cyan-50 text-[#063B5C] border-cyan-200'
              : 'bg-emerald-50 text-emerald-800 border-emerald-200'
          }`}
        >
          <Cpu className="w-3.5 h-3.5" />
          <span>{isDemo ? 'DEMO MODE: SYNTHETIC STREAM' : 'ESP32 HARDWARE LIVE'}</span>
        </span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Water Pressure & Delta P */}
        <div className={`p-4 rounded-xl border ${isAbnormalPressure ? 'bg-red-50/70 border-red-300' : 'bg-[#F4F8FA] border-[#DCE8ED]'}`}>
          <div className="flex items-center justify-between text-xs text-slate-500 mb-1">
            <span className="font-bold uppercase text-[10px]">Water Pressure</span>
            <Gauge className={`w-4 h-4 ${isAbnormalPressure ? 'text-red-600' : 'text-[#00A8C6]'}`} />
          </div>
          <div className="text-2xl font-bold font-mono text-[#063B5C]">
            {pressure.toFixed(2)} <span className="text-xs font-normal text-slate-500">bar</span>
          </div>
          <div className="mt-1.5 text-[11px] font-mono flex items-center justify-between">
            <span className="text-slate-500">ΔP: {dPres >= 0 ? `+${dPres}` : dPres} bar</span>
            <span className={isAbnormalPressure ? 'text-red-700 font-bold' : 'text-emerald-700 font-semibold'}>
              {isAbnormalPressure ? 'Abnormal Shift' : 'Stable (3.0–4.5)'}
            </span>
          </div>
        </div>

        {/* Water Flow Rate & Delta F */}
        <div className={`p-4 rounded-xl border ${isUnusualFlow ? 'bg-amber-50/70 border-amber-300' : 'bg-[#F4F8FA] border-[#DCE8ED]'}`}>
          <div className="flex items-center justify-between text-xs text-slate-500 mb-1">
            <span className="font-bold uppercase text-[10px]">Water Flow Rate</span>
            <TrendingUp className={`w-4 h-4 ${isUnusualFlow ? 'text-amber-600' : 'text-[#00A8C6]'}`} />
          </div>
          <div className="text-2xl font-bold font-mono text-[#063B5C]">
            {flow.toFixed(1)} <span className="text-xs font-normal text-slate-500">L/min</span>
          </div>
          <div className="mt-1.5 text-[11px] font-mono flex items-center justify-between">
            <span className="text-slate-500">ΔF: {dFlow >= 0 ? `+${dFlow}` : dFlow} L/m</span>
            <span className={isUnusualFlow ? 'text-amber-800 font-bold' : 'text-emerald-700 font-semibold'}>
              {isUnusualFlow ? 'Unusual Pattern' : 'Normal (40–60)'}
            </span>
          </div>
        </div>

        {/* Statistical Pattern Check */}
        <div className="p-4 rounded-xl border bg-[#F4F8FA] border-[#DCE8ED]">
          <div className="flex items-center justify-between text-xs text-slate-500 mb-1">
            <span className="font-bold uppercase text-[10px]">Rolling Z-Score Audit</span>
            {Math.abs(zFlow) >= 2.5 || Math.abs(zPres) >= 2.5 ? (
              <AlertTriangle className="w-4 h-4 text-amber-600" />
            ) : (
              <ShieldCheck className="w-4 h-4 text-emerald-600" />
            )}
          </div>
          <div className="text-sm font-bold font-mono text-[#063B5C] mt-1">
            Flow Z: {zFlow.toFixed(2)} | Press Z: {zPres.toFixed(2)}
          </div>
          <p className="text-[11px] text-slate-500 mt-2">
            20-sample rolling window (Flags spike when |Z| ≥ 2.8)
          </p>
        </div>

        {/* ESP32 & Sensor Hardware Readiness */}
        <div className="p-4 rounded-xl border bg-[#F4F8FA] border-[#DCE8ED]">
          <div className="flex items-center justify-between text-xs text-slate-500 mb-1">
            <span className="font-bold uppercase text-[10px]">ESP32 / Sensor Bus</span>
            <Cpu className="w-4 h-4 text-[#00A8C6]" />
          </div>
          <div className="text-sm font-bold text-[#063B5C] mt-1">
            {sensorsStatus?.hardware_connected ? 'ESP32 Node Online' : 'Ready (POST /api/telemetry)'}
          </div>
          <p className="text-[11px] text-slate-500 mt-2">
            Supports YF-S201 Flow + 0–1.2 MPa Pressure Transducer
          </p>
        </div>
      </div>
    </div>
  );
}
