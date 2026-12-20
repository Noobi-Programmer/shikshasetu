import React, { useMemo, useState } from 'react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  BarChart,
  Bar,
  PieChart,
  Pie,
  Cell,
  Legend,
} from 'recharts';
import { TrendingUp, ShieldCheck } from 'lucide-react';
import { LANG_LABELS, WEEKLY_RECOVERY_TREND } from '../data/mockData';
import { formatINR } from '../services/api';

const PIE_COLORS = ['#0D9488', '#0F172A', '#F59E0B', '#64748B'];

export default function AnalyticsTab({ students, analytics }) {
  const [totalStudents, setTotalStudents] = useState(1000);

  const statusData = useMemo(() => {
    const counts = {};
    students.forEach((s) => {
      counts[s.status] = (counts[s.status] || 0) + 1;
    });
    return Object.entries(counts).map(([name, count]) => ({
      name: name.replace('_', ' '),
      count,
    }));
  }, [students]);

  const langData = useMemo(() => {
    const split = analytics?.lang_split || {};
    const entries = Object.entries(split);
    if (entries.length > 0) {
      return entries.map(([k, value]) => ({ name: LANG_LABELS[k] || k, value }));
    }
    const counts = {};
    students.forEach((s) => {
      const lbl = LANG_LABELS[s.lang] || s.lang;
      counts[lbl] = (counts[lbl] || 0) + 1;
    });
    return Object.entries(counts).map(([name, value]) => ({ name, value }));
  }, [students, analytics]);

  const latePayers = Math.round(totalStudents * 0.25);
  const clerkCost = totalStudents <= 1000 ? 28000 : 52000;
  const aiPlanCost = totalStudents <= 500 ? 4999 : 9999;
  const monthlySavings = clerkCost - aiPlanCost;

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-card lg:col-span-7">
          <div className="mb-5 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-display text-sm font-bold text-slate-900">
                Weekly Fee Recovery Velocity
              </h3>
              <p className="text-xs text-slate-500">
                Illustrative benchmark · Manual clerk vs. ShikshaSetu AI
              </p>
            </div>
            <span className="inline-flex items-center gap-1 rounded-full bg-teal-50 px-2.5 py-1 text-[11px] font-semibold text-teal-800">
              <TrendingUp className="h-3.5 w-3.5" /> 3.1× faster cash-in
            </span>
          </div>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={WEEKLY_RECOVERY_TREND}>
                <defs>
                  <linearGradient id="tealGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#0D9488" stopOpacity={0.22} />
                    <stop offset="95%" stopColor="#0D9488" stopOpacity={0.01} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis dataKey="day" tick={{ fontSize: 12, fill: '#64748B' }} axisLine={false} tickLine={false} />
                <YAxis
                  tickFormatter={(v) => `₹${v / 1000}k`}
                  tick={{ fontSize: 12, fill: '#64748B' }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip formatter={(val) => formatINR(val)} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Area
                  type="monotone"
                  dataKey="feeSetuAI"
                  name="ShikshaSetu AI"
                  stroke="#0D9488"
                  strokeWidth={2.5}
                  fill="url(#tealGrad)"
                />
                <Area
                  type="monotone"
                  dataKey="manualClerk"
                  name="Manual Clerk"
                  stroke="#94A3B8"
                  strokeWidth={1.75}
                  fill="transparent"
                  strokeDasharray="4 4"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-card lg:col-span-5">
          <h3 className="font-display text-sm font-bold text-slate-900">Language Distribution</h3>
          <p className="mb-3 text-xs text-slate-500">Live parent preferences from queue</p>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={langData}
                  dataKey="value"
                  nameKey="name"
                  cx="50%"
                  cy="50%"
                  innerRadius={58}
                  outerRadius={86}
                  paddingAngle={4}
                >
                  {langData.map((_, i) => (
                    <Cell key={i} fill={PIE_COLORS[i % PIE_COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 12 }} />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-card lg:col-span-6">
          <h3 className="font-display text-sm font-bold text-slate-900">Account Status Mix</h3>
          <p className="mb-4 text-xs text-slate-500">Live rollup across seeded & updated records</p>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={statusData} layout="vertical" margin={{ left: 16 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" horizontal={false} />
                <XAxis type="number" allowDecimals={false} tick={{ fontSize: 12, fill: '#64748B' }} axisLine={false} tickLine={false} />
                <YAxis
                  type="category"
                  dataKey="name"
                  width={110}
                  tick={{ fontSize: 11, fill: '#334155' }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip />
                <Bar dataKey="count" name="Parents" fill="#0F172A" radius={[0, 6, 6, 0]} barSize={18} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Minimal Executive ROI Card */}
        <div className="flex flex-col justify-between rounded-2xl bg-[#0B1120] p-6 text-white shadow-soft lg:col-span-6">
          <div>
            <div className="flex items-center justify-between">
              <p className="text-[11px] font-semibold uppercase tracking-widest text-teal-300">
                School ROI Estimator
              </p>
              <span className="rounded-full bg-white/10 px-2.5 py-0.5 text-[10px] font-medium text-slate-300">
                Interactive Estimate
              </span>
            </div>

            <div className="mt-5">
              <div className="flex items-baseline justify-between">
                <span className="text-xs text-slate-400">School Strength</span>
                <span className="font-sans text-sm font-semibold text-white tabular-nums">
                  {totalStudents} students{' '}
                  <span className="text-xs font-normal text-slate-400">
                    (~{latePayers} overdue/mo)
                  </span>
                </span>
              </div>
              <input
                type="range"
                min={300}
                max={2000}
                step={100}
                value={totalStudents}
                onChange={(e) => setTotalStudents(Number(e.target.value))}
                className="mt-3 w-full accent-teal-400"
              />
            </div>

            <div className="mt-6 grid grid-cols-3 gap-3">
              <div className="rounded-xl border border-white/10 bg-white/[0.04] p-3.5">
                <p className="text-[10px] uppercase tracking-wider text-slate-400">Telecaller</p>
                <p className="mt-1 font-sans text-base font-semibold text-slate-200 tabular-nums">
                  {formatINR(clerkCost)}
                </p>
                <p className="text-[10px] text-slate-500">per month</p>
              </div>
              <div className="rounded-xl border border-white/10 bg-white/[0.04] p-3.5">
                <p className="text-[10px] uppercase tracking-wider text-slate-400">ShikshaSetu</p>
                <p className="mt-1 font-sans text-base font-semibold text-teal-300 tabular-nums">
                  {formatINR(aiPlanCost)}
                </p>
                <p className="text-[10px] text-slate-500">per month</p>
              </div>
              <div className="rounded-xl border border-teal-400/30 bg-teal-500/15 p-3.5">
                <p className="text-[10px] uppercase tracking-wider text-teal-200">Saved</p>
                <p className="mt-1 font-sans text-base font-semibold text-white tabular-nums">
                  {formatINR(monthlySavings)}
                </p>
                <p className="text-[10px] text-teal-200/80">per month</p>
              </div>
            </div>
          </div>

          <div className="mt-6 flex items-center justify-between border-t border-white/10 pt-3.5 text-[11px] text-slate-400">
            <span className="flex items-center gap-1.5">
              <ShieldCheck className="h-3.5 w-3.5 text-teal-400" />
              Zero NBFC underwriting or RBI lending license
            </span>
            <span className="font-sans font-semibold text-white tabular-nums">~₹4.50/min COGS</span>
          </div>
        </div>
      </div>
    </div>
  );
}
