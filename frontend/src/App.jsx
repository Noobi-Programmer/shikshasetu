import React, { useCallback, useEffect, useState } from 'react';
import {
  LayoutDashboard,
  PhoneCall,
  AlertTriangle,
  BarChart3,
  ShieldCheck,
  Clock,
  RotateCcw,
  Menu,
  X,
  AudioLines,
  ArrowUpRight,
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
  resolveEscalation,
} from './services/api';
import OverviewTab from './components/OverviewTab';
import VoiceSimulatorTab from './components/VoiceSimulatorTab';
import EscalationTab from './components/EscalationTab';
import AnalyticsTab from './components/AnalyticsTab';

const TAB_TITLES = {
  overview: {
    title: 'Fee Recovery Overview',
    subtitle: 'Prioritized parent accounts across Hindi, Hinglish, and English.',
  },
  voice: {
    title: 'Live Voice Studio',
    subtitle: 'Empathetic AI calls with Turn-1 RPV disclosure and live WhatsApp UPI.',
  },
  escalations: {
    title: 'Principal Escalations',
    subtitle: 'Distress & fee-dispute cases paused automatically for human review.',
  },
  analytics: {
    title: 'Analytics & Unit Economics',
    subtitle: 'Real-time recovery velocity, language mix, and telecaller cost savings.',
  },
};

