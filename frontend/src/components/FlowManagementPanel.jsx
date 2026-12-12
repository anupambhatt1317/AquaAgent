import React, { useState } from 'react';
import {
  Sliders,
  ShieldCheck,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  Lock,
  Activity,
  Droplets,
  UserCheck,
  Clock,
} from 'lucide-react';

export default function FlowManagementPanel({
  status,
  network,
  approvals = [],
  onApproveAction,
  onRejectAction,
  onRequestValveApproval,
  onDirectValveCommand,
  t,
}) {
  const [operatorName, setOperatorName] = useState('Ramesh Kumar (Operator)');
  const [operatorRole, setOperatorRole] = useState('AUTHORIZED_OPERATOR');
  const [confirmModal, setConfirmModal] = useState(null);
  const [busyId, setBusyId] = useState(null);

  const isViewer = operatorRole === 'VIEWER';
  const valves = Object.values(network?.valves || {});
  const zones = Object.values(network?.zones || {});
  const pendingList = approvals.filter((a) => a.approval_status === 'PENDING_APPROVAL');
  const historyList = approvals.filter((a) => a.approval_status !== 'PENDING_APPROVAL').slice(0, 12);

  const handleValveClick = (valve, targetAction) => {
    if (isViewer) return;
    // Closing Main Inlet (V1) or any valve while active requires explicit confirmation dialog
    if (targetAction === 'CLOSED') {
      setConfirmModal({
        valveId: valve.id,
        valveName: valve.name,
        zone: valve.zone,
        action: targetAction,
        warning:
          valve.id === 'V1'
            ? 'Closing Main Feeder Valve V1 will shut off water supply to ALL downstream zones (Zones A, B, and C).'
            : `Closing ${valve.id} will isolate ${valve.zone} from the distribution network.`,
      });
    } else {
      onDirectValveCommand(valve.id, targetAction, {
        operator_name: operatorName,
        operator_role: operatorRole,
        reason: `Manual restore: ${valve.id} -> ${targetAction}`,
      });
    }
  };

  const confirmAndExecuteValve = async () => {
    if (!confirmModal || isViewer) return;
    setBusyId(confirmModal.valveId);
    try {
      await onDirectValveCommand(confirmModal.valveId, confirmModal.action, {
        operator_name: operatorName,
        operator_role: operatorRole,
        reason: `Confirmed by ${operatorName} (${operatorRole}) via Safety Gate`,
      });
      setConfirmModal(null);
    } finally {
      setBusyId(null);
    }
  };

  const handleQueueApproval = async () => {
    if (!confirmModal) return;
    setBusyId(confirmModal.valveId);
    try {
      await onRequestValveApproval({
        action_type: 'VALVE_COMMAND',
        target_id: confirmModal.valveId,
        requested_action: confirmModal.action,
        proposed_by: 'OPERATOR_STAGED',
        reason: confirmModal.warning,
        operator_name: operatorName,
      });
      setConfirmModal(null);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header + Safety Policy */}
      <div className="bg-white rounded-2xl border border-[#DCE8ED] shadow-sm p-5 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-slate-100">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#063B5C] text-cyan-300 flex items-center justify-center shrink-0">
              <Sliders className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-[#063B5C]">{t.control.title}</h2>
              <p className="text-xs text-slate-500 mt-0.5">{t.control.subtitle}</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <UserCheck className="w-4 h-4 text-[#00A8C6]" />
            <input
              type="text"
              value={operatorName}
              onChange={(e) => setOperatorName(e.target.value)}
              aria-label="Operator Name"
              className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 bg-slate-50 focus:outline-none focus:border-[#00A8C6]"
              placeholder="Operator Name"
            />
            <select
              value={operatorRole}
              onChange={(e) => setOperatorRole(e.target.value)}
              aria-label="Operator Role"
              className={`px-2.5 py-1.5 rounded-lg border text-xs font-bold focus:outline-none ${
                isViewer
                  ? 'bg-red-50 border-red-300 text-red-700'
                  : 'bg-emerald-50 border-emerald-300 text-emerald-800'
              }`}
            >
              <option value="AUTHORIZED_OPERATOR">Authorized Operator</option>
              <option value="PANCHAYAT_ENGINEER">Panchayat Engineer</option>
              <option value="VIEWER">Read-Only Viewer</option>
            </select>
          </div>
        </div>

        <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-center gap-2.5">
          <Lock className="w-4 h-4 text-amber-700 shrink-0" />
          <span>{t.control.safetyBanner}</span>
        </div>

        {/* Pending Operator Approval Queue */}
        <div>
          <div className="flex items-center justify-between mb-2.5">
            <h3 className="text-sm font-bold text-[#063B5C] flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-600" />
              <span>{t.control.pendingTitle}</span>
            </h3>
            <span className="px-2 py-0.5 rounded-full text-xs font-mono font-bold bg-slate-100 text-slate-700">
              {pendingList.length} Pending
            </span>
          </div>

          {pendingList.length === 0 ? (
            <div className="p-4 rounded-xl bg-[#F4F8FA] border border-slate-200 text-xs text-slate-500 flex items-center justify-between">
              <span className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-emerald-600" />
                No pending control actions awaiting operator sign-off.
              </span>
              {status?.leak_active && !status?.leak_isolated && (
                <button
                  onClick={() =>
                    onRequestValveApproval({
                      action_type: 'VALVE_COMMAND',
                      target_id: 'V3',
                      requested_action: 'CLOSED',
                      proposed_by: 'AI_ADVISORY',
                      reason: 'Active Zone B anomaly detected — stage Valve V3 isolation for operator review.',
                      operator_name: operatorName,
                    })
                  }
                  className="px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white font-bold text-[11px]"
                >
                  Stage AI Isolation (V3)
                </button>
              )}
            </div>
          ) : (
            <div className="space-y-2.5">
              {pendingList.map((item) => (
                <div
                  key={item.id}
                  className="p-4 rounded-xl border border-amber-300 bg-amber-50/70 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="px-2 py-0.5 rounded bg-amber-200 text-amber-900 font-mono text-[11px] font-bold">
                        {item.proposed_by}
                      </span>
                      <span className="text-sm font-bold text-[#063B5C]">
                        {item.target_id} → {item.requested_action}
                      </span>
                      <span className="text-[11px] font-mono text-slate-500">{item.timestamp}</span>
                    </div>
                    <p className="text-xs text-slate-700 mt-1">{item.reason}</p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      onClick={() => onApproveAction(item.id, operatorName, operatorRole)}
                      disabled={isViewer}
                      className={`px-3.5 py-2 rounded-lg text-xs font-bold flex items-center gap-1.5 transition ${
                        isViewer
                          ? 'bg-slate-200 text-slate-400 cursor-not-allowed'
                          : 'bg-emerald-600 hover:bg-emerald-700 text-white'
                      }`}
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>{t.control.approveExec}</span>
                    </button>
                    <button
                      onClick={() => onRejectAction(item.id, operatorName)}
                      disabled={isViewer}
                      className="px-3 py-2 rounded-lg bg-white hover:bg-slate-100 border border-slate-300 text-slate-700 text-xs font-bold flex items-center gap-1.5 transition disabled:opacity-50"
                    >
                      <XCircle className="w-3.5 h-3.5" />
                      <span>{t.control.rejectBtn}</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Valve Control & Water Usage Matrix */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {valves.map((v) => {
          const isClosed = v.status === 'CLOSED';
          return (
            <div
              key={v.id}
              className={`bg-white rounded-2xl border p-4 shadow-sm flex flex-col justify-between gap-3 ${
                isClosed ? 'border-amber-300 bg-amber-50/20' : 'border-[#DCE8ED]'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="px-2 py-0.5 rounded bg-[#063B5C] text-white font-mono text-xs font-bold">
                      {v.id}
                    </span>
                    <h4 className="text-sm font-bold text-[#063B5C]">{v.name}</h4>
                  </div>
                  <p className="text-xs text-slate-500 mt-0.5">Zone: {v.zone} • Mode: {v.mode}</p>
                </div>

                <span
                  className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold font-mono ${
                    isClosed
                      ? 'bg-red-100 text-red-700 border border-red-200'
                      : 'bg-emerald-100 text-emerald-700 border border-emerald-200'
                  }`}
                >
                  {v.status}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2 font-mono text-xs">
                <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                  <span className="text-[10px] text-slate-400 block">Line Flow</span>
                  <strong className="text-[#063B5C]">{Number(v.flow || 0).toFixed(1)} L/min</strong>
                </div>
                <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                  <span className="text-[10px] text-slate-400 block">Line Pressure</span>
                  <strong className="text-[#063B5C]">{Number(v.pressure || 0).toFixed(2)} bar</strong>
                </div>
              </div>

              <div className="flex items-center justify-between pt-2 border-t border-slate-100">
                <span className="text-[11px] text-slate-500">
                  {isViewer ? 'Read-Only Viewer (Locked)' : 'Actuation (Simulated Relay)'}
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    onClick={() => handleValveClick(v, 'OPEN')}
                    disabled={isViewer}
                    className={`px-3 py-1 rounded-lg text-xs font-bold transition disabled:opacity-40 ${
                      v.status === 'OPEN'
                        ? 'bg-emerald-600 text-white'
                        : 'bg-slate-100 hover:bg-emerald-50 text-slate-700'
                    }`}
                  >
                    OPEN
                  </button>
                  <button
                    onClick={() => handleValveClick(v, 'CLOSED')}
                    disabled={isViewer}
                    className={`px-3 py-1 rounded-lg text-xs font-bold transition disabled:opacity-40 ${
                      v.status === 'CLOSED'
                        ? 'bg-red-600 text-white'
                        : 'bg-slate-100 hover:bg-red-50 text-slate-700'
                    }`}
                  >
                    CLOSE (Requires Confirm)
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Zone Water Usage Overview */}
      <div className="bg-white rounded-2xl border border-[#DCE8ED] shadow-sm p-5">
        <div className="flex items-center justify-between pb-3 border-b border-slate-100 mb-3">
          <div className="flex items-center gap-2">
            <Droplets className="w-4 h-4 text-[#00A8C6]" />
            <h3 className="text-sm font-bold text-[#063B5C]">Zone Water Distribution & Usage Summary</h3>
          </div>
          <span className="text-xs font-mono text-slate-500">
            Today: {Number(status?.water_usage || 0).toLocaleString()} L
          </span>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {zones.map((z) => (
            <div key={z.id} className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs">
              <div className="flex items-center justify-between">
                <strong className="text-[#063B5C]">{z.name}</strong>
                <span
                  className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                    z.status === 'CRITICAL'
                      ? 'bg-red-100 text-red-700'
                      : z.status === 'ISOLATED' || z.status === 'OFFLINE'
                        ? 'bg-slate-200 text-slate-700'
                        : 'bg-emerald-100 text-emerald-700'
                  }`}
                >
                  {z.status}
                </span>
              </div>
              <p className="text-[11px] text-slate-500 mt-1">{z.users}</p>
              <div className="mt-2 flex items-center justify-between font-mono text-[11px] text-slate-700">
                <span>Flow: {z.flow} L/min</span>
                <span>Press: {z.pressure} bar</span>
                <span>Valve: {z.valve}</span>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Audit Log */}
      <div className="bg-white rounded-2xl border border-[#DCE8ED] shadow-sm p-5">
        <div className="flex items-center justify-between pb-3 border-b border-slate-100 mb-3">
          <div className="flex items-center gap-2">
            <Activity className="w-4 h-4 text-[#00A8C6]" />
            <h3 className="text-sm font-bold text-[#063B5C]">{t.control.auditTitle}</h3>
          </div>
          <span className="text-xs font-mono text-slate-500">{historyList.length} entries</span>
        </div>

        {historyList.length === 0 ? (
          <p className="text-xs text-slate-400 py-4 text-center">No operator valve decisions recorded yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead>
                <tr className="border-b border-slate-200 text-[11px] text-slate-500 uppercase">
                  <th className="py-2 pr-3">Time</th>
                  <th className="py-2 pr-3">Target</th>
                  <th className="py-2 pr-3">Action</th>
                  <th className="py-2 pr-3">Status</th>
                  <th className="py-2 pr-3">Operator</th>
                  <th className="py-2">Reason</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {historyList.map((row) => (
                  <tr key={row.id}>
                    <td className="py-2 pr-3 font-mono text-slate-500">{row.timestamp}</td>
                    <td className="py-2 pr-3 font-mono font-bold text-[#063B5C]">{row.target_id}</td>
                    <td className="py-2 pr-3 font-mono">{row.requested_action}</td>
                    <td className="py-2 pr-3">
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                          row.approval_status === 'REJECTED'
                            ? 'bg-slate-200 text-slate-700'
                            : 'bg-emerald-100 text-emerald-700'
                        }`}
                      >
                        {row.approval_status}
                      </span>
                    </td>
                    <td className="py-2 pr-3 text-slate-700">{row.operator_name}</td>
                    <td className="py-2 text-slate-600">{row.reason}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Confirmation Modal */}
      {confirmModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full border border-slate-200 shadow-xl overflow-hidden">
            <div className="bg-[#063B5C] text-white p-4 flex items-center gap-2.5">
              <Lock className="w-5 h-5 text-amber-300" />
              <h3 className="text-sm font-bold">Operator Safety Authorization Required</h3>
            </div>
            <div className="p-5 space-y-3 text-xs">
              <p className="font-bold text-[#063B5C] text-sm">
                Confirm {confirmModal.action} on {confirmModal.valveId} ({confirmModal.valveName})
              </p>
              <p className="text-slate-600 bg-amber-50 border border-amber-200 rounded-xl p-3">
                {confirmModal.warning}
              </p>
              <p className="text-slate-500">
                Authorized by: <strong className="text-slate-800">{operatorName}</strong>
              </p>
              <div className="flex flex-wrap justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  onClick={() => setConfirmModal(null)}
                  className="px-3.5 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold"
                >
                  Cancel
                </button>
                <button
                  onClick={handleQueueApproval}
                  disabled={!!busyId}
                  className="px-3.5 py-2 rounded-lg bg-amber-500 hover:bg-amber-600 text-white font-bold flex items-center gap-1"
                >
                  <Clock className="w-3.5 h-3.5" />
                  <span>Stage for Approval</span>
                </button>
                <button
                  onClick={confirmAndExecuteValve}
                  disabled={!!busyId}
                  className="px-3.5 py-2 rounded-lg bg-red-600 hover:bg-red-700 text-white font-bold"
                >
                  Approve & Execute Now
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
