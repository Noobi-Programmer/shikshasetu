import React, { useCallback, useEffect, useState } from 'react';
import {
  LayoutDashboard,
  PhoneCall,
  AlertTriangle,
  BarChart3,
  ShieldCheck,
  GraduationCap,
  Clock,
  Sparkles,
  RotateCcw,
} from 'lucide-react';
import {
  FALLBACK_ESCALATIONS,
  FALLBACK_STUDENTS,
  SCHOOL_INFO,
} from './data/mockData';
import {
  getAnalytics,
  getEscalations,
  getHealth,
  getStudents,
  resetDemoDatabase,
} from './services/api';
import OverviewTab from './components/OverviewTab';
import VoiceSimulatorTab from './components/VoiceSimulatorTab';
import EscalationTab from './components/EscalationTab';
import AnalyticsTab from './components/AnalyticsTab';

export default function App() {
  const [activeTab, setActiveTab] = useState('overview');
  const [students, setStudents] = useState(FALLBACK_STUDENTS);
  const [escalations, setEscalations] = useState(FALLBACK_ESCALATIONS);
  const [analytics, setAnalytics] = useState(null);
  const [activeStudentId, setActiveStudentId] = useState('STU-001');
  const [simulatedHour, setSimulatedHour] = useState(11);
  const [backendOnline, setBackendOnline] = useState(false);
  const [providerLabel, setProviderLabel] = useState('offline-demo');
  const [resetting, setResetting] = useState(false);

  const loadAll = useCallback(async () => {
    try {
      const health = await getHealth();
      setBackendOnline(true);
      setProviderLabel(health.ai_provider || health.provider || 'fallback');
      const [sRes, eRes, aRes] = await Promise.all([
        getStudents(),
        getEscalations(),
        getAnalytics(),
      ]);
      if (sRes?.students) setStudents(sRes.students);
      if (eRes?.escalations) setEscalations(eRes.escalations);
      if (aRes) setAnalytics(aRes);
    } catch {
      setBackendOnline(false);
      setProviderLabel('offline-demo');
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleCallStudent = (student) => {
    setActiveStudentId(student.id);
    setActiveTab('voice');
  };

  const handleResetDemo = async () => {
    setResetting(true);
    try {
      if (backendOnline) {
        await resetDemoDatabase();
        await loadAll();
      } else {
        setStudents(FALLBACK_STUDENTS);
        setEscalations(FALLBACK_ESCALATIONS);
        setAnalytics(null);
      }
    } catch {
      setStudents(FALLBACK_STUDENTS);
      setEscalations(FALLBACK_ESCALATIONS);
    } finally {
      setResetting(false);
    }
  };

  const handleOfflineUpdate = (studentId, res, utterance) => {
    setStudents((prev) =>
      prev.map((s) => {
        if (s.id !== studentId) return s;
        const statusMap = {
          ptp: 'ptp_scheduled',
          already_paid: 'verifying_utr',
          distress: 'escalated',
          dispute: 'escalated',
          upi_request: 'link_sent',
          opt_out: 'opted_out',
          recovered: 'recovered',
        };
        return {
          ...s,
          status: statusMap[res.intent] || s.status,
          opt_out: res.intent === 'opt_out' ? true : s.opt_out,
          ptp_date: res.ptp_date || s.ptp_date,
          utr_claimed: res.utr_number || s.utr_claimed,
        };
      })
    );

    if (res.escalate_to_principal || res.distress_flag || res.intent === 'dispute') {
      const stu = students.find((x) => x.id === studentId);
      if (!stu) return;
      const reason = res.distress_flag || res.intent === 'distress' ? 'distress' : 'dispute';
      setEscalations((prev) => {
        const exists = prev.find((e) => e.student_id === studentId && e.status === 'open');
        const summary = `Parent reported: "${utterance.slice(0, 140)}"`;
        if (exists) {
          return prev.map((e) =>
            e.id === exists.id ? { ...e, reason, summary } : e
          );
        }
        return [
          {
            id: `ESC-${Date.now()}`,
            student_id: stu.id,
            student_name: stu.student_name,
            parent_name: stu.parent_name,
            class_name: stu.class_name,
            phone: stu.phone,
            due: stu.due,
            reason,
            summary,
            status: 'open',
          },
          ...prev,
        ];
      });
    }
  };

  const handleResolveEscalation = (escId, studentId, { status, ptp_date }) => {
    setEscalations((prev) =>
      prev.map((e) => (e.id === escId ? { ...e, status: 'resolved' } : e))
    );
    setStudents((prev) =>
      prev.map((s) =>
        s.id === studentId
          ? { ...s, status, ptp_date: ptp_date || s.ptp_date }
          : s
      )
    );
  };

  const openEscCount = escalations.filter((e) => e.status === 'open').length;
  const withinWindow = simulatedHour >= 8 && simulatedHour < 19;

  const navItems = [
    { id: 'overview', label: 'Pending Fees', icon: LayoutDashboard },
    { id: 'voice', label: 'Live Voice AI', icon: PhoneCall, highlight: true },
    { id: 'escalations', label: 'Escalation Queue', icon: AlertTriangle, badge: openEscCount },
    { id: 'analytics', label: 'Analytics & ROI', icon: BarChart3 },
  ];

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-sm">
              <GraduationCap className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-base font-extrabold tracking-tight text-slate-900">
                  ShikshaSetu <span className="text-indigo-600">Voice</span>
                </span>
                <span className="hidden items-center gap-1 rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] font-bold uppercase text-indigo-700 sm:inline-flex">
                  <Sparkles className="h-2.5 w-2.5" /> {providerLabel}
                </span>
              </div>
              <p className="text-[11px] text-slate-500">
                {SCHOOL_INFO.name} • {SCHOOL_INFO.city}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Simulated IST Hour Compliance Toggle */}
            <button
              onClick={() => setSimulatedHour((h) => (h === 11 ? 21 : 11))}
              className={`flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[11px] font-semibold transition ${
                withinWindow
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                  : 'border-rose-200 bg-rose-50 text-rose-700'
              }`}
              title="Toggle simulated IST hour to demo RBI 8 AM–7 PM calling window block"
            >
              <Clock className="h-3.5 w-3.5" />
              {String(simulatedHour).padStart(2, '0')}:00 IST ({withinWindow ? 'Allowed' : 'Blocked'})
            </button>

            <span className="hidden items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50/70 px-3 py-1.5 text-[11px] font-medium text-emerald-800 lg:flex">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
              DPDP & RPV Guardrails ON
            </span>

            <button
              onClick={handleResetDemo}
              disabled={resetting}
              className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-white px-3 py-1.5 text-[11px] font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-50"
            >
              <RotateCcw className={`h-3.5 w-3.5 ${resetting ? 'animate-spin' : ''}`} />
              Reset Demo
            </button>
          </div>
        </div>

        <div className="mx-auto flex max-w-7xl gap-1 overflow-x-auto px-4 sm:px-6">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setActiveTab(item.id)}
                className={`relative flex shrink-0 items-center gap-2 border-b-2 px-4 py-2.5 text-xs font-semibold transition ${
                  active
                    ? 'border-indigo-600 text-indigo-700'
                    : 'border-transparent text-slate-500 hover:border-slate-300 hover:text-slate-800'
                }`}
              >
                <Icon className="h-4 w-4" />
                {item.label}
                {item.badge > 0 && (
                  <span className="ml-0.5 rounded-full bg-rose-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
                    {item.badge}
                  </span>
                )}
                {item.highlight && !active && (
                  <span className="h-2 w-2 rounded-full bg-emerald-500" />
                )}
              </button>
            );
          })}
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
        {activeTab === 'overview' && (
          <OverviewTab
            students={students}
            analytics={analytics}
            openEscalationsCount={openEscCount}
            onCallStudent={handleCallStudent}
            onOpenEscalations={() => setActiveTab('escalations')}
          />
        )}

        {activeTab === 'voice' && (
          <VoiceSimulatorTab
            students={students}
            activeStudentId={activeStudentId}
            simulatedHour={simulatedHour}
            backendOnline={backendOnline}
            onSelectStudent={setActiveStudentId}
            onAfterTurn={loadAll}
            onOfflineUpdate={handleOfflineUpdate}
          />
        )}

        {activeTab === 'escalations' && (
          <EscalationTab
            escalations={escalations}
            students={students}
            onResolveStudent={handleResolveEscalation}
            onCallStudent={handleCallStudent}
          />
        )}

        {activeTab === 'analytics' && (
          <AnalyticsTab students={students} analytics={analytics} />
        )}
      </main>

      <footer className="mt-8 border-t border-slate-200 bg-white py-4">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-2 px-4 text-[11px] text-slate-500 sm:flex-row sm:px-6">
          <span>
            <strong>ShikshaSetu Voice</strong> — Empathetic Vernacular Voice AI for School Fee Recovery
          </span>
          <span>
            {backendOnline
              ? 'Connected to FastAPI backend (/api/*)'
              : 'Offline Smart Demo Mode (start backend on :8000 for live DB persistence)'}
          </span>
        </div>
      </footer>
    </div>
  );
}