export default function App() {
  const [activeTab, setActiveTab] = useState('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [students, setStudents] = useState(FALLBACK_STUDENTS);
  const [escalations, setEscalations] = useState(FALLBACK_ESCALATIONS);
  const [analytics, setAnalytics] = useState(null);
  const [activeStudentId, setActiveStudentId] = useState('STU-001');
  const [simulatedHour, setSimulatedHour] = useState(11);
  const [backendOnline, setBackendOnline] = useState(false);
  const [providerLabel, setProviderLabel] = useState('Local Demo');
  const [resetting, setResetting] = useState(false);
  const [toast, setToast] = useState(null);

  const showToast = useCallback((message) => {
    setToast(message);
    setTimeout(() => setToast(null), 3200);
  }, []);

  const loadAll = useCallback(async () => {
    try {
      await getHealth();
      setBackendOnline(true);
      setProviderLabel('Live API');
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
      setProviderLabel('Local Demo');
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleCallStudent = (student) => {
    setActiveStudentId(student.id);
    setActiveTab('voice');
    setMobileMenuOpen(false);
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
          return prev.map((e) => (e.id === exists.id ? { ...e, reason, summary } : e));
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

  const handleResolveEscalation = async (
    escId,
    studentId,
    { status, ptp_date, opt_out, resolution_note, toast: toastMsg }
  ) => {
    const note = resolution_note || `Marked ${status.replace('_', ' ')}${ptp_date ? ` (${ptp_date})` : ''}`;
    if (backendOnline) {
      try {
        await resolveEscalation(escId, {
          status: 'resolved',
          resolution_note: note,
        });
        await loadAll();
        if (toastMsg) showToast(toastMsg);
        return;
      } catch {
        // fall through to optimistic local update
      }
    }
    setEscalations((prev) =>
      prev.map((e) => (e.id === escId ? { ...e, status: 'resolved', summary: `${e.summary} • Resolution: ${note}` } : e))
    );
    setStudents((prev) =>
      prev.map((s) =>
        s.id === studentId
          ? {
              ...s,
              status,
              ptp_date: ptp_date || s.ptp_date,
              opt_out: opt_out ? true : s.opt_out,
            }
          : s
      )
    );
    if (toastMsg) showToast(toastMsg);
  };

  const openEscCount = escalations.filter((e) => e.status === 'open').length;
  const withinWindow = simulatedHour >= 8 && simulatedHour < 19;
  const currentMeta = TAB_TITLES[activeTab];

  const navItems = [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard },
    { id: 'voice', label: 'Voice Studio', icon: PhoneCall, liveDot: true },
    { id: 'escalations', label: 'Escalations', icon: AlertTriangle, badge: openEscCount },
    { id: 'analytics', label: 'Analytics & ROI', icon: BarChart3 },
  ];

  const SidebarContent = () => (
    <div className="flex h-full flex-col justify-between bg-[#0B1120] px-4 py-6 text-slate-300">
      <div>
        {/* Brand */}
        <div className="flex items-center gap-3 px-2">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-teal-500 text-[#042F2E] shadow-lg shadow-teal-500/20">
            <AudioLines className="h-5 w-5" strokeWidth={2.4} />
          </div>
          <div>
            <p className="font-display text-sm font-extrabold tracking-tight text-white">
              ShikshaSetu
            </p>
            <p className="text-[11px] font-medium text-teal-300/80">Voice AI Studio</p>
          </div>
        </div>

        {/* Workspace Pill */}
        <div className="mt-6 rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2.5">
          <p className="text-[10px] font-semibold uppercase tracking-widest text-slate-400">
            Institution
          </p>
          <p className="mt-0.5 truncate text-xs font-semibold text-white">
            {SCHOOL_INFO.name}
          </p>
          <p className="text-[11px] text-slate-400">{SCHOOL_INFO.city}</p>
        </div>

        {/* Nav */}
        <nav className="mt-7 space-y-1">
          <p className="mb-2 px-2 text-[10px] font-semibold uppercase tracking-widest text-slate-500">
            Workspace
          </p>
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => {
                  setActiveTab(item.id);
                  setMobileMenuOpen(false);
                }}
                className={`group flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-left text-[13px] font-medium transition ${
                  active
                    ? 'bg-teal-500/15 text-teal-200 ring-1 ring-inset ring-teal-400/25'
                    : 'text-slate-400 hover:bg-white/[0.05] hover:text-white'
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <Icon
                    className={`h-4 w-4 ${active ? 'text-teal-300' : 'text-slate-500 group-hover:text-slate-300'}`}
                  />
                  {item.label}
                </span>
                {item.badge > 0 ? (
                  <span className="rounded-md bg-rose-500/20 px-1.5 py-0.5 text-[10px] font-bold text-rose-300 ring-1 ring-inset ring-rose-400/25">
                    {item.badge}
                  </span>
                ) : item.liveDot ? (
                  <span className="h-1.5 w-1.5 rounded-full bg-teal-400 animate-subtle-pulse" />
                ) : null}
              </button>
            );
          })}
        </nav>
      </div>

      {/* Bottom Compliance & Engine Status */}
      <div className="space-y-3">
        <div className="rounded-xl border border-white/10 bg-white/[0.04] p-3.5">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-1.5 text-[11px] font-semibold text-white">
              <ShieldCheck className="h-3.5 w-3.5 text-teal-400" />
              Compliance Active
            </span>
            <span
              className={`h-2 w-2 rounded-full ${withinWindow ? 'bg-emerald-400' : 'bg-rose-400'}`}
            />
          </div>
          <p className="mt-1.5 text-[11px] leading-relaxed text-slate-400">
            DPDP consent verified. Turn-1 AI disclosure & RPV enforced before quoting dues.
          </p>
          <div className="mt-2.5 flex items-center justify-between border-t border-white/10 pt-2 text-[10px]">
            <span className="text-slate-500">Engine</span>
            <span className="font-mono font-semibold text-teal-300">
              {providerLabel}
            </span>
          </div>
        </div>

        <button
          onClick={handleResetDemo}
          disabled={resetting}
          className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.03] py-2 text-xs font-medium text-slate-300 transition hover:bg-white/[0.08] hover:text-white disabled:opacity-50"
        >
          <RotateCcw className={`h-3.5 w-3.5 ${resetting ? 'animate-spin' : ''}`} />
          Reset Demo Data
        </button>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-[#F6F7F9]">
      {/* Desktop Sidebar */}
      <aside className="hidden w-64 shrink-0 lg:fixed lg:inset-y-0 lg:flex lg:flex-col">
        <SidebarContent />
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="relative flex w-64 max-w-full flex-1 flex-col">
            <button
              onClick={() => setMobileMenuOpen(false)}
              className="absolute right-3 top-4 z-10 rounded-lg bg-white/10 p-1.5 text-white"
            >
              <X className="h-4 w-4" />
            </button>
            <SidebarContent />
          </div>
        </div>
      )}

      {/* Main Content */}
      <div className="flex flex-1 flex-col lg:pl-64">
        {/* Clean Top Bar */}
        <header className="sticky top-0 z-20 border-b border-slate-200/80 bg-[#F6F7F9]/90 backdrop-blur-md">
          <div className="mx-auto flex max-w-[1320px] items-center justify-between gap-4 px-5 py-4 sm:px-8">
            <div className="flex items-center gap-3">
              <button
                onClick={() => setMobileMenuOpen(true)}
                className="rounded-lg border border-slate-200 bg-white p-2 text-slate-600 lg:hidden"
              >
                <Menu className="h-4 w-4" />
              </button>
              <div>
                <h1 className="font-display text-lg font-bold tracking-tight text-slate-900 sm:text-xl">
                  {currentMeta.title}
                </h1>
                <p className="hidden text-xs text-slate-500 sm:block">
                  {currentMeta.subtitle}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2.5">
              {/* Simulated IST Hour Toggle */}
              <button
                onClick={() => setSimulatedHour((h) => (h === 11 ? 21 : 11))}
                className={`flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[11px] font-semibold transition ${
                  withinWindow
                    ? 'border-emerald-200/80 bg-white text-emerald-700 hover:bg-emerald-50'
                    : 'border-rose-200 bg-rose-50 text-rose-700'
                }`}
                title="Click to test RBI 8:00 AM–7:00 PM IST calling-window block"
              >
                <Clock className="h-3.5 w-3.5" />
                <span className="tabular-nums">
                  {String(simulatedHour).padStart(2, '0')}:00 IST
                </span>
                <span
                  className={`hidden rounded-full px-1.5 py-0.5 text-[9px] font-bold uppercase sm:inline ${
                    withinWindow
                      ? 'bg-emerald-100 text-emerald-800'
                      : 'bg-rose-200 text-rose-800'
                  }`}
                >
                  {withinWindow ? 'Open' : 'Blocked'}
                </span>
              </button>

              {activeTab !== 'voice' && (
                <button
                  onClick={() => setActiveTab('voice')}
                  className="hidden items-center gap-1.5 rounded-full bg-slate-900 px-3.5 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:bg-teal-700 sm:inline-flex"
                >
                  Start Demo Call
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>
        </header>

        {/* Page Container */}
        <main className="mx-auto w-full max-w-[1320px] flex-1 px-5 py-6 sm:px-8">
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
      </div>

      {toast && (
        <div className="fixed bottom-5 right-5 z-50 rounded-xl border border-slate-800 bg-[#0B1120] px-4 py-2.5 text-xs font-medium text-white shadow-soft">
          {toast}
        </div>
      )}
    </div>
  );
}
