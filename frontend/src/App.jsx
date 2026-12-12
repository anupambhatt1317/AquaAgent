import React, { useState, useEffect, useCallback, useRef } from 'react';
import Header from './components/Header';
import KpiCards from './components/KpiCards';
import NetworkVisualization from './components/NetworkVisualization';
import AIReasoningEngine from './components/AIReasoningEngine';
import NetworkZonesPanel from './components/NetworkZonesPanel';
import DemoControlCenter from './components/DemoControlCenter';
import SensorCharts from './components/SensorCharts';
import AlertsPanel from './components/AlertsPanel';
import RecentEvents from './components/RecentEvents';
import FieldReadinessSection from './components/FieldReadinessSection';
import ArchitectureModal from './components/ArchitectureModal';
import DefectDetectionPanel from './components/DefectDetectionPanel';
import FlowManagementPanel from './components/FlowManagementPanel';
import AlertsCenter from './components/AlertsCenter';
import AnalyticsReportsPanel from './components/AnalyticsReportsPanel';
import BharatFieldPanel from './components/BharatFieldPanel';
import PressureFlowDiagnostics from './components/PressureFlowDiagnostics';
import { api } from './services/api';
import { translations } from './i18n/translations';
import {
  getOfflineQueue,
  enqueueOfflineItem,
  clearSyncedOfflineItems,
} from './services/offlineSync';
import { AlertTriangle, RefreshCw, CheckCircle2 } from 'lucide-react';

