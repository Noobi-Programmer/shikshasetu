import React, { useMemo, useState } from 'react';
import {
  PhoneCall,
  Search,
  ArrowUpRight,
  Ban,
  CheckCircle2,
  Sparkles,
} from 'lucide-react';
import { formatINR } from '../services/api';
import { LANG_LABELS } from '../data/mockData';

const STATUS_META = {
  pending: { label: 'Pending', dot: 'bg-slate-400', cls: 'text-slate-700 bg-slate-100/90' },
  link_sent: { label: 'Link Sent', dot: 'bg-teal-500', cls: 'text-teal-800 bg-teal-50' },
  ptp_scheduled: { label: 'PTP Scheduled', dot: 'bg-amber-500', cls: 'text-amber-800 bg-amber-50' },
  split_approved: { label: '50/50 Split', dot: 'bg-indigo-500', cls: 'text-indigo-800 bg-indigo-50' },
  verifying_utr: { label: 'Verifying UTR', dot: 'bg-sky-500', cls: 'text-sky-800 bg-sky-50' },
  escalated: { label: 'Escalated', dot: 'bg-rose-500', cls: 'text-rose-800 bg-rose-50' },
  opted_out: { label: 'WA Only', dot: 'bg-zinc-400', cls: 'text-zinc-600 bg-zinc-100' },
  paid: { label: 'Paid', dot: 'bg-emerald-500', cls: 'text-emerald-800 bg-emerald-50' },
  recovered: { label: 'Recovered', dot: 'bg-emerald-500', cls: 'text-emerald-800 bg-emerald-50' },
};

const RISK_META = {
  gentle: { label: 'Gentle', cls: 'text-emerald-700 border-emerald-200/80 bg-emerald-50/50' },
  negotiate: { label: 'Negotiate', cls: 'text-amber-700 border-amber-200/80 bg-amber-50/50' },
  escalate: { label: 'High Priority', cls: 'text-rose-700 border-rose-200/80 bg-rose-50/50' },
};

