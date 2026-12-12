import React from 'react';
import {
  Activity,
  Gauge,
  ShieldCheck,
  Camera,
  Droplet,
  AlertOctagon,
  Radio,
  Waves,
} from 'lucide-react';

export default function KpiCards({ status, sensors, network, t }) {
  const current = sensors?.current || {};
  const flow = Number(current.flow_rate ?? status?.current_flow_rate ?? 48.0);
  const pressure = Number(current.pressure ?? status?.current_pressure ?? 3.8);
  const waterLevel = Number(current.water_level ?? status?.current_water_level ?? 75.0);
  const usageToday = Number(status?.water_usage ?? 34200);
  const activeAlerts = status?.active_alerts_count ?? 0;
  const defectsCount = status?.detected_defects_count ?? 0;
  const sysStatus = status?.status || 'NORMAL';
  const isLeak = network?.leak_active && !network?.leak_isolated;
  const isContained = network?.leak_active && network?.leak_isolated;
  const sensorConn = status?.sensor_connection_status || 'DEMO_SIMULATED';

  const healthText = isContained
    ? t.statusLabels.CONTAINED
    : t.statusLabels[sysStatus] || sysStatus;

  return (
    <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-3">
      {/* 1. Total Water Flow */}
      <div
        className={`rounded-xl p-3.5 shadow-sm border flex flex-col justify-between ${
          isLeak ? 'bg-red-50 border-red-300' : 'bg-white border-[#DCE8ED]'
        }`}
      >
        <div className="flex items-center justify-between">
          <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">{t.kpi.totalFlow}</span>
          <Activity className={`w-3.5 h-3.5 ${isLeak ? 'text-red-600' : 'text-[#00A8C6]'}`} />
        </div>
        <div className="mt-1.5">
          <span className={`text-lg font-bold font-mono ${isLeak ? 'text-red-700' : 'text-[#063B5C]'}`}>
            {flow.toFixed(1)}
          </span>
          <span className="text-[10px] text-slate-400 ml-1">L/m</span>
        </div>
        <span className="text-[10px] text-slate-400 mt-0.5">Norm: 40–60 L/m</span>
      </div>

      {/* 2. Water Pressure */}
      <div
        className={`rounded-xl p-3.5 shadow-sm border flex flex-col justify-between ${
          isLeak || pressure > 4.8 ? 'bg-red-50 border-red-300' : 'bg-white border-[#DCE8ED]'
        }`}
      >
        <div className="flex items-center justify-between">
          <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">{t.kpi.pressure}</span>
          <Gauge className={`w-3.5 h-3.5 ${isLeak || pressure > 4.8 ? 'text-red-600' : 'text-[#00A8C6]'}`} />
        </div>
        <div className="mt-1.5">
          <span className={`text-lg font-bold font-mono ${isLeak || pressure > 4.8 ? 'text-red-700' : 'text-[#063B5C]'}`}>
            {pressure.toFixed(2)}
          </span>
          <span className="text-[10px] text-slate-400 ml-1">bar</span>
        </div>
        <span className="text-[10px] text-slate-400 mt-0.5">Norm: 3.0–4.5 bar</span>
      </div>

      {/* 3. Pipeline Health Status */}
      <div
        className={`rounded-xl p-3.5 shadow-sm border flex flex-col justify-between ${
          sysStatus === 'CRITICAL'
            ? 'bg-red-50 border-red-300'
            : sysStatus === 'WARNING'
              ? 'bg-amber-50 border-amber-300'
              : 'bg-white border-[#DCE8ED]'
        }`}
      >
        <div className="flex items-center justify-between">
          <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">{t.kpi.health}</span>
          <ShieldCheck
            className={`w-3.5 h-3.5 ${
              sysStatus === 'CRITICAL'
                ? 'text-red-600'
                : sysStatus === 'WARNING'
                  ? 'text-amber-600'
                  : 'text-emerald-600'
            }`}
          />
        </div>
        <div className="mt-1.5">
          <span
            className={`text-sm font-extrabold font-mono ${
              sysStatus === 'CRITICAL'
                ? 'text-red-700'
                : sysStatus === 'WARNING'
                  ? 'text-amber-700'
                  : 'text-emerald-700'
            }`}
          >
            {healthText}
          </span>
        </div>
        <span className="text-[10px] text-slate-500 mt-0.5 truncate">{status?.decision_stage || 'MONITOR'}</span>
      </div>

      {/* 4. Detected Defects */}
      <div className="bg-white rounded-xl p-3.5 shadow-sm border border-[#DCE8ED] flex flex-col justify-between">
        <div className="flex items-center justify-between">
          <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">{t.kpi.defects}</span>
          <Camera className={`w-3.5 h-3.5 ${defectsCount > 0 ? 'text-amber-600' : 'text-[#00A8C6]'}`} />
        </div>
        <div className="mt-1.5">
          <span className="text-lg font-bold font-mono text-[#063B5C]">{defectsCount}</span>
        </div>
        <span className="text-[10px] text-slate-400 mt-0.5">CV Image Scans</span>
      </div>

      {/* 5. Daily Water Usage */}
      <div className="bg-white rounded-xl p-3.5 shadow-sm border border-[#DCE8ED] flex flex-col justify-between">
        <div className="flex items-center justify-between">
          <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">{t.kpi.usage}</span>
          <Droplet className="w-3.5 h-3.5 text-[#00A8C6]" />
        </div>
        <div className="mt-1.5">
          <span className="text-lg font-bold font-mono text-[#063B5C]">{Math.round(usageToday).toLocaleString()}</span>
          <span className="text-[10px] text-slate-400 ml-1">L</span>
        </div>
        <span className="text-[10px] text-slate-400 mt-0.5">Cumulative flow</span>
      </div>

      {/* 6. Active Alerts */}
      <div
        className={`rounded-xl p-3.5 shadow-sm border flex flex-col justify-between ${
          activeAlerts > 0 ? 'bg-red-600 text-white border-red-700' : 'bg-white border-[#DCE8ED]'
        }`}
      >
        <div className="flex items-center justify-between">
          <span className={`text-[10px] font-bold uppercase tracking-wider ${activeAlerts > 0 ? 'text-red-100' : 'text-slate-500'}`}>
            {t.kpi.alerts}
          </span>
          <AlertOctagon className={`w-3.5 h-3.5 ${activeAlerts > 0 ? 'text-white' : 'text-emerald-600'}`} />
        </div>
        <div className="mt-1.5">
          <span className={`text-lg font-bold font-mono ${activeAlerts > 0 ? 'text-white' : 'text-[#063B5C]'}`}>
            {activeAlerts}
          </span>
        </div>
        <span className={`text-[10px] mt-0.5 ${activeAlerts > 0 ? 'text-red-100' : 'text-slate-400'}`}>
          {activeAlerts > 0 ? 'Requires review' : 'Zero active'}
        </span>
      </div>

      {/* 7. Sensor Connection Status */}
      <div className="bg-white rounded-xl p-3.5 shadow-sm border border-[#DCE8ED] flex flex-col justify-between">
        <div className="flex items-center justify-between">
          <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">{t.kpi.sensors}</span>
          <Radio
            className={`w-3.5 h-3.5 ${
              sensorConn === 'ESP32_CONNECTED'
                ? 'text-emerald-600'
                : sensorConn === 'DISCONNECTED'
                  ? 'text-red-600'
                  : 'text-[#00A8C6]'
            }`}
          />
        </div>
        <div className="mt-1.5">
          <span className="text-xs font-bold text-[#063B5C] block truncate">
            {t.statusLabels[sensorConn] || sensorConn}
          </span>
        </div>
        <span className="text-[10px] text-slate-400 mt-0.5">
          {sensorConn === 'ESP32_CONNECTED' ? 'Live Hardware' : 'Synthetic Stream'}
        </span>
      </div>

      {/* 8. Reservoir Level */}
      <div className="bg-white rounded-xl p-3.5 shadow-sm border border-[#DCE8ED] flex flex-col justify-between">
        <div className="flex items-center justify-between">
          <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">{t.kpi.reservoir}</span>
          <Waves className={`w-3.5 h-3.5 ${waterLevel < 30 ? 'text-amber-600' : 'text-[#00A8C6]'}`} />
        </div>
        <div className="mt-1.5">
          <span className={`text-lg font-bold font-mono ${waterLevel < 30 ? 'text-amber-700' : 'text-[#063B5C]'}`}>
            {waterLevel.toFixed(1)}%
          </span>
        </div>
        <span className="text-[10px] text-slate-400 mt-0.5">Norm: 60–85%</span>
      </div>
    </div>
  );
}
