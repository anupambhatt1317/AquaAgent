import React from 'react';
import {
  Eye,
  Search,
  Activity,
  ListOrdered,
  Wrench,
  FileCheck,
  AlertOctagon,
  ShieldCheck,
  CheckCircle2,
  ArrowRight,
  Bot,
} from 'lucide-react';

export default function AIReasoningEngine({ status, network, onCommandValve, onRequestApproval }) {
  const isLeak = network?.leak_active && !network?.leak_isolated;
  const isContained = network?.leak_active && network?.leak_isolated;
  const rulesTriggered = status?.rules_triggered || [];

  const stages = [
    { id: 'MONITOR', label: 'Monitor', icon: Eye, desc: 'Telemetry stream' },
    { id: 'DETECT', label: 'Detect', icon: Search, desc: 'Threshold & delta' },
    { id: 'ANALYZE', label: 'Analyze', icon: Activity, desc: 'Cross-correlation' },
    { id: 'PRIORITIZE', label: 'Prioritize', icon: ListOrdered, desc: 'Severity ranking' },
    { id: 'ACT', label: 'Propose', icon: Wrench, desc: 'Operator approval' },
    { id: 'REPORT', label: 'Report', icon: FileCheck, desc: 'SQLite audit log' },
  ];

  const activeIdx = isLeak ? 4 : isContained ? 5 : status?.status === 'WARNING' ? 2 : 0;

  return (
    <div className="bg-white rounded-2xl shadow-sm border border-[#DCE8ED] p-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-[#063B5C] flex items-center justify-center">
            <Bot className="w-5 h-5 text-cyan-300" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-sm font-bold text-[#063B5C] uppercase tracking-wide">
                AquaAgent Rule-Based Anomaly &amp; Decision Engine
              </h3>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 font-mono">
                DETERMINISTIC + STATS
              </span>
            </div>
            <p className="text-[11px] text-slate-500">
              Transparent hydraulic threshold &amp; Z-score anomaly detection with human-verified actuation
            </p>
          </div>
        </div>

        <div>
          {isLeak ? (
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-red-100 text-red-700 border border-red-200">
              <AlertOctagon className="w-3.5 h-3.5" />
              CRITICAL ANOMALY • ZONE B
            </span>
          ) : isContained ? (
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-emerald-100 text-emerald-800 border border-emerald-200">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
              THREAT CONTAINED (V3 ISOLATED)
            </span>
          ) : status?.status === 'WARNING' ? (
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-amber-100 text-amber-800 border border-amber-200">
              <AlertOctagon className="w-3.5 h-3.5" />
              WARNING CONDITION
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
              MONITORING • NOMINAL
            </span>
          )}
        </div>
      </div>

      {/* 6-Stage Pipeline */}
      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-2 my-4">
        {stages.map((st, idx) => {
          const Icon = st.icon;
          const isPassed = idx <= activeIdx;
          const isCurrent = idx === activeIdx;
          return (
            <div
              key={st.id}
              className={`p-3 rounded-xl border text-center flex flex-col items-center ${
                isCurrent && isLeak
                  ? 'bg-red-50 border-red-400'
                  : isCurrent && isContained
                    ? 'bg-emerald-50 border-emerald-400'
                    : isPassed
                      ? 'bg-cyan-50/50 border-[#00A8C6]/40'
                      : 'bg-slate-50 border-slate-200 opacity-65'
              }`}
            >
              <div
                className={`w-7 h-7 rounded-lg flex items-center justify-center mb-1.5 ${
                  isCurrent && isLeak
                    ? 'bg-red-600 text-white'
                    : isCurrent && isContained
                      ? 'bg-emerald-600 text-white'
                      : isPassed
                        ? 'bg-[#00A8C6] text-white'
                        : 'bg-slate-200 text-slate-500'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
              </div>
              <span className="text-[11px] font-bold uppercase text-[#063B5C]">{st.label}</span>
              <span className="text-[10px] text-slate-500">{st.desc}</span>
            </div>
          );
        })}
      </div>

      {/* Triggered Rules Transparency Box */}
      {rulesTriggered.length > 0 && (
        <div className="mb-3 flex flex-wrap items-center gap-2 text-[11px]">
          <span className="font-bold text-slate-500 uppercase">Rules Triggered:</span>
          {rulesTriggered.map((r, i) => (
            <span key={i} className="px-2 py-0.5 rounded bg-slate-100 border border-slate-200 font-mono text-[#063B5C]">
              {r}
            </span>
          ))}
        </div>
      )}

      {/* Decision Summary */}
      <div
        className={`p-4 rounded-xl border ${
          isLeak
            ? 'bg-red-50/60 border-red-200'
            : isContained
              ? 'bg-emerald-50/60 border-emerald-200'
              : 'bg-[#F4F8FA] border-[#DCE8ED]'
        }`}
      >
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-center">
          <div>
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block mb-1">
              Possible Cause / Diagnosis
            </span>
            <p className={`text-xs font-bold ${isLeak ? 'text-red-900' : 'text-[#063B5C]'}`}>
              {status?.possible_cause || 'All hydraulic parameters within nominal operating baseline.'}
            </p>
          </div>

          <div>
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block mb-1">
              Recommended Inspection Action
            </span>
            <p className="text-xs font-semibold text-slate-700">
              {status?.recommended_action || 'Maintain automated continuous monitoring across all 3 zones.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2">
            {isLeak && (
              <>
                {onRequestApproval && (
                  <button
                    onClick={() =>
                      onRequestApproval({
                        action_type: 'VALVE_COMMAND',
                        target_id: 'V3',
                        requested_action: 'CLOSED',
                        proposed_by: 'AI_ADVISORY',
                        reason: status?.possible_cause || 'Zone B pipe rupture isolation',
                      })
                    }
                    className="px-3 py-2 bg-amber-500 hover:bg-amber-600 text-white rounded-lg text-xs font-bold transition"
                  >
                    Queue for Approval
                  </button>
                )}
                <button
                  onClick={() => onCommandValve('V3', 'CLOSED')}
                  className="px-4 py-2 bg-red-600 hover:bg-red-700 text-white rounded-lg text-xs font-bold flex items-center gap-1.5 transition"
                >
                  <span>Authorize &amp; Close V3</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </>
            )}
            {isContained && (
              <div className="px-3.5 py-2 bg-emerald-600 text-white rounded-lg text-xs font-bold flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4" />
                <span>THREAT CONTAINED</span>
              </div>
            )}
            {!isLeak && !isContained && (
              <div className="px-3 py-1.5 bg-white border border-slate-200 text-slate-600 rounded-lg text-[11px] font-mono font-semibold">
                Suggested Action: {status?.suggested_valve_action || 'NONE'}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