export default function App() {
  const [activeTab, setActiveTab] = useState('dashboard');
  const [lang, setLang] = useState(() => localStorage.getItem('aqua_lang') || 'en');
  const [lowBandwidth, setLowBandwidth] = useState(() => localStorage.getItem('aqua_low_bw') === 'true');
  const [isOfflineMode, setIsOfflineMode] = useState(false);
  const [offlineQueue, setOfflineQueue] = useState(() => getOfflineQueue());
  const [isSyncing, setIsSyncing] = useState(false);

  const [status, setStatus] = useState(null);
  const [sensors, setSensors] = useState(null);
  const [network, setNetwork] = useState(null);
  const [alerts, setAlerts] = useState([]);
  const [events, setEvents] = useState([]);
  const [statistics, setStatistics] = useState(null);
  const [defects, setDefects] = useState([]);
  const [approvals, setApprovals] = useState([]);
  const [analytics, setAnalytics] = useState(null);
  const [sensorsStatus, setSensorsStatus] = useState(null);

  const [activeScenario, setActiveScenario] = useState('NORMAL');
  const [isStreaming, setIsStreaming] = useState(true);
  const [isRoadmapOpen, setIsRoadmapOpen] = useState(false);
  const [isExecuting, setIsExecuting] = useState(false);
  const [apiError, setApiError] = useState('');
  const [toastMsg, setToastMsg] = useState('');

  const t = translations[lang] || translations.en;

  const showToast = (msg) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(''), 3500);
  };

  const toggleLang = () => {
    const next = lang === 'en' ? 'hi' : 'en';
    setLang(next);
    localStorage.setItem('aqua_lang', next);
  };

  const toggleLowBandwidth = () => {
    const next = !lowBandwidth;
    setLowBandwidth(next);
    localStorage.setItem('aqua_low_bw', String(next));
  };

  // Core polling loop
  const refreshData = useCallback(async () => {
    if (isOfflineMode) return;
    try {
      const limit = lowBandwidth ? 15 : 30;
      const [
        sysStatus,
        waterData,
        networkData,
        alertsData,
        eventsData,
        statsData,
        defectsData,
        approvalsData,
        sensorsStat,
      ] = await Promise.all([
        api.getSystemStatus(),
        api.getWaterData(limit),
        api.getNetwork(),
        api.getAlerts(50),
        api.getEvents(),
        api.getStatistics(),
        api.getDefects(20),
        api.getApprovals(40),
        api.getSensorsStatus(),
      ]);

      setStatus(sysStatus);
      setSensors(waterData);
      setNetwork(networkData);
      setAlerts(alertsData.alerts || []);
      setEvents(eventsData.events || []);
      setStatistics(statsData);
      setDefects(defectsData.detections || []);
      setApprovals(approvalsData.actions || []);
      setSensorsStatus(sensorsStat);
      setIsStreaming(sysStatus.is_streaming);
      if (sysStatus.system_mode) setActiveScenario(sysStatus.system_mode);
      setApiError('');
    } catch (err) {
      setApiError(err.message || 'Unable to reach AquaAgent FastAPI backend (http://127.0.0.1:8000).');
    }
  }, [isOfflineMode, lowBandwidth]);

  const refreshAnalytics = useCallback(async () => {
    if (isOfflineMode) return;
    try {
      const data = await api.getAnalyticsSummary();
      setAnalytics(data);
    } catch {
      // Handled via main refresh error banner
    }
  }, [isOfflineMode]);

  useEffect(() => {
    refreshData();
    const intervalMs = lowBandwidth ? 10000 : 2000;
    const interval = setInterval(refreshData, intervalMs);
    return () => clearInterval(interval);
  }, [refreshData, lowBandwidth]);

  useEffect(() => {
    if (activeTab === 'analytics' || !analytics) {
      refreshAnalytics();
    }
  }, [activeTab, analytics, refreshAnalytics]);

  // Offline Queue Sync Handler
  const isSyncingRef = useRef(false);
  const handleSyncQueue = useCallback(async (isAuto = false) => {
    const queue = getOfflineQueue();
    if (queue.length === 0 || isOfflineMode || isSyncingRef.current) return;
    isSyncingRef.current = true;
    setIsSyncing(true);
    try {
      const res = await api.syncOfflineBatch(queue, 'AquaAgent Rural Console');
      const erroredIds = new Set((res.errors || []).map((e) => e.client_id));
      const syncedIds = queue.filter((q) => !erroredIds.has(q.client_id)).map((q) => q.client_id);
      clearSyncedOfflineItems(syncedIds);
      setOfflineQueue(getOfflineQueue());
      showToast(
        isAuto
          ? `Connectivity restored: Auto-synced ${res.synced_count} buffered item(s).`
          : `Synchronized ${res.synced_count} offline item(s) to SQLite.`,
      );
      await refreshData();
    } catch (err) {
      if (!isAuto) setApiError(`Offline sync failed: ${err.message}`);
    } finally {
      isSyncingRef.current = false;
      setIsSyncing(false);
    }
  }, [isOfflineMode, refreshData]);

  // Automatic synchronization when browser internet connectivity returns or offline mode turns off
  useEffect(() => {
    const onOnline = () => {
      if (!isOfflineMode && getOfflineQueue().length > 0) {
        handleSyncQueue(true);
      }
    };
    window.addEventListener('online', onOnline);
    return () => window.removeEventListener('online', onOnline);
  }, [isOfflineMode, handleSyncQueue]);

  useEffect(() => {
    if (!isOfflineMode && !apiError && offlineQueue.length > 0) {
      handleSyncQueue(true);
    }
  }, [isOfflineMode, apiError, offlineQueue.length, handleSyncQueue]);

  const handleBufferOfflineItem = (itemType, payload) => {
    enqueueOfflineItem(itemType, payload);
    setOfflineQueue(getOfflineQueue());
    showToast(`Buffered ${itemType} locally in offline queue.`);
  };

  // Valve & Approval Actions
  const handleCommandValve = async (valveId, action, metadata = null) => {
    setIsExecuting(true);
    try {
      await api.commandValve(valveId, action, metadata);
      await refreshData();
    } catch (err) {
      setApiError(err.message);
    } finally {
      setIsExecuting(false);
    }
  };

  const handleRequestApproval = async (payload) => {
    try {
      const res = await api.requestApproval(payload);
      if (!res.deduplicated) {
        showToast(`Approval requested for ${payload.target_id} -> ${payload.requested_action}`);
      }
      await refreshData();
    } catch (err) {
      setApiError(err.message);
    }
  };

  const handleApproveAction = async (actionId, operatorName, operatorRole = 'AUTHORIZED_OPERATOR') => {
    try {
      await api.approveAction(actionId, operatorName, '', operatorRole);
      showToast('Action approved & executed safely.');
      await refreshData();
    } catch (err) {
      setApiError(err.message);
    }
  };

  const handleRejectAction = async (actionId, operatorName) => {
    try {
      await api.rejectAction(actionId, operatorName);
      showToast('Proposed action declined and logged.');
      await refreshData();
    } catch (err) {
      setApiError(err.message);
    }
  };

  // Scenario & Manual Telemetry Handlers
  const handleGenerateNormal = async () => {
    setIsExecuting(true);
    try {
      await api.setNormalScenario();
      setActiveScenario('NORMAL');
      await refreshData();
    } catch (err) {
      setApiError(err.message);
    } finally {
      setIsExecuting(false);
    }
  };

  const handleSimulateLeak = async () => {
    setIsExecuting(true);
    try {
      await api.simulateLeak();
      setActiveScenario('LEAK');
      await refreshData();
    } catch (err) {
      setApiError(err.message);
    } finally {
      setIsExecuting(false);
    }
  };

  const handleSimulateLeakStep = async (step) => {
    setIsExecuting(true);
    try {
      await api.simulateLeakStep(step);
      setActiveScenario('LEAK');
      await refreshData();
    } catch (err) {
      setApiError(err.message);
    } finally {
      setIsExecuting(false);
    }
  };

  const handleSimulateAbnormalPressure = async () => {
    setIsExecuting(true);
    try {
      await api.simulateAbnormalPressure();
      setActiveScenario('ABNORMAL_PRESSURE');
      await refreshData();
    } catch (err) {
      setApiError(err.message);
    } finally {
      setIsExecuting(false);
    }
  };

  const handleSimulateDepletion = async () => {
    setIsExecuting(true);
    try {
      await api.simulateDepletion();
      setActiveScenario('DEPLETION');
      await refreshData();
    } catch (err) {
      setApiError(err.message);
    } finally {
      setIsExecuting(false);
    }
  };

  const handleManualSubmit = async (data) => {
    if (isOfflineMode || apiError) {
      handleBufferOfflineItem('READING', data);
      return;
    }
    setIsExecuting(true);
    try {
      await api.submitManualReading(data);
      setActiveScenario('MANUAL');
      await refreshData();
    } catch {
      handleBufferOfflineItem('READING', data);
    } finally {
      setIsExecuting(false);
    }
  };

  const handleReset = async () => {
    setIsExecuting(true);
    try {
      await api.resetSimulation();
      setActiveScenario('NORMAL');
      await refreshData();
      await refreshAnalytics();
    } catch (err) {
      setApiError(err.message);
    } finally {
      setIsExecuting(false);
    }
  };

  const handleToggleStream = async () => {
    try {
      const nextState = !isStreaming;
      await api.toggleStream(nextState);
      setIsStreaming(nextState);
      await refreshData();
    } catch (err) {
      setApiError(err.message);
    }
  };

  const handleResolveAlert = async (alertId) => {
    if (isOfflineMode || apiError) {
      handleBufferOfflineItem('ALERT_RESOLVE', { alert_id: alertId });
      setAlerts((prev) => prev.map((a) => (a.id === alertId ? { ...a, status: 'RESOLVED' } : a)));
      return;
    }
    try {
      await api.resolveAlert(alertId);
      await refreshData();
    } catch {
      handleBufferOfflineItem('ALERT_RESOLVE', { alert_id: alertId });
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F1F7F9] text-slate-800">
      <Header
        status={status}
        isStreaming={isStreaming}
        onToggleStream={handleToggleStream}
        onReset={handleReset}
        onOpenRoadmap={() => setIsRoadmapOpen(true)}
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        lang={lang}
        onToggleLang={toggleLang}
        lowBandwidth={lowBandwidth}
        onToggleLowBandwidth={toggleLowBandwidth}
        offlineQueueCount={offlineQueue.length}
        isOfflineMode={isOfflineMode}
        onSyncQueue={handleSyncQueue}
        t={t}
      />

      <main className="flex-1 max-w-7xl w-full mx-auto p-4 sm:p-6 space-y-6">
        {/* Global Network / API Error Banner */}
        {(apiError || isOfflineMode) && (
          <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-300 text-amber-950 text-xs flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
              <span>
                {isOfflineMode
                  ? 'Offline Simulation Active: New readings and alert resolutions are buffered locally and will sync upon reconnection.'
                  : `${apiError} Offline buffering is active for manual entries.`}
              </span>
            </div>
            <button
              onClick={() => {
                setIsOfflineMode(false);
                refreshData();
              }}
              className="px-3 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-bold flex items-center gap-1"
            >
              <RefreshCw className="w-3 h-3" />
              <span>Reconnect &amp; Retry</span>
            </button>
          </div>
        )}

        {/* Toast Notification */}
        {toastMsg && (
          <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-semibold flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>{toastMsg}</span>
          </div>
        )}

        {/* Persistent KPI Row */}
        <KpiCards status={status} sensors={sensors} network={network} t={t} />

        {/* Tab 1: Overview Dashboard */}
        {activeTab === 'dashboard' && (
          <div className="space-y-6">
            <AIReasoningEngine
              status={status}
              network={network}
              onCommandValve={handleCommandValve}
              onRequestApproval={handleRequestApproval}
            />

            {!lowBandwidth && (
              <NetworkVisualization
                network={network}
                status={status}
                onCommandValve={handleCommandValve}
                onSimulateLeak={handleSimulateLeak}
              />
            )}

            <SensorCharts sensors={sensors} history={sensors?.history} />

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div className="lg:col-span-7">
                <AlertsPanel alerts={alerts} onResolveAlert={handleResolveAlert} />
              </div>
              <div className="lg:col-span-5">
                <RecentEvents events={events} />
              </div>
            </div>
          </div>
        )}

        {/* Tab 2: AI Pipeline Defect Detection */}
        {activeTab === 'defects' && (
          <DefectDetectionPanel
            detections={defects}
            onRefresh={refreshData}
            api={api}
            t={t}
            lowBandwidth={lowBandwidth}
          />
        )}

        {/* Tab 3: Smart Pressure, Flow & Anomaly Monitoring */}
        {activeTab === 'monitoring' && (
          <div className="space-y-6">
            <PressureFlowDiagnostics status={status} sensorsStatus={sensorsStatus} t={t} />
            <DemoControlCenter
              activeScenario={activeScenario}
              onGenerateNormal={handleGenerateNormal}
              onSimulateLeak={handleSimulateLeak}
              onSimulateLeakStep={handleSimulateLeakStep}
              onSimulateAbnormalPressure={handleSimulateAbnormalPressure}
              onSimulateDepletion={handleSimulateDepletion}
              onReset={handleReset}
              onSubmitManual={handleManualSubmit}
              onCommandValve={handleCommandValve}
              onRequestApproval={handleRequestApproval}
              isExecuting={isExecuting}
              isStreaming={isStreaming}
              onToggleStream={handleToggleStream}
              valves={network?.valves}
            />
            <AIReasoningEngine
              status={status}
              network={network}
              onCommandValve={handleCommandValve}
              onRequestApproval={handleRequestApproval}
            />
            <NetworkZonesPanel network={network} onCommandValve={handleCommandValve} />
            <SensorCharts sensors={sensors} history={sensors?.history} />
          </div>
        )}

        {/* Tab 4: Smart Water Flow & Operator Approval Control */}
        {activeTab === 'control' && (
          <FlowManagementPanel
            status={status}
            network={network}
            approvals={approvals}
            onApproveAction={handleApproveAction}
            onRejectAction={handleRejectAction}
            onRequestValveApproval={handleRequestApproval}
            onDirectValveCommand={handleCommandValve}
            t={t}
          />
        )}

        {/* Tab 5: Alert & Notification Centre */}
        {activeTab === 'alerts' && (
          <AlertsCenter
            alerts={alerts}
            onResolveAlert={handleResolveAlert}
            isOfflineMode={isOfflineMode || !!apiError}
            t={t}
          />
        )}

        {/* Tab 6: Analytics & Reports */}
        {activeTab === 'analytics' && (
          <AnalyticsReportsPanel
            analytics={analytics}
            statistics={statistics}
            api={api}
            lowBandwidth={lowBandwidth}
            t={t}
          />
        )}

        {/* Tab 7: AI for Bharat (Rural, Hindi, Low-Bandwidth, Offline Sync, Hardware Roadmap) */}
        {activeTab === 'bharat' && (
          <div className="space-y-6">
            <BharatFieldPanel
              lang={lang}
              onToggleLang={toggleLang}
              lowBandwidth={lowBandwidth}
              onToggleLowBandwidth={toggleLowBandwidth}
              isOfflineMode={isOfflineMode}
              onToggleOfflineMode={() => setIsOfflineMode((v) => !v)}
              offlineQueue={offlineQueue}
              onBufferOfflineReading={handleBufferOfflineItem}
              onSyncQueue={handleSyncQueue}
              isSyncing={isSyncing}
              sensorsStatus={sensorsStatus}
              t={t}
            />
            <FieldReadinessSection />
          </div>
        )}
      </main>

      <ArchitectureModal isOpen={isRoadmapOpen} onClose={() => setIsRoadmapOpen(false)} />

      <footer className="border-t border-[#DCE8ED] bg-white py-4 px-6 text-center text-xs text-slate-500">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-2">
          <span>AquaAgent 2.0 • Code Relay 5.0 — AI for Bharat</span>
          <span className="font-mono text-[11px]">
            Prototype Software + Local CV • ESP32 Hardware Integration Ready
          </span>
        </div>
      </footer>
    </div>
  );
}
