import React from 'react';
import {
  Droplets,
  Play,
  Pause,
  RefreshCw,
  Info,
  LayoutDashboard,
  Camera,
  Activity,
  Sliders,
  AlertTriangle,
  BarChart3,
  Globe,
  WifiOff,
  Gauge,
} from 'lucide-react';

export default function Header({
  status,
  isStreaming,
  onToggleStream,
  onReset,
  onOpenRoadmap,
  activeTab,
  onSelectTab,
  lang,
  onToggleLang,
  lowBandwidth,
  onToggleLowBandwidth,
  offlineQueueCount = 0,
  isOfflineMode = false,
  onSyncQueue,
  t,
}) {
  const isConnected = !!status && !isOfflineMode;
  const sensorConn = status?.sensor_connection_status || 'DEMO_SIMULATED';

  const tabs = [
    { id: 'dashboard', label: t.nav.dashboard, icon: LayoutDashboard },
    { id: 'defects', label: t.nav.defects, icon: Camera, badge: status?.detected_defects_count || null },
    { id: 'monitoring', label: t.nav.monitoring, icon: Activity },
    { id: 'control', label: t.nav.control, icon: Sliders, badge: status?.pending_approvals_count || null },
    { id: 'alerts', label: t.nav.alerts, icon: AlertTriangle, badge: status?.active_alerts_count || null },
    { id: 'analytics', label: t.nav.analytics, icon: BarChart3 },
    { id: 'bharat', label: t.nav.bharat, icon: Globe },
  ];

  const getStatusBadge = () => {
    if (!isConnected) {
      return (
        <span className="px-2.5 py-0.5 rounded-full bg-amber-500/20 border border-amber-400/40 text-amber-200 font-bold text-[11px]">
          {isOfflineMode ? 'OFFLINE BUFFER' : 'BACKEND OFFLINE'}
        </span>
      );
    }
    if (status.threat_contained || status.leak_isolated) {
      return (
        <span className="px-2.5 py-0.5 rounded-full bg-cyan-500/20 border border-cyan-400/40 text-cyan-200 font-bold text-[11px]">
          {t.statusLabels.CONTAINED}
        </span>
      );
    }
    if (status.status === 'CRITICAL') {
      return (
        <span className="px-2.5 py-0.5 rounded-full bg-red-500/25 border border-red-400/50 text-red-200 font-bold text-[11px]">
          {t.statusLabels.CRITICAL}
        </span>
      );
    }
    if (status.status === 'WARNING') {
      return (
        <span className="px-2.5 py-0.5 rounded-full bg-amber-500/20 border border-amber-400/40 text-amber-200 font-bold text-[11px]">
          {t.statusLabels.WARNING}
        </span>
      );
    }
    return (
      <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-400/40 text-emerald-200 font-bold text-[11px]">
        {t.statusLabels.NORMAL}
      </span>
    );
  };

  return (
    <header className="bg-[#063B5C] text-white shadow-md border-b border-[#04273e] sticky top-0 z-40">
      {/* Top Transparency & Rural Connectivity Strip */}
      <div className="bg-[#04273e] px-4 py-1.5 text-[11px] font-mono text-cyan-100/90 border-b border-cyan-500/10">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 flex-wrap">
            <span
              className={`px-2 py-0.5 rounded font-bold text-[10px] uppercase tracking-wider border ${
                sensorConn === 'ESP32_CONNECTED'
                  ? 'bg-emerald-500/20 text-emerald-300 border-emerald-400/40'
                  : sensorConn === 'DISCONNECTED'
                    ? 'bg-red-500/20 text-red-300 border-red-400/40'
                    : 'bg-[#00A8C6]/20 text-cyan-300 border-[#00A8C6]/40'
              }`}
            >
              {sensorConn === 'ESP32_CONNECTED'
                ? t.hardwareBadge
                : sensorConn === 'DISCONNECTED'
                  ? t.disconnectedBadge
                  : t.demoBadge}
            </span>
            <span className="text-slate-300 hidden md:inline">
              FastAPI + SQLite + Local CV + Human-Verified Controls
            </span>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {/* Offline Queue Sync Button */}
            {offlineQueueCount > 0 && (
              <button
                onClick={onSyncQueue}
                disabled={isOfflineMode}
                className="px-2 py-0.5 rounded bg-amber-500 text-slate-950 font-bold text-[10px] hover:bg-amber-400 transition"
              >
                {t.pendingSync}: {offlineQueueCount} • {t.syncNow}
              </button>
            )}

            {/* Low-Bandwidth Toggle */}
            <button
              onClick={onToggleLowBandwidth}
              className={`px-2 py-0.5 rounded text-[10px] font-bold border transition flex items-center gap-1 ${
                lowBandwidth
                  ? 'bg-emerald-500/20 text-emerald-200 border-emerald-400/40'
                  : 'bg-white/5 text-slate-300 border-white/15 hover:bg-white/10'
              }`}
              title="Toggle low-bandwidth polling (10s) and compact visuals"
            >
              <Gauge className="w-3 h-3" />
              <span>{t.lowBandwidth}: {lowBandwidth ? 'ON' : 'OFF'}</span>
            </button>

            {/* Hindi / English Switcher */}
            <button
              onClick={onToggleLang}
              className="px-2.5 py-0.5 rounded bg-white/10 hover:bg-white/20 border border-white/20 text-white font-bold text-[10px] transition"
            >
              {lang === 'en' ? 'EN | हिं' : 'हिन्दी | EN'}
            </button>

            <span className={`flex items-center gap-1 font-bold ${isConnected ? 'text-emerald-300' : 'text-amber-300'}`}>
              {isConnected ? '● API ONLINE' : (
                <>
                  <WifiOff className="w-3 h-3" /> OFFLINE
                </>
              )}
            </span>
          </div>
        </div>
      </div>

      {/* Main Brand & Action Bar */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-3 flex flex-col md:flex-row items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-[#00A8C6] to-[#43A047] flex items-center justify-center shadow-sm">
            <Droplets className="w-5 h-5 text-white" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-lg font-extrabold tracking-tight text-white">
                AquaAgent <span className="text-cyan-300 font-mono text-xs">2.0</span>
              </h1>
              {getStatusBadge()}
            </div>
            <p className="text-[11px] text-slate-300">{t.brandSubtitle}</p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap justify-center">
          <button
            onClick={onToggleStream}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition border ${
              isStreaming
                ? 'bg-white/10 border-white/15 text-slate-100 hover:bg-white/15'
                : 'bg-[#00A8C6] border-[#00A8C6] text-white hover:bg-[#008ea8]'
            }`}
          >
            {isStreaming ? <Pause className="w-3.5 h-3.5 text-amber-300" /> : <Play className="w-3.5 h-3.5" />}
            <span>{isStreaming ? t.pauseStream : t.startStream}</span>
          </button>

          <button
            onClick={onReset}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/10 border border-white/15 text-slate-100 hover:bg-white/15 text-xs font-semibold transition"
          >
            <RefreshCw className="w-3.5 h-3.5 text-cyan-300" />
            <span>{t.resetBaseline}</span>
          </button>

          <button
            onClick={onOpenRoadmap}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/10 border border-white/15 text-slate-100 hover:bg-white/15 text-xs font-semibold transition"
          >
            <Info className="w-3.5 h-3.5 text-cyan-200" />
            <span>{t.architecture}</span>
          </button>
        </div>
      </div>

      {/* Navigation Tabs */}
      <nav className="bg-[#052f4a] border-t border-white/10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex items-center gap-1 overflow-x-auto">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => onSelectTab(tab.id)}
                className={`flex items-center gap-2 px-3.5 py-2.5 text-xs font-semibold border-b-2 whitespace-nowrap transition ${
                  isActive
                    ? 'border-[#00A8C6] text-white bg-white/10'
                    : 'border-transparent text-slate-300 hover:text-white hover:bg-white/5'
                }`}
              >
                <Icon className={`w-3.5 h-3.5 ${isActive ? 'text-cyan-300' : 'text-slate-400'}`} />
                <span>{tab.label}</span>
                {tab.badge ? (
                  <span className="px-1.5 py-0.2 rounded-full bg-red-500 text-white text-[10px] font-mono font-bold">
                    {tab.badge}
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>
      </nav>
    </header>
  );
}
