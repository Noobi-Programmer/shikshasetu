import React from 'react';
import {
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
    badge: 'bg-rose-50 text-rose-700 ring-1 ring-inset ring-rose-200',
    icon: HeartHandshake,
  },
  dispute: {
    label: 'Fee Dispute',
    badge: 'bg-amber-50 text-amber-800 ring-1 ring-inset ring-amber-200',
    icon: HelpCircle,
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
    <div className="space-y-5">
      <div className="flex flex-col gap-3 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-card sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="font-display text-sm font-bold text-slate-900">
            Human-in-the-Loop Escalation Queue
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Automated reminders pause immediately when distress or fee disputes are detected.
          </p>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-50 px-3 py-1 text-xs font-semibold text-rose-700 ring-1 ring-inset ring-rose-200">
          {openEscalations.length} awaiting review
        </span>
      </div>

      {openEscalations.length === 0 ? (
        <div className="rounded-2xl border border-slate-200/80 bg-white p-14 text-center shadow-card">
          <CheckCircle2 className="mx-auto h-9 w-9 text-teal-600" />
          <h3 className="mt-3 font-display text-sm font-bold text-slate-900">Queue is clear</h3>
          <p className="mt-1 text-xs text-slate-500">
            Trigger a "Medical emergency" or "Why extra charge?" call in Voice Studio to test live escalations.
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
                className="flex flex-col justify-between rounded-2xl border border-slate-200/80 bg-white p-5 shadow-card transition hover:shadow-soft"
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${cfg.badge}`}
                        >
                          <Icon className="h-3 w-3" />
                          {cfg.label}
                        </span>
                        <span className="font-mono text-[10px] text-slate-400">{esc.id}</span>
                      </div>
                      <h3 className="mt-2.5 font-display text-base font-bold text-slate-900">
                        {esc.parent_name}
                      </h3>
                      <p className="text-xs text-slate-500">
                        {esc.student_name} · {esc.class_name} ·{' '}
                        <span className="font-mono font-semibold text-slate-800">
                          {formatINR(esc.due)}
                        </span>
                      </p>
                    </div>
                    {studentObj && (
                      <button
                        onClick={() => onCallStudent(studentObj)}
                        className="rounded-lg border border-slate-200 p-2 text-slate-500 transition hover:bg-slate-50 hover:text-slate-900"
                        title="Open in Voice Studio"
                      >
                        <PhoneCall className="h-4 w-4" />
                      </button>
                    )}
                  </div>

                  <div className="mt-4 rounded-xl border border-slate-100 bg-slate-50/80 p-3.5">
                    <p className="text-[10px] font-semibold uppercase tracking-widest text-slate-400">
                      Captured Context
                    </p>
                    <p className="mt-1 text-xs leading-relaxed text-slate-700">{esc.summary}</p>
                  </div>
                </div>

                <div className="mt-4 flex flex-wrap gap-2 border-t border-slate-100 pt-3.5">
                  <button
                    onClick={() =>
                      onResolveStudent(esc.id, esc.student_id, {
                        status: 'split_approved',
                        ptp_date: '2027-01-05',
                      })
                    }
                    className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-teal-700"
                  >
                    <Split className="h-3.5 w-3.5" />
                    Approve 50/50 ({formatINR(half)})
                  </button>

                  <button
                    onClick={() =>
                      onResolveStudent(esc.id, esc.student_id, {
                        status: 'ptp_scheduled',
                        ptp_date: '2027-01-10',
                      })
                    }
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
                  >
                    <CalendarClock className="h-3.5 w-3.5" />
                    15-Day Extension
                  </button>

                  <button
                    onClick={() =>
                      onResolveStudent(esc.id, esc.student_id, {
                        status: 'recovered',
                      })
                    }
                    className="inline-flex items-center gap-1.5 rounded-lg border border-transparent px-2.5 py-1.5 text-xs font-semibold text-teal-700 transition hover:bg-teal-50"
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
