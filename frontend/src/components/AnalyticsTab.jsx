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
import { TrendingUp, Calculator, ShieldCheck, IndianRupee } from 'lucide-react';
import { LANG_LABELS, WEEKLY_RECOVERY_TREND } from '../data/mockData';
import { formatINR } from '../services/api';

const PIE_COLORS = ['#4f46e5', '#10b981', '#f59e0b', '#0ea5e9'];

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
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm lg:col-span-7">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Weekly Fee Recovery: Manual Clerk vs. ShikshaSetu AI
              </h3>
              <p className="text-xs text-slate-500">
                Illustrative benchmark (₹ collected/day for ~920-student school)
              </p>
            </div>
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-700">
              <TrendingUp className="h-3.5 w-3.5" /> 3.1x faster cash-in
            </span>
          </div>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={WEEKLY_RECOVERY_TREND}>
                <defs>
                  <linearGradient id="feeSetuGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#4f46e5" stopOpacity={0.28} />
                    <stop offset="95%" stopColor="#4f46e5" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="day" tick={{ fontSize: 12, fill: '#64748b' }} />
                <YAxis
                  tickFormatter={(v) => `₹${v / 1000}k`}
                  tick={{ fontSize: 12, fill: '#64748b' }}
                />
                <Tooltip formatter={(val) => formatINR(val)} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Area
                  type="monotone"
                  dataKey="feeSetuAI"
                  name="ShikshaSetu AI"
                  stroke="#4f46e5"
                  strokeWidth={2.5}
                  fill="url(#feeSetuGrad)"
                />
                <Area
                  type="monotone"
                  dataKey="manualClerk"
                  name="Manual Clerk"
                  stroke="#94a3b8"
                  strokeWidth={2}
                  fillOpacity={0.08}
                  fill="#94a3b8"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm lg:col-span-5">
          <h3 className="text-sm font-bold text-slate-900">Preferred Language Split</h3>
          <p className="mb-3 text-xs text-slate-500">Live from /api/analytics</p>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={langData}
                  dataKey="value"
                  nameKey="name"
                  cx="50%"
                  cy="50%"
                  innerRadius={56}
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
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm lg:col-span-6">
          <h3 className="text-sm font-bold text-slate-900">Live Account Outcomes</h3>
          <p className="mb-4 text-xs text-slate-500">
            Updates dynamically as you run calls or reset demo
          </p>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={statusData} layout="vertical" margin={{ left: 20 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis type="number" allowDecimals={false} tick={{ fontSize: 12 }} />
                <YAxis
                  type="category"
                  dataKey="name"
                  width={115}
                  tick={{ fontSize: 11, fill: '#334155' }}
                />
                <Tooltip />
                <Bar dataKey="count" name="Students" fill="#10b981" radius={[0, 6, 6, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-2xl border border-indigo-200 bg-gradient-to-br from-slate-900 via-indigo-950 to-slate-900 p-6 text-white shadow-sm lg:col-span-6">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="rounded-xl bg-white/10 p-2">
                <Calculator className="h-4 w-4 text-emerald-300" />
              </div>
              <div>
                <h3 className="text-sm font-bold">School ROI Calculator</h3>
                <p className="text-[11px] text-indigo-200">
                  Telecaller vs. ShikshaSetu AI (Estimate)
                </p>
              </div>
            </div>
            <span className="rounded-full bg-emerald-500/20 px-2.5 py-0.5 text-[10px] font-semibold text-emerald-300">
              Live Slider
            </span>
          </div>

          <div className="mt-5">
            <div className="flex justify-between text-xs">
              <span className="text-indigo-200">School Strength</span>
              <span className="font-bold text-white">
                {totalStudents} students (~{latePayers} late payers/mo)
              </span>
            </div>
            <input
              type="range"
              min={300}
              max={2000}
              step={100}
              value={totalStudents}
              onChange={(e) => setTotalStudents(Number(e.target.value))}
              className="mt-2 w-full accent-emerald-400"
            />
          </div>

          <div className="mt-5 grid grid-cols-3 gap-3 text-center">
            <div className="rounded-xl bg-white/10 p-3">
              <p className="text-[10px] text-indigo-200">Human Telecaller</p>
              <p className="mt-1 text-sm font-bold text-rose-300">{formatINR(clerkCost)}/mo</p>
            </div>
            <div className="rounded-xl bg-white/10 p-3">
              <p className="text-[10px] text-indigo-200">ShikshaSetu AI</p>
              <p className="mt-1 text-sm font-bold text-emerald-300">{formatINR(aiPlanCost)}/mo</p>
            </div>
            <div className="rounded-xl border border-emerald-400/30 bg-emerald-500/20 p-3">
              <p className="text-[10px] text-emerald-200">Net Savings</p>
              <p className="mt-1 text-sm font-bold text-white">{formatINR(monthlySavings)}/mo</p>
            </div>
          </div>

          <div className="mt-4 flex items-center justify-between border-t border-white/10 pt-3 text-[11px] text-indigo-200">
            <span className="flex items-center gap-1">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
              No RBI lending license required
            </span>
            <span className="flex items-center gap-1 font-semibold text-white">
              <IndianRupee className="h-3 w-3" /> ~₹4.50/min COGS
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