export default function OverviewTab({
  students,
  analytics,
  openEscalationsCount,
  onCallStudent,
  onOpenEscalations,
}) {
  const [search, setSearch] = useState('');
  const [langFilter, setLangFilter] = useState('All');
  const [riskFilter, setRiskFilter] = useState('All');

  const kpis = useMemo(() => {
    const totalDue =
      analytics?.total_due ?? students.reduce((acc, s) => acc + Number(s.due || 0), 0);
    const recoveredAmount =
      analytics?.paid_total ??
      students
        .filter((s) => s.status === 'paid' || s.status === 'recovered')
        .reduce((acc, s) => acc + Number(s.due || 0), 0);
    const ptpCount = students.filter(
      (s) => s.status === 'ptp_scheduled' || s.status === 'split_approved'
    ).length;
    const optedOutCount = students.filter((s) => s.opt_out).length;
    return { totalDue, recoveredAmount, ptpCount, optedOutCount };
  }, [students, analytics]);

  const filtered = useMemo(() => {
    return students.filter((s) => {
      const q = search.trim().toLowerCase();
      const matchSearch =
        !q ||
        (s.parent_name || '').toLowerCase().includes(q) ||
        (s.student_name || '').toLowerCase().includes(q) ||
        (s.class_name || '').toLowerCase().includes(q) ||
        (s.id || '').toLowerCase().includes(q);
      const matchLang = langFilter === 'All' || s.lang === langFilter;
      const matchRisk = riskFilter === 'All' || s.risk === riskFilter;
      return matchSearch && matchLang && matchRisk;
    });
  }, [students, search, langFilter, riskFilter]);

  return (
    <div className="space-y-6">
      {/* Editorial KPI Row */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-card">
          <p className="text-xs font-medium text-slate-500">Total Pending Dues</p>
          <p className="mt-2.5 font-display text-[28px] font-bold tracking-tight text-slate-900 tabular-nums">
            {formatINR(kpis.totalDue)}
          </p>
          <p className="mt-2 text-xs text-slate-500">
            {students.length} accounts · {kpis.optedOutCount} WhatsApp-only
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-card">
          <p className="text-xs font-medium text-slate-500">Recovered via UPI</p>
          <p className="mt-2.5 font-display text-[28px] font-bold tracking-tight text-teal-700 tabular-nums">
            {formatINR(kpis.recoveredAmount)}
          </p>
          <p className="mt-2 text-xs text-slate-500">
            PTP committed:{' '}
            <span className="font-semibold text-slate-700 tabular-nums">
              {formatINR(analytics?.ptp_committed || 0)}
            </span>
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-card">
          <p className="text-xs font-medium text-slate-500">Active PTPs & Splits</p>
          <p className="mt-2.5 font-display text-[28px] font-bold tracking-tight text-slate-900 tabular-nums">
            {kpis.ptpCount}
          </p>
          <p className="mt-2 text-xs text-slate-500">0% interest · No NBFC loan</p>
        </div>

        <button
          onClick={onOpenEscalations}
          className="group rounded-2xl border border-rose-200/90 bg-white p-5 text-left shadow-card transition hover:border-rose-300 hover:shadow-soft"
        >
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-rose-700">Principal Escalations</p>
            <ArrowUpRight className="h-4 w-4 text-rose-400 transition group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-rose-600" />
          </div>
          <p className="mt-2.5 font-display text-[28px] font-bold tracking-tight text-rose-700 tabular-nums">
            {openEscalationsCount}
          </p>
          <p className="mt-2 text-xs text-rose-600/80">
            AI paused · Needs human care
          </p>
        </button>
      </div>

      {/* Main Queue Table */}
      <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-card">
        <div className="flex flex-col gap-3 border-b border-slate-100 px-6 py-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h2 className="font-display text-sm font-bold text-slate-900">
              Parent Follow-Up Queue
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Smart-bucketed for vernacular, relationship-safe outreach.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search parent or student..."
                className="w-52 rounded-lg border border-slate-200 bg-slate-50/70 py-1.5 pl-8 pr-3 text-xs text-slate-800 outline-none transition placeholder:text-slate-400 focus:border-teal-500 focus:bg-white"
              />
            </div>

            <select
              value={langFilter}
              onChange={(e) => setLangFilter(e.target.value)}
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 outline-none focus:border-teal-500"
            >
              <option value="All">All languages ({students.length})</option>
              {Object.entries(
                students.reduce((acc, s) => {
                  acc[s.lang] = (acc[s.lang] || 0) + 1;
                  return acc;
                }, {})
              ).map(([code, count]) => (
                <option key={code} value={code}>
                  {LANG_LABELS[code] || code} ({count})
                </option>
              ))}
            </select>

            <div className="flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-[11px] font-medium">
              {[
                { id: 'All', label: 'All' },
                { id: 'gentle', label: 'Gentle' },
                { id: 'negotiate', label: 'Negotiate' },
                { id: 'escalate', label: '30d+' },
              ].map((b) => (
                <button
                  key={b.id}
                  onClick={() => setRiskFilter(b.id)}
                  className={`rounded-md px-2.5 py-1 transition ${
                    riskFilter === b.id
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  {b.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[820px] text-left">
            <thead>
              <tr className="border-b border-slate-100 bg-slate-50/60 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                <th className="px-6 py-3">Parent & Student</th>
                <th className="px-4 py-3 text-right">Due</th>
                <th className="px-4 py-3">Overdue</th>
                <th className="px-4 py-3">Language</th>
                <th className="px-4 py-3">Reliability</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-6 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {filtered.map((s) => {
                const st = STATUS_META[s.status] || STATUS_META.pending;
                const rk = RISK_META[s.risk] || RISK_META.gentle;
                const onTimePct = Math.round((Number(s.past_on_time_rate) || 0.8) * 100);

                return (
                  <tr
                    key={s.id}
                    className="group transition hover:bg-slate-50/80"
                  >
                    <td className="px-6 py-3.5">
                      <div className="flex items-center gap-3">
                        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-slate-100 text-[11px] font-bold text-slate-700 ring-1 ring-inset ring-slate-200/80">
                          {(s.parent_name || 'P')
                            .split(' ')
                            .map((n) => n[0])
                            .join('')
                            .slice(0, 2)}
                        </div>
                        <div>
                          <p className="text-[13px] font-semibold text-slate-900">
                            {s.parent_name}
                          </p>
                          <p className="text-[11px] text-slate-500">
                            {s.student_name} · {s.class_name}
                            <span className="ml-1.5 font-mono text-[10px] text-slate-400">
                              {s.id}
                            </span>
                          </p>
                        </div>
                      </div>
                    </td>

                    <td className="px-4 py-3.5 text-right font-sans text-[13px] font-semibold text-slate-900 tabular-nums">
                      {formatINR(s.due)}
                    </td>

                    <td className="px-4 py-3.5">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-medium text-slate-700 tabular-nums">
                          {s.days_overdue}d
                        </span>
                        <span
                          className={`rounded-md border px-1.5 py-0.5 text-[10px] font-semibold ${rk.cls}`}
                        >
                          {rk.label}
                        </span>
                      </div>
                    </td>

                    <td className="px-4 py-3.5">
                      <span className="text-xs font-medium text-slate-600">
                        {LANG_LABELS[s.lang] || s.lang}
                      </span>
                    </td>

                    <td className="px-4 py-3.5">
                      <div className="flex items-center gap-2">
                        <div className="h-1.5 w-14 overflow-hidden rounded-full bg-slate-100">
                          <div
                            className={`h-full rounded-full ${
                              onTimePct >= 85
                                ? 'bg-teal-500'
                                : onTimePct >= 75
                                  ? 'bg-amber-400'
                                  : 'bg-rose-400'
                            }`}
                            style={{ width: `${onTimePct}%` }}
                          />
                        </div>
                        <span className="text-[11px] font-medium text-slate-500 tabular-nums">
                          {onTimePct}%
                        </span>
                      </div>
                    </td>

                    <td className="px-4 py-3.5">
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-medium ${st.cls}`}
                      >
                        <span className={`h-1.5 w-1.5 rounded-full ${st.dot}`} />
                        {st.label}
                      </span>
                      {s.ptp_date && (
                        <p className="mt-0.5 text-[10px] text-amber-600 tabular-nums">
                          Due {s.ptp_date}
                        </p>
                      )}
                      {s.utr_claimed && (
                        <p className="mt-0.5 font-mono text-[10px] text-sky-600">
                          {s.utr_claimed}
                        </p>
                      )}
                    </td>

                    <td className="px-6 py-3.5 text-right">
                      {s.opt_out ? (
                        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-zinc-400">
                          <Ban className="h-3.5 w-3.5" /> Opted out
                        </span>
                      ) : s.status === 'paid' || s.status === 'recovered' ? (
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-600">
                          <CheckCircle2 className="h-3.5 w-3.5" /> Paid
                        </span>
                      ) : (
                        <button
                          onClick={() => onCallStudent(s)}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-teal-700"
                        >
                          <PhoneCall className="h-3 w-3" />
                          Call
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {filtered.length === 0 && (
            <div className="py-12 text-center text-xs text-slate-500">
              No matching parent accounts found.
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 bg-slate-50/50 px-6 py-3 text-[11px] text-slate-500">
          <span className="flex items-center gap-1.5">
            <Sparkles className="h-3.5 w-3.5 text-teal-600" />
            Showing {filtered.length} of {students.length} accounts · RPV verified before disclosing dues
          </span>
          <span className="font-mono text-[10px] text-slate-400">STU-010 = TRAI opt-out demo</span>
        </div>
      </div>
    </div>
  );
}
