import React, { useState } from 'react';
import {
  BarChart3,
  Download,
  Printer,
  Droplets,
  AlertTriangle,
  Camera,
  TrendingUp,
  Info,
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  LineChart,
  Line,
} from 'recharts';

export default function AnalyticsReportsPanel({
  analytics,
  statistics,
  api,
  lowBandwidth = false,
  t,
}) {
  const [periodView, setPeriodView] = useState('daily');

  const usageData = analytics?.usage?.[periodView] || [];
  const trends = analytics?.trends || [];
  const alertsSummary = analytics?.alerts_summary || { total: 0, active: 0, by_type: {}, recent: [] };
  const defectsSummary = analytics?.defects_summary || { total_scans: 0, defects_found: 0, by_type: {}, recent: [] };

  const stats = statistics || analytics?.statistics || {};

  const [exportError, setExportError] = useState('');
  const [exportingScope, setExportingScope] = useState('');

  const handlePrint = () => {
    window.print();
  };

  const handleDownloadCsv = async (scope) => {
    setExportError('');
    setExportingScope(scope);
    try {
      const url = api.getExportCsvUrl(scope);
      const res = await fetch(url);
      if (!res.ok) throw new Error(`Export failed (${res.status})`);
      const blob = await res.blob();
      const objUrl = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = objUrl;
      link.download = `aquaagent_report_${scope}.csv`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(objUrl);
    } catch (err) {
      setExportError(err.message || 'Failed to download CSV report.');
    } finally {
      setExportingScope('');
    }
  };

  return (
    <div className="space-y-6">
      {/* Header + Export Actions */}
      <div className="bg-white rounded-2xl border border-[#DCE8ED] shadow-sm p-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-slate-100">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#063B5C] text-cyan-300 flex items-center justify-center shrink-0">
              <BarChart3 className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-[#063B5C]">
                {t?.analytics?.title || 'Water Analytics & Operational Reports'}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {t?.analytics?.subtitle || 'Daily, weekly, and monthly consumption trends, pressure/flow history, defects, and wastage estimates'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => handleDownloadCsv('all')}
              disabled={!!exportingScope}
              className="px-3.5 py-2 rounded-xl bg-[#063B5C] hover:bg-[#00A8C6] text-white text-xs font-bold flex items-center gap-1.5 transition disabled:opacity-60"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{exportingScope === 'all' ? 'Exporting...' : 'Export Full CSV'}</span>
            </button>
            <button
              type="button"
              onClick={() => handleDownloadCsv('alerts')}
              disabled={!!exportingScope}
              className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold flex items-center gap-1.5 transition disabled:opacity-60"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{exportingScope === 'alerts' ? 'Exporting...' : 'Alerts CSV'}</span>
            </button>
            <button
              type="button"
              onClick={handlePrint}
              className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold flex items-center gap-1.5 transition"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Print Report</span>
            </button>
          </div>
        </div>

        {exportError && (
          <div className="mt-3 p-2.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 font-medium">
            {exportError}
          </div>
        )}

        {/* Estimate Disclosure Notice */}
        <div className="mt-4 p-3 rounded-xl bg-sky-50 border border-sky-200 text-xs text-sky-900 flex items-center gap-2">
          <Info className="w-4 h-4 text-sky-600 shrink-0" />
          <span>
            <strong>Transparency Notice:</strong> Live session readings come directly from SQLite (`water_readings`). Multi-day/weekly/monthly rollups and wastage values marked <strong>ESTIMATE</strong> combine SQLite samples with seeded baseline rollups.
          </span>
        </div>

        {/* Summary KPI Grid */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mt-4">
          <div className="p-3.5 rounded-xl bg-[#F4F8FA] border border-[#DCE8ED]">
            <span className="text-[11px] font-bold text-slate-500 uppercase block">Total Monitored (SQLite)</span>
            <strong className="text-xl font-mono text-[#063B5C] mt-1 block">
              {Number(stats.total_water_monitored_liters || 0).toLocaleString()} L
            </strong>
            <span className="text-[11px] text-slate-500">{stats.total_samples || 0} samples logged</span>
          </div>

          <div className="p-3.5 rounded-xl bg-amber-50/70 border border-amber-200">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-amber-800 uppercase">Est. Water Wastage</span>
              <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-amber-200 text-amber-900 font-bold">ESTIMATE</span>
            </div>
            <strong className="text-xl font-mono text-amber-900 mt-1 block">
              {Number(stats.water_wastage_estimated_liters || 0).toLocaleString()} L
            </strong>
            <span className="text-[11px] text-amber-700">Excess flow &gt; 60 L/min integrated</span>
          </div>

          <div className="p-3.5 rounded-xl bg-emerald-50/70 border border-emerald-200">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-emerald-800 uppercase">Est. Water Saved</span>
              <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-emerald-200 text-emerald-900 font-bold">ESTIMATE</span>
            </div>
            <strong className="text-xl font-mono text-emerald-800 mt-1 block">
              {Number(stats.water_saved_estimated_liters || 0).toLocaleString()} L
            </strong>
            <span className="text-[11px] text-emerald-700">Early isolation &amp; detection gain</span>
          </div>

          <div className="p-3.5 rounded-xl bg-[#F4F8FA] border border-[#DCE8ED]">
            <span className="text-[11px] font-bold text-slate-500 uppercase block">CV Defect Scans</span>
            <strong className="text-xl font-mono text-[#063B5C] mt-1 block">
              {defectsSummary.defects_found} / {defectsSummary.total_scans}
            </strong>
            <span className="text-[11px] text-slate-500">Defects flagged / Total scans</span>
          </div>
        </div>
      </div>

      {/* Daily / Weekly / Monthly Usage Chart */}
      <div className="bg-white rounded-2xl border border-[#DCE8ED] shadow-sm p-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100 mb-4">
          <div className="flex items-center gap-2">
            <Droplets className="w-4 h-4 text-[#00A8C6]" />
            <div>
              <h3 className="text-sm font-bold text-[#063B5C]">
                Water Usage &amp; Estimated Wastage ({periodView.toUpperCase()})
              </h3>
              <p className="text-[11px] text-slate-500">
                Comparison of distribution volume (Liters) vs estimated loss (Liters)
              </p>
            </div>
          </div>

          <div className="flex bg-slate-100 p-1 rounded-xl border border-slate-200 text-xs font-bold">
            {[
              { id: 'daily', label: 'Daily (7D)' },
              { id: 'weekly', label: 'Weekly (4W)' },
              { id: 'monthly', label: 'Monthly (6M)' },
            ].map((p) => (
              <button
                key={p.id}
                onClick={() => setPeriodView(p.id)}
                className={`px-3 py-1 rounded-lg transition ${
                  periodView === p.id ? 'bg-[#063B5C] text-white' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>

        <div className="h-72 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={usageData} margin={{ top: 10, right: 20, left: 0, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
              <XAxis dataKey="period_label" stroke="#64748b" fontSize={11} />
              <YAxis yAxisId="left" stroke="#063B5C" fontSize={11} />
              <YAxis yAxisId="right" orientation="right" stroke="#f59e0b" fontSize={11} />
              <Tooltip />
              <Legend />
              <Bar
                yAxisId="left"
                dataKey="usage_liters"
                name="Water Distributed (L - Baseline Est.)"
                fill="#00A8C6"
                radius={[6, 6, 0, 0]}
                isAnimationActive={!lowBandwidth}
              />
              <Bar
                yAxisId="right"
                dataKey="wastage_estimate_liters"
                name="Wastage Estimate (L)"
                fill="#f59e0b"
                radius={[6, 6, 0, 0]}
                isAnimationActive={!lowBandwidth}
              />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Pressure & Flow Trend + History Tables */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white rounded-2xl border border-[#DCE8ED] shadow-sm p-5">
          <div className="flex items-center gap-2 pb-3 border-b border-slate-100 mb-4">
            <TrendingUp className="w-4 h-4 text-[#00A8C6]" />
            <h3 className="text-sm font-bold text-[#063B5C]">Recent Pressure &amp; Flow Correlation</h3>
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={trends} margin={{ top: 5, right: 15, left: -10, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis dataKey="timestamp" stroke="#64748b" fontSize={10} />
                <YAxis yAxisId="flow" stroke="#00A8C6" fontSize={10} />
                <YAxis yAxisId="pres" orientation="right" stroke="#063B5C" fontSize={10} domain={[0, 8]} />
                <Tooltip />
                <Legend />
                <Line
                  yAxisId="flow"
                  type="monotone"
                  dataKey="flow_rate"
                  name="Flow (L/min)"
                  stroke="#00A8C6"
                  strokeWidth={2}
                  dot={false}
                  isAnimationActive={false}
                />
                <Line
                  yAxisId="pres"
                  type="monotone"
                  dataKey="pressure"
                  name="Pressure (bar)"
                  stroke="#063B5C"
                  strokeWidth={2}
                  dot={false}
                  isAnimationActive={false}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Defect & Alert History Summary */}
        <div className="bg-white rounded-2xl border border-[#DCE8ED] shadow-sm p-5 space-y-4">
          <div className="flex items-center gap-2 pb-3 border-b border-slate-100">
            <AlertTriangle className="w-4 h-4 text-amber-600" />
            <h3 className="text-sm font-bold text-[#063B5C]">Alert &amp; Defect Breakdown</h3>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
              <span className="font-bold text-[#063B5C] block mb-2">Alerts by Category</span>
              {Object.keys(alertsSummary.by_type).length === 0 ? (
                <p className="text-slate-400">No anomaly alerts logged yet.</p>
              ) : (
                <ul className="space-y-1.5 font-mono">
                  {Object.entries(alertsSummary.by_type).map(([k, v]) => (
                    <li key={k} className="flex justify-between">
                      <span className="text-slate-700 truncate">{k}</span>
                      <strong className="text-[#063B5C]">{v}</strong>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
              <span className="font-bold text-[#063B5C] flex items-center gap-1.5 mb-2">
                <Camera className="w-3.5 h-3.5 text-[#00A8C6]" />
                <span>Visual Defect Scans</span>
              </span>
              {Object.keys(defectsSummary.by_type).length === 0 ? (
                <p className="text-slate-400">No pipeline images scanned yet.</p>
              ) : (
                <ul className="space-y-1.5 font-mono">
                  {Object.entries(defectsSummary.by_type).map(([k, v]) => (
                    <li key={k} className="flex justify-between">
                      <span className="text-slate-700 truncate">{k}</span>
                      <strong className="text-[#063B5C]">{v}</strong>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
