import React from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  HeartHandshake,
  HelpCircle,
  PhoneCall,
  CalendarClock,
  Split,
} from 'lucide-react';
import { formatINR } from '../services/api';

const REASON_CONFIG = {
  distress: {
    label: 'Financial Distress',
    badge: 'bg-rose-100 text-rose-700 border-rose-200',
    icon: HeartHandshake,
    cardBorder: 'border-rose-200',
  },
  dispute: {
    label: 'Fee Dispute',
    badge: 'bg-violet-100 text-violet-700 border-violet-200',
    icon: HelpCircle,
    cardBorder: 'border-violet-200',
  },
};

export default function EscalationTab({
  escalations,
  students,
  onResolveStudent,
  onCallStudent,
}) {
  const openEscalations = escalations.filter((e) => e.status === 'open');

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-indigo-100 bg-gradient-to-r from-indigo-50 via-white to-emerald-50 p-5">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Principal's Human-in-the-Loop Escalation Queue
            </h2>
            <p className="mt-0.5 text-xs text-slate-600">
              Deduplicated live escalations from <code className="rounded bg-white px-1 py-0.5">GET /api/escalations</code> — automated calling pauses immediately on distress or dispute.
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-rose-200 bg-white px-3 py-1.5 text-xs font-semibold text-rose-700 shadow-sm">
            <AlertTriangle className="h-3.5 w-3.5" />
            {openEscalations.length} open cases
          </span>
        </div>
      </div>

      {openEscalations.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-14 text-center shadow-sm">
          <CheckCircle2 className="mx-auto h-10 w-10 text-emerald-500" />
          <h3 className="mt-3 text-base font-semibold text-slate-900">All clear!</h3>
          <p className="mt-1 text-xs text-slate-500">
            No open escalations. Trigger "Medical emergency" or "Why extra charge?" in the Live Voice Simulator to watch deduplicated escalations appear here.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {openEscalations.map((esc) => {
            const cfg = REASON_CONFIG[esc.reason] || REASON_CONFIG.distress;
            const Icon = cfg.icon;
            const half = Math.floor((esc.due || 0) / 2);
            const studentObj = students.find((s) => s.id === esc.student_id);

            return (
              <div
                key={esc.id}
                className={`flex flex-col justify-between rounded-2xl border bg-white p-5 shadow-sm ${cfg.cardBorder}`}
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <span
                          className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${cfg.badge}`}
                        >
                          <Icon className="h-3 w-3" />
                          {cfg.label}
                        </span>
                        <span className="font-mono text-[10px] text-slate-400">{esc.id}</span>
                      </div>
                      <h3 className="mt-2 text-base font-bold text-slate-900">
                        {esc.parent_name}{' '}
                        <span className="text-xs font-normal text-slate-500">
                          • {esc.student_name} ({esc.class_name})
                        </span>
                      </h3>
                      <p className="text-xs text-slate-500">
                        Due: <strong className="text-slate-800">{formatINR(esc.due)}</strong> •{' '}
                        {esc.phone}
                      </p>
                    </div>
                    {studentObj && (
                      <button
                        onClick={() => onCallStudent(studentObj)}
                        className="rounded-xl border border-slate-200 p-2 text-slate-600 transition hover:bg-slate-50"
                        title="Open in Voice Simulator"
                      >
                        <PhoneCall className="h-4 w-4" />
                      </button>
                    )}
                  </div>

                  <div className="mt-4 rounded-xl border border-slate-100 bg-slate-50 p-3.5">
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                      AI Summary & Captured Quote
                    </p>
                    <p className="mt-1 text-xs leading-relaxed text-slate-700">
                      {esc.summary}
                    </p>
                  </div>
                </div>

                <div className="mt-4 flex flex-wrap gap-2 border-t border-slate-100 pt-3">
                  <button
                    onClick={() =>
                      onResolveStudent(esc.id, esc.student_id, {
                        status: 'split_approved',
                        ptp_date: '2027-01-05',
                        label: `Approved 50/50 split (${formatINR(half)} × 2)`,
                      })
                    }
                    className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-indigo-700"
                  >
                    <Split className="h-3.5 w-3.5" />
                    Approve 50/50 Split
                  </button>

                  <button
                    onClick={() =>
                      onResolveStudent(esc.id, esc.student_id, {
                        status: 'ptp_scheduled',
                        ptp_date: '2027-01-10',
                        label: 'Granted 15-day extension',
                      })
                    }
                    className="inline-flex items-center gap-1.5 rounded-xl border border-purple-200 bg-purple-50 px-3 py-1.5 text-xs font-semibold text-purple-700 transition hover:bg-purple-100"
                  >
                    <CalendarClock className="h-3.5 w-3.5" />
                    15-Day Extension
                  </button>

                  <button
                    onClick={() =>
                      onResolveStudent(esc.id, esc.student_id, {
                        status: 'recovered',
                        label: 'Marked resolved by Principal',
                      })
                    }
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
                  >
                    Mark Resolved
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
