import React, { useMemo, useState } from 'react';
import {
  PhoneCall,
  Search,
  IndianRupee,
  Clock,
  CheckCircle2,
  AlertTriangle,
  CalendarCheck,
  Filter,
  Sparkles,
  Ban,
} from 'lucide-react';
import { formatINR } from '../services/api';
import { LANG_LABELS } from '../data/mockData';

const STATUS_META = {
  pending: { label: 'Pending', cls: 'bg-slate-100 text-slate-700 border-slate-200' },
  link_sent: { label: 'Link Sent', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  ptp_scheduled: { label: 'PTP Scheduled', cls: 'bg-amber-50 text-amber-700 border-amber-200' },
  split_approved: { label: 'Split Approved', cls: 'bg-indigo-50 text-indigo-700 border-indigo-200' },
  verifying_utr: { label: 'Verifying UTR', cls: 'bg-sky-50 text-sky-700 border-sky-200' },
  escalated: { label: 'Escalated', cls: 'bg-rose-50 text-rose-700 border-rose-200' },
  opted_out: { label: 'Opted Out (WA)', cls: 'bg-zinc-100 text-zinc-600 border-zinc-300' },
  recovered: { label: 'Recovered', cls: 'bg-emerald-100 text-emerald-800 border-emerald-300' },
};

const RISK_META = {
  gentle: { label: 'Gentle (1–7d)', cls: 'text-emerald-700 bg-emerald-50' },
  negotiate: { label: 'Negotiation (8–30d)', cls: 'text-amber-700 bg-amber-50' },
  escalate: { label: 'Escalation (30d+)', cls: 'text-rose-700 bg-rose-50' },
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
    const recoveredAmount = students
      .filter((s) => s.status === 'recovered')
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
      {/* KPI Grid */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium text-slate-500">Total Pending Fees</span>
            <div className="rounded-xl bg-indigo-50 p-2 text-indigo-600">
              <IndianRupee className="h-4 w-4" />
            </div>
          </div>
          <p className="mt-3 text-2xl font-bold tracking-tight text-slate-900">
            {formatINR(kpis.totalDue)}
          </p>
          <p className="mt-1 flex items-center gap-1 text-xs text-slate-500">
            <Clock className="h-3.5 w-3.5" />
            {students.length} accounts ({kpis.optedOutCount} WhatsApp-only opt-out)
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium text-slate-500">Recovered via UPI</span>
            <div className="rounded-xl bg-emerald-50 p-2 text-emerald-600">
              <CheckCircle2 className="h-4 w-4" />
            </div>
          </div>
          <p className="mt-3 text-2xl font-bold tracking-tight text-emerald-700">
            {formatINR(kpis.recoveredAmount)}
          </p>
          <p className="mt-1 text-xs font-medium text-emerald-600">
            PTP committed: {formatINR(analytics?.ptp_committed || 0)}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium text-slate-500">PTPs & 50/50 Splits</span>
            <div className="rounded-xl bg-amber-50 p-2 text-amber-600">
              <CalendarCheck className="h-4 w-4" />
            </div>
          </div>
          <p className="mt-3 text-2xl font-bold tracking-tight text-slate-900">
            {kpis.ptpCount}
          </p>
          <p className="mt-1 text-xs text-slate-500">Zero NBFC underwriting needed</p>
        </div>

        <button
          onClick={onOpenEscalations}
          className="rounded-2xl border border-rose-200 bg-rose-50/40 p-5 text-left shadow-sm transition hover:border-rose-300 hover:bg-rose-50"
        >
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium text-rose-700">Open Escalations</span>
            <div className="rounded-xl bg-rose-100 p-2 text-rose-600">
              <AlertTriangle className="h-4 w-4" />
            </div>
          </div>
          <p className="mt-3 text-2xl font-bold tracking-tight text-rose-700">
            {openEscalationsCount}
          </p>
          <p className="mt-1 text-xs font-medium text-rose-600">
            Click to review Principal queue →
          </p>
        </button>
      </div>

      {/* Filters & Table */}
      <div className="rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-col gap-3 border-b border-slate-100 p-5 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Pending Fee Accounts (Term 2)
            </h2>
            <p className="text-xs text-slate-500">
              Seeded from <code className="rounded bg-slate-100 px-1 py-0.5">seed_data.json</code> •{' '}
              Click <span className="font-medium text-indigo-600">Call with AI</span> to launch live voice demo
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search parent, student, class..."
                className="w-56 rounded-xl border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-xs text-slate-800 outline-none transition focus:border-indigo-400 focus:bg-white"
              />
            </div>

            <div className="flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-600">
              <Filter className="h-3.5 w-3.5 text-slate-400" />
              <select
                value={langFilter}
                onChange={(e) => setLangFilter(e.target.value)}
                className="bg-transparent font-medium text-slate-700 outline-none"
              >
                <option value="All">All Languages</option>
                <option value="hi">Hindi</option>
                <option value="hinglish">Hinglish</option>
                <option value="en">English</option>
              </select>
            </div>

            <select
              value={riskFilter}
              onChange={(e) => setRiskFilter(e.target.value)}
              className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-700 outline-none"
            >
              <option value="All">All Buckets</option>
              <option value="gentle">Gentle (1–7d)</option>
              <option value="negotiate">Negotiation (8–30d)</option>
              <option value="escalate">Escalation (30d+)</option>
            </select>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[820px] text-left text-sm">
            <thead className="bg-slate-50 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-5 py-3">Parent & Student</th>
                <th className="px-4 py-3">Amount Due</th>
                <th className="px-4 py-3">Overdue / Bucket</th>
                <th className="px-4 py-3">Language</th>
                <th className="px-4 py-3">On-Time Rate</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-5 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((s) => {
                const st = STATUS_META[s.status] || STATUS_META.pending;
                const rk = RISK_META[s.risk] || RISK_META.gentle;
                const onTimePct = Math.round((Number(s.past_on_time_rate) || 0.8) * 100);

                return (
                  <tr key={s.id} className="transition hover:bg-slate-50/70">
                    <td className="px-5 py-3.5">
                      <div className="flex items-center gap-3">
                        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-indigo-50 text-xs font-bold text-indigo-700">
                          {(s.parent_name || 'P')
                            .split(' ')
                            .map((n) => n[0])
                            .join('')
                            .slice(0, 2)}
                        </div>
                        <div>
                          <p className="font-semibold text-slate-900">{s.parent_name}</p>
                          <p className="text-xs text-slate-500">
                            {s.student_name} • {s.class_name} • {s.id}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3.5 font-semibold text-slate-900">
                      {formatINR(s.due)}
                    </td>
                    <td className="px-4 py-3.5">
                      <p className="text-xs font-medium text-slate-800">{s.days_overdue} days</p>
                      <span
                        className={`mt-1 inline-flex rounded-full px-2 py-0.5 text-[10px] font-semibold ${rk.cls}`}
                      >
                        {rk.label}
                      </span>
                    </td>
                    <td className="px-4 py-3.5">
                      <span className="inline-flex rounded-lg bg-slate-100 px-2 py-1 text-xs font-medium text-slate-700">
                        {LANG_LABELS[s.lang] || s.lang}
                      </span>
                    </td>
                    <td className="px-4 py-3.5">
                      <p className="text-xs font-semibold text-slate-700">{onTimePct}%</p>
                      <div className="mt-1 h-1.5 w-16 rounded-full bg-slate-100">
                        <div
                          className={`h-1.5 rounded-full ${
                            onTimePct >= 85 ? 'bg-emerald-500' : onTimePct >= 75 ? 'bg-amber-500' : 'bg-rose-500'
                          }`}
                          style={{ width: `${onTimePct}%` }}
                        />
                      </div>
                    </td>
                    <td className="px-4 py-3.5">
                      <span
                        className={`inline-flex rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${st.cls}`}
                      >
                        {st.label}
                      </span>
                      {s.ptp_date && (
                        <p className="mt-0.5 text-[10px] text-amber-600">PTP: {s.ptp_date}</p>
                      )}
                      {s.utr_claimed && (
                        <p className="mt-0.5 font-mono text-[10px] text-sky-600">
                          UTR: {s.utr_claimed}
                        </p>
                      )}
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      {s.opt_out ? (
                        <span className="inline-flex items-center gap-1 rounded-xl border border-zinc-200 bg-zinc-50 px-2.5 py-1.5 text-[11px] font-semibold text-zinc-500">
                          <Ban className="h-3.5 w-3.5" /> WA Only
                        </span>
                      ) : s.status === 'recovered' ? (
                        <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-600">
                          <CheckCircle2 className="h-3.5 w-3.5" /> Settled
                        </span>
                      ) : (
                        <button
                          onClick={() => onCallStudent(s)}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:bg-indigo-700"
                        >
                          <PhoneCall className="h-3.5 w-3.5" />
                          Call with AI
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {filtered.length === 0 && (
            <div className="p-10 text-center text-sm text-slate-500">
              No parent records match your filters.
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 rounded-b-2xl border-t border-slate-100 bg-slate-50 px-5 py-3 text-xs text-slate-500">
          <span className="flex items-center gap-1.5">
            <Sparkles className="h-3.5 w-3.5 text-indigo-500" />
            Showing {filtered.length} of {students.length} accounts • DPDP & RPV Turn-1 disclosure enforced
          </span>
          <span className="font-medium text-slate-600">STU-010 demonstrates TRAI opt-out block</span>
        </div>
      </div>
    </div>
  );
}
