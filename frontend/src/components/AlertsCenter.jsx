import React, { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  ShieldCheck,
  Filter,
  Check,
  WifiOff,
  Camera,
  Droplets,
  Gauge,
} from 'lucide-react';

export default function AlertsCenter({ alerts = [], onResolveAlert, isOfflineMode = false, t }) {
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [severityFilter, setSeverityFilter] = useState('ALL');

  const meaningfulAlerts = alerts.filter((a) => a.severity !== 'NORMAL');
  const filtered = meaningfulAlerts.filter((a) => {
    const matchStatus = statusFilter === 'ALL' || a.status === statusFilter;
    const matchSeverity = severityFilter === 'ALL' || a.severity === severityFilter;
    return matchStatus && matchSeverity;
  });

  const activeCount = meaningfulAlerts.filter((a) => a.status === 'ACTIVE').length;
  const resolvedCount = meaningfulAlerts.filter((a) => a.status === 'RESOLVED').length;

  const getCategoryIcon = (alertType = '') => {
    if (alertType.includes('SENSOR_DISCONNECTED')) return <WifiOff className="w-4 h-4 text-amber-600" />;
    if (alertType.startsWith('CV_')) return <Camera className="w-4 h-4 text-red-600" />;
    if (alertType.includes('PRESSURE')) return <Gauge className="w-4 h-4 text-red-600" />;
    return <Droplets className="w-4 h-4 text-red-600" />;
  };

  const getSeverityPill = (sev) => {
    switch (sev) {
      case 'HIGH':
      case 'CRITICAL':
        return 'bg-red-100 text-red-800 border-red-200';
      case 'MEDIUM':
        return 'bg-amber-100 text-amber-800 border-amber-200';
      default:
        return 'bg-sky-100 text-sky-800 border-sky-200';
    }
  };

  const formatAlertDateTime = (alert) => {
    if (alert.timestamp && alert.timestamp.length > 10) return alert.timestamp;
    if (alert.created_at) return alert.created_at;
    return alert.timestamp || '—';
  };

  return (
    <div className="space-y-5">
      <div className="bg-white rounded-2xl border border-[#DCE8ED] shadow-sm p-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-slate-100">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-red-50 text-red-600 border border-red-200 flex items-center justify-center shrink-0">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-[#063B5C]">
                {t?.alerts?.title || 'Alert & Notification Centre'}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {t?.alerts?.subtitle || 'Leakage, abnormal pressure, unusual flow, sensor disconnection, and visual defect alerts'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="px-3 py-1 rounded-full bg-red-50 text-red-700 border border-red-200 font-bold">
              {activeCount} Active
            </span>
            <span className="px-3 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 font-bold">
              {resolvedCount} Resolved
            </span>
          </div>
        </div>

        {/* Filter Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 py-3 border-b border-slate-100 text-xs">
          <div className="flex items-center gap-2">
            <Filter className="w-3.5 h-3.5 text-slate-400" />
            <span className="font-semibold text-slate-600">Status:</span>
            {['ALL', 'ACTIVE', 'RESOLVED'].map((st) => (
              <button
                key={st}
                onClick={() => setStatusFilter(st)}
                className={`px-2.5 py-1 rounded-lg font-semibold transition ${
                  statusFilter === st
                    ? 'bg-[#063B5C] text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {st}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            <span className="font-semibold text-slate-600">Severity:</span>
            {['ALL', 'HIGH', 'MEDIUM', 'LOW'].map((sv) => (
              <button
                key={sv}
                onClick={() => setSeverityFilter(sv)}
                className={`px-2.5 py-1 rounded-lg font-semibold transition ${
                  severityFilter === sv
                    ? 'bg-[#00A8C6] text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {sv}
              </button>
            ))}
          </div>
        </div>

        {/* Alerts List */}
        <div className="mt-4 space-y-3">
          {filtered.length === 0 ? (
            <div className="p-10 text-center rounded-xl bg-[#F4F8FA] border border-dashed border-slate-200">
              <ShieldCheck className="w-8 h-8 text-emerald-600 mx-auto mb-2" />
              <p className="text-sm font-bold text-[#063B5C]">No matching alerts</p>
              <p className="text-xs text-slate-500 mt-1">
                All monitored pipelines and sensors are operating within expected thresholds for this filter.
              </p>
            </div>
          ) : (
            filtered.map((alert) => {
              const isResolved = alert.status === 'RESOLVED';
              return (
                <div
                  key={alert.id}
                  className={`p-4 rounded-xl border transition ${
                    isResolved
                      ? 'bg-slate-50 border-slate-200 opacity-80'
                      : alert.severity === 'HIGH'
                        ? 'bg-red-50/50 border-red-200'
                        : 'bg-amber-50/40 border-amber-200'
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5 flex-wrap">
                      {getCategoryIcon(alert.alert_type)}
                      <span className="font-mono text-xs font-bold text-[#063B5C]">
                        #{alert.id} • {alert.alert_type}
                      </span>
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${getSeverityPill(alert.severity)}`}>
                        {alert.severity}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          isResolved
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-slate-800 text-white'
                        }`}
                      >
                        {alert.status}
                      </span>
                    </div>

                    <div className="flex items-center gap-1 text-xs font-mono text-slate-500">
                      <Clock className="w-3.5 h-3.5" />
                      <span>{formatAlertDateTime(alert)}</span>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-12 gap-3 mt-3 text-xs items-center">
                    <div className="md:col-span-5">
                      <span className="text-[10px] uppercase font-bold text-slate-400 block">Condition / Possible Reason</span>
                      <p className="text-slate-800 font-medium mt-0.5">{alert.message}</p>
                    </div>
                    <div className="md:col-span-5">
                      <span className="text-[10px] uppercase font-bold text-slate-400 block">Recommended Inspection Action</span>
                      <p className="text-[#063B5C] font-semibold mt-0.5">{alert.recommended_action}</p>
                    </div>
                    <div className="md:col-span-2 flex justify-end">
                      {!isResolved ? (
                        <button
                          onClick={() => onResolveAlert(alert.id)}
                          className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs flex items-center gap-1.5 transition"
                        >
                          <Check className="w-3.5 h-3.5" />
                          <span>{isOfflineMode ? (t?.alerts?.queueBtn || 'Queue Resolve') : (t?.alerts?.resolveBtn || 'Resolve')}</span>
                        </button>
                      ) : (
                        <span className="text-emerald-700 font-bold flex items-center gap-1 text-xs">
                          <CheckCircle2 className="w-4 h-4" />
                          Verified
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
