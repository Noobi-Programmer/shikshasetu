import React, { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  HeartHandshake,
  HelpCircle,
  PhoneCall,
  CalendarClock,
  Split,
  ChevronDown,
  MoreHorizontal,
  FileText,
  BadgePercent,
  MessageSquareOff,
  CalendarPlus,
  Layers,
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

function addDaysISO(days) {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString().split('T')[0];
}

export default function EscalationTab({
  escalations,
  students,
  onResolveStudent,
  onCallStudent,
}) {
  const [openExtendId, setOpenExtendId] = useState(null);
  const [openMenuId, setOpenMenuId] = useState(null);
  const [customDate, setCustomDate] = useState(addDaysISO(21));
  const containerRef = useRef(null);

  useEffect(() => {
    const onDocClick = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setOpenExtendId(null);
        setOpenMenuId(null);
      }
    };
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        setOpenExtendId(null);
        setOpenMenuId(null);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  const openEscalations = escalations.filter((e) => e.status === 'open');

  const resolve = (esc, payload, toastMsg) => {
    setOpenExtendId(null);
    setOpenMenuId(null);
    onResolveStudent(esc.id, esc.student_id, {
      ...payload,
      toast: toastMsg,
    });
  };

  return (
    <div ref={containerRef} className="space-y-5">
      <div className="flex flex-col gap-3 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-card sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="font-display text-sm font-semibold text-slate-900">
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
          <h3 className="mt-3 font-display text-sm font-semibold text-slate-900">Queue is clear</h3>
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
            const third = Math.ceil((esc.due || 0) / 3);
            const studentObj = students.find((s) => s.id === esc.student_id);
            const isDistress = esc.reason === 'distress';
            const extendOpen = openExtendId === esc.id;
            const menuOpen = openMenuId === esc.id;

            return (
              <div
                key={esc.id}
                className="relative flex flex-col justify-between rounded-2xl border border-slate-200/80 bg-white p-5 shadow-card transition hover:shadow-soft"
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
                      <h3 className="mt-2.5 font-display text-base font-semibold text-slate-900">
                        {esc.parent_name}
                      </h3>
                      <p className="text-xs text-slate-500">
                        {esc.student_name} · {esc.class_name} ·{' '}
                        <span className="font-sans font-semibold text-slate-900 tabular-nums">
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

                {/* Reason-Aware Footer + Extend Popover + 3-Dot Overflow */}
                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3.5">
                  <div className="flex flex-wrap items-center gap-2">
                    {isDistress ? (
                      <>
                        <button
                          onClick={() =>
                            resolve(
                              esc,
                              {
                                status: 'split_approved',
                                ptp_date: addDaysISO(15),
                                resolution_note: 'Principal approved 0% 50/50 split',
                              },
                              `Approved 50/50 split for ${esc.parent_name}`
                            )
                          }
                          className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-teal-700"
                        >
                          <Split className="h-3.5 w-3.5" />
                          Approve 50/50 Split ({formatINR(half)})
                        </button>

                        <div className="relative">
                          <button
                            onClick={() => {
                              setOpenMenuId(null);
                              setOpenExtendId(extendOpen ? null : esc.id);
                            }}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
                          >
                            <CalendarClock className="h-3.5 w-3.5" />
                            Extend Due Date
                            <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
                          </button>

                          {extendOpen && (
                            <div className="absolute left-0 bottom-full z-30 mb-2 w-60 rounded-xl border border-slate-200 bg-white p-2 shadow-soft">
                              <p className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                                Choose extension
                              </p>
                              {[7, 15, 30].map((days) => {
                                const target = addDaysISO(days);
                                return (
                                  <button
                                    key={days}
                                    onClick={() =>
                                      resolve(
                                        esc,
                                        {
                                          status: 'ptp_scheduled',
                                          ptp_date: target,
                                          resolution_note: `Due date extended by +${days} days (${target})`,
                                        },
                                        `Extended ${esc.parent_name}'s due date by +${days} days`
                                      )
                                    }
                                    className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs font-medium text-slate-700 hover:bg-slate-50"
                                  >
                                    <span>+{days} Days</span>
                                    <span className="font-mono text-[10px] text-slate-400">{target}</span>
                                  </button>
                                );
                              })}
                              <div className="mt-1.5 border-t border-slate-100 px-2 pt-2">
                                <label className="block text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                                  Custom Date
                                </label>
                                <div className="mt-1 flex gap-1.5">
                                  <input
                                    type="date"
                                    value={customDate}
                                    onChange={(e) => setCustomDate(e.target.value)}
                                    className="min-w-0 flex-1 rounded-md border border-slate-200 px-2 py-1 text-[11px] text-slate-700 outline-none focus:border-teal-500"
                                  />
                                  <button
                                    onClick={() =>
                                      resolve(
                                        esc,
                                        {
                                          status: 'ptp_scheduled',
                                          ptp_date: customDate,
                                          resolution_note: `Custom extension granted until ${customDate}`,
                                        },
                                        `Extended ${esc.parent_name}'s due date to ${customDate}`
                                      )
                                    }
                                    className="rounded-md bg-teal-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-teal-700"
                                  >
                                    Apply
                                  </button>
                                </div>
                              </div>
                            </div>
                          )}
                        </div>
                      </>
                    ) : (
                      <>
                        <button
                          onClick={() =>
                            resolve(
                              esc,
                              {
                                status: 'link_sent',
                                resolution_note: 'Itemized fee breakup verified and sent on WhatsApp',
                              },
                              `Sent revised breakup to ${esc.parent_name}`
                            )
                          }
                          className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-teal-700"
                        >
                          <FileText className="h-3.5 w-3.5" />
                          Send Revised Breakup
                        </button>

                        <button
                          onClick={() =>
                            resolve(
                              esc,
                              {
                                status: 'link_sent',
                                resolution_note: 'Disputed ₹500 charge waived; revised UPI link sent',
                              },
                              `Waived ₹500 disputed charge for ${esc.parent_name}`
                            )
                          }
                          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
                        >
                          <BadgePercent className="h-3.5 w-3.5" />
                          Waive Disputed ₹500
                        </button>
                      </>
                    )}
                  </div>

                  {/* 3-Dot Overflow Menu */}
                  <div className="relative">
                    <button
                      onClick={() => {
                        setOpenExtendId(null);
                        setOpenMenuId(menuOpen ? null : esc.id);
                      }}
                      className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-500 transition hover:bg-slate-50 hover:text-slate-900"
                      title="More actions"
                    >
                      <MoreHorizontal className="h-4 w-4" />
                    </button>

                    {menuOpen && (
                      <div className="absolute right-0 bottom-full z-30 mb-2 w-64 rounded-xl border border-slate-200 bg-white p-1.5 shadow-soft">
                        <MenuBtn
                          icon={Layers}
                          label="Convert to 3-Part Plan"
                          sub={`${formatINR(third)} × 3 monthly tranches`}
                          onClick={() =>
                            resolve(
                              esc,
                              {
                                status: 'split_approved',
                                ptp_date: addDaysISO(30),
                                resolution_note: `Converted to 3-part plan (${formatINR(third)} × 3)`,
                              },
                              `Converted ${esc.parent_name} to 3-part plan`
                            )
                          }
                        />
                        <MenuBtn
                          icon={BadgePercent}
                          label="Waive Late Fee / Apply Concession"
                          onClick={() =>
                            resolve(
                              esc,
                              {
                                status: 'link_sent',
                                resolution_note: 'Principal hardship concession applied; late fee waived',
                              },
                              `Applied concession for ${esc.parent_name}`
                            )
                          }
                        />
                        <MenuBtn
                          icon={CalendarPlus}
                          label="Schedule Principal Callback"
                          onClick={() =>
                            resolve(
                              esc,
                              {
                                status: 'escalated',
                                resolution_note: 'Principal callback scheduled; AI reminders remain paused',
                              },
                              `Scheduled Principal callback for ${esc.parent_name}`
                            )
                          }
                        />
                        <MenuBtn
                          icon={MessageSquareOff}
                          label="Switch to WhatsApp-Only (Opt-Out)"
                          onClick={() =>
                            resolve(
                              esc,
                              {
                                status: 'opted_out',
                                opt_out: true,
                                resolution_note: 'Switched to WhatsApp-only per TRAI/DPDP preference',
                              },
                              `${esc.parent_name} switched to WhatsApp-only`
                            )
                          }
                        />
                        {studentObj && (
                          <MenuBtn
                            icon={PhoneCall}
                            label="Open in Voice Studio"
                            onClick={() => {
                              setOpenMenuId(null);
                              onCallStudent(studentObj);
                            }}
                          />
                        )}
                        <div className="my-1 border-t border-slate-100" />
                        <MenuBtn
                          icon={CheckCircle2}
                          label="Mark Resolved (Paid / Closed)"
                          accent
                          onClick={() =>
                            resolve(
                              esc,
                              {
                                status: 'paid',
                                resolution_note: 'Case resolved and closed by Principal desk',
                              },
                              `Marked ${esc.parent_name}'s case resolved`
                            )
                          }
                        />
                      </div>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

function MenuBtn({ icon: Icon, label, sub, onClick, accent = false }) {
  return (
    <button
      onClick={onClick}
      className={`flex w-full items-start gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-medium transition ${
        accent ? 'text-teal-700 hover:bg-teal-50' : 'text-slate-700 hover:bg-slate-50'
      }`}
    >
      <Icon className="mt-0.5 h-3.5 w-3.5 shrink-0 opacity-75" />
      <div className="min-w-0">
        <div>{label}</div>
        {sub && <div className="text-[10px] font-normal text-slate-400">{sub}</div>}
      </div>
    </button>
  );
}
