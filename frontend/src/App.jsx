import { useEffect, useRef, useState } from "react";
import {
  PhoneCall,
  Mic,
  Send,
  ShieldCheck,
  AlertTriangle,
  MessageCircle,
  CheckCircle2,
  Clock,
  RotateCcw,
  Ban,
  SlidersHorizontal,
  FileSpreadsheet,
  Upload,
  Download,
  TrendingUp,
  Lock,
} from "lucide-react";

const QUICK_SCENARIOS = [
  { label: "Agle Friday de dunga, link bhej do", text: "Agle Friday de dunga, link bhej do" },
  { label: "Hospital mein kharcha ho gaya", text: "Abhi hospital mein kharcha ho gaya hai, thoda samay chahiye" },
  { label: "Maine toh UPI kar diya tha", text: "Maine toh UPI kar diya tha, receipt check karo" },
];

const SAMPLE_TALLY_BATCH = [
  {
    student_name: "Riya Verma",
    parent_name: "Pankaj Verma",
    class_name: "Class 6A",
    phone: "+91-9826011001",
    due: 2400,
    days_overdue: 5,
    lang: "hi",
    past_on_time_rate: 0.90,
  },
  {
    student_name: "Devansh Jain",
    parent_name: "Nitin Jain",
    class_name: "Class 9C",
    phone: "+91-9826011002",
    due: 3500,
    days_overdue: 19,
    lang: "hinglish",
    past_on_time_rate: 0.75,
  },
  {
    student_name: "Aisha Siddiqui",
    parent_name: "Tariq Siddiqui",
    class_name: "NEET Batch B",
    phone: "+91-9826011003",
    due: 5200,
    days_overdue: 38,
    lang: "hi",
    past_on_time_rate: 0.82,
  },
];

const TIER_BADGE = {
  gentle: "bg-emerald-100 text-emerald-800",
  negotiate: "bg-amber-100 text-amber-800",
  escalate: "bg-rose-100 text-rose-800",
};

export default function App() {
  const [activeTab, setActiveTab] = useState("desk");
  const [students, setStudents] = useState([]);
  const [escalations, setEscalations] = useState([]);
  const [callLogs, setCallLogs] = useState([]);
  const [analytics, setAnalytics] = useState(null);
  const [policy, setPolicy] = useState(null);
  const [policySaved, setPolicySaved] = useState(false);

  const [selected, setSelected] = useState(null);
  const [simulatedHour, setSimulatedHour] = useState(11);
  const [compliance, setCompliance] = useState(null);
  const [utterance, setUtterance] = useState("");
  const [transcript, setTranscript] = useState([]);
  const [lastResult, setLastResult] = useState(null);
  const [listening, setListening] = useState(false);
  const [loading, setLoading] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [importing, setImporting] = useState(false);
  const [importMsg, setImportMsg] = useState("");
  const fileInputRef = useRef(null);

  // ROI Calculator State
  const [roiView, setRoiView] = useState("school");
  const [totalStudentsSlider, setTotalStudentsSlider] = useState(900);
  const [latePctSlider, setLatePctSlider] = useState(28);

  const loadData = async (keepSelectedId = null) => {
    try {
      const [sRes, eRes, aRes, cRes, pRes] = await Promise.all([
        fetch("/api/students"),
        fetch("/api/escalations"),
        fetch("/api/analytics"),
        fetch("/api/call-logs"),
        fetch("/api/policy"),
      ]);
      const [sJson, eJson, aJson, cJson, pJson] = await Promise.all([
        sRes.json(),
        eRes.json(),
        aRes.json(),
        cRes.json(),
        pRes.json(),
      ]);
      if (sJson.ok) {
        setStudents(sJson.students);
        const targetId = keepSelectedId ?? selected?.id;
        const found = targetId
          ? sJson.students.find((s) => s.id === targetId)
          : sJson.students[0];
        if (found) setSelected(found);
      }
      if (eJson.ok) setEscalations(eJson.escalations);
      if (aJson.ok) setAnalytics(aJson);
      if (cJson.ok) setCallLogs(cJson.logs);
      if (pJson.ok) setPolicy(pJson.policy);
    } catch (err) {
      console.error("Failed to fetch data:", err);
    }
  };

  const checkCompliance = async (studentId, hour) => {
    if (!studentId) return;
    try {
      const res = await fetch(
        `/api/compliance/check?student_id=${encodeURIComponent(studentId)}&simulated_hour=${hour}`
      );
      const data = await res.json();
      if (data.ok) setCompliance(data);
    } catch (err) {
      console.error("Compliance check failed:", err);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  useEffect(() => {
    if (selected?.id) {
      checkCompliance(selected.id, simulatedHour);
    }
  }, [selected?.id, simulatedHour, policy?.calling_window_start, policy?.calling_window_end]);

  const speak = (text, audioBase64 = null, lang = "hi") => {
    if (audioBase64) {
      try {
        const audio = new Audio(`data:audio/wav;base64,${audioBase64}`);
        audio.play().catch(() => {});
        return;
      } catch {
        // fall through to browser TTS
      }
    }
    if (!("speechSynthesis" in window)) return;
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = lang === "en" ? "en-IN" : "hi-IN";
    utter.rate = 0.96;
    window.speechSynthesis.speak(utter);
  };

  const callBlocked = compliance && !compliance.allowed;

  const sendTurn = async (textToSend) => {
    const clean = (textToSend ?? utterance).trim();
    if (!clean || !selected || callBlocked) return;
    setLoading(true);
    setUtterance("");
    const turnNumber = transcript.filter((m) => m.role === "parent").length + 1;
    setTranscript((prev) => [...prev, { role: "parent", text: clean }]);

    try {
      const res = await fetch("/api/voice-turn", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          student_id: selected.id,
          utterance: clean,
          language: selected.lang,
          turn_number: turnNumber,
        }),
      });
      const data = await res.json();
      if (data.ok) {
        setLastResult(data);
        setTranscript((prev) => [
          ...prev,
          { role: "ai", text: data.reply_text, intent: data.intent, engine: data.engine },
        ]);
        speak(data.reply_text, data.audio_base64, selected.lang);
        await loadData(selected.id);
      } else {
        setTranscript((prev) => [
          ...prev,
          { role: "ai", text: data.detail || "Call blocked by compliance guardrails.", intent: "blocked" },
        ]);
      }
    } finally {
      setLoading(false);
    }
  };

  const startMic = () => {
    if (callBlocked) return;
    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRec) {
      alert("Browser speech recognition unavailable. Use the quick scenario chips or text box.");
      return;
    }
    const rec = new SpeechRec();
    rec.lang = selected?.lang === "en" ? "en-IN" : "hi-IN";
    rec.interimResults = false;
    rec.onstart = () => setListening(true);
    rec.onend = () => setListening(false);
    rec.onresult = (event) => {
      const spoken = event.results[0][0].transcript;
      sendTurn(spoken);
    };
    rec.start();
  };

  const handleResetDemo = async () => {
    setResetting(true);
    setImportMsg("");
    try {
      await fetch("/api/demo/reset", { method: "POST" });
      setTranscript([]);
      setLastResult(null);
      setSimulatedHour(11);
      await loadData("STU-001");
    } finally {
      setResetting(false);
    }
  };

  const handleSavePolicy = async (nextPolicy) => {
    setPolicy(nextPolicy);
    setPolicySaved(false);
    try {
      const res = await fetch("/api/policy", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(nextPolicy),
      });
      const data = await res.json();
      if (data.ok) {
        setPolicy(data.policy);
        setPolicySaved(true);
        setTimeout(() => setPolicySaved(false), 2000);
      }
    } catch (err) {
      console.error("Policy update failed:", err);
    }
  };

  const handleSampleTallyImport = async () => {
    setImporting(true);
    setImportMsg("");
    try {
      const res = await fetch("/api/students/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ students: SAMPLE_TALLY_BATCH }),
      });
      const data = await res.json();
      if (data.ok) {
        setImportMsg(`Imported ${data.imported_count} students from Tally batch & auto-bucketed risk tiers.`);
        await loadData(selected?.id);
      }
    } finally {
      setImporting(false);
    }
  };

  const handleCsvUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImporting(true);
    setImportMsg("");
    try {
      const formData = new FormData();
      formData.append("file", file);
      const res = await fetch("/api/students/import", {
        method: "POST",
        body: formData,
      });
      const data = await res.json();
      if (data.ok) {
        setImportMsg(`Imported ${data.imported_count} rows from ${file.name}.`);
        await loadData(selected?.id);
      } else {
        setImportMsg(data.detail || "CSV import failed.");
      }
    } finally {
      setImporting(false);
      e.target.value = "";
    }
  };

  const exportAuditJson = () => {
    const blob = new Blob([JSON.stringify(callLogs, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "shikshasetu-compliance-audit.json";
    a.click();
    URL.revokeObjectURL(url);
  };

  // ROI Calculations
  const latePayers = Math.round((totalStudentsSlider * latePctSlider) / 100);
  const feeSetuPlanCost = totalStudentsSlider <= 500 ? 4999 : 9999;
  const feeSetuPlanName = totalStudentsSlider <= 500 ? "Starter (₹4,999/mo)" : "Growth (₹9,999/mo)";
  const humanClerkCost = 30000;
  const monthlySavings = humanClerkCost - feeSetuPlanCost;
  const workingCapitalUnlocked = Math.round(latePayers * 2800 * 0.45);

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="bg-indigo-950 text-white px-6 py-4 shadow">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold tracking-tight">
              ShikshaSetu Voice <span className="text-indigo-300 font-normal">| FeeSetu AI</span>
            </h1>
            <p className="text-xs text-indigo-200">
              "Har Parent Se Samvad, Samay Par Fees" — Empathetic Vernacular Voice AI
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-2 text-xs bg-indigo-900/70 px-3 py-1.5 rounded-full border border-indigo-700">
              <ShieldCheck className="w-4 h-4 text-emerald-400" />
              <span>RBI 08:00–19:00 IST • RPV + AI Disclosure • DPDP</span>
            </div>
            <button
              onClick={handleResetDemo}
              disabled={resetting}
              className="flex items-center gap-1.5 text-xs bg-white/10 hover:bg-white/20 text-white px-3 py-1.5 rounded-full border border-indigo-600 transition"
            >
              <RotateCcw className={`w-3.5 h-3.5 ${resetting ? "animate-spin" : ""}`} />
              <span>Reset Demo</span>
            </button>
          </div>
        </div>
        <div className="max-w-7xl mx-auto mt-3 flex flex-wrap gap-2">
          <TabBtn active={activeTab === "desk"} onClick={() => setActiveTab("desk")} icon={<PhoneCall className="w-3.5 h-3.5" />} label="Live Desk & Voice" />
          <TabBtn active={activeTab === "policy"} onClick={() => setActiveTab("policy")} icon={<SlidersHorizontal className="w-3.5 h-3.5" />} label="School Policy Rules" />
          <TabBtn active={activeTab === "audit"} onClick={() => setActiveTab("audit")} icon={<Lock className="w-3.5 h-3.5" />} label={`Audit Vault (${callLogs.length})`} />
          <TabBtn active={activeTab === "roi"} onClick={() => setActiveTab("roi")} icon={<TrendingUp className="w-3.5 h-3.5" />} label="ROI & Economics" />
        </div>
      </header>

      <main className="max-w-7xl mx-auto p-6 space-y-6">
        {activeTab === "desk" && (
          <>
            <section className="grid grid-cols-2 md:grid-cols-4 gap-4">
              <StatCard
                label={`Total Due (${analytics?.total_students ?? students.length} Students)`}
                value={`₹${(analytics?.total_due ?? 0).toLocaleString("en-IN")}`}
                icon={<Clock className="w-5 h-5 text-amber-600" />}
              />
              <StatCard
                label="PTP Committed"
                value={`₹${(analytics?.ptp_committed ?? 0).toLocaleString("en-IN")}`}
                icon={<CheckCircle2 className="w-5 h-5 text-emerald-600" />}
              />
              <StatCard
                label="Open Escalations"
                value={analytics?.open_escalations ?? escalations.length}
                icon={<AlertTriangle className="w-5 h-5 text-rose-600" />}
              />
              <StatCard
                label="Opt-Outs (WhatsApp-Only)"
                value={analytics?.opt_outs ?? 0}
                icon={<Ban className="w-5 h-5 text-slate-600" />}
              />
            </section>

            <div className="grid lg:grid-cols-3 gap-6">
              {/* Pending Fees Table + CSV/Tally Import */}
              <section className="lg:col-span-2 bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
                <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="font-semibold text-slate-800">Pending Fee Queue</h2>
                    <span className="text-xs text-slate-500">
                      Zero-IT onboarding • Auto-buckets: 1–7d gentle, 8–30d negotiate, 31d+ escalate
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept=".csv"
                      onChange={handleCsvUpload}
                      className="hidden"
                    />
                    <button
                      onClick={() => fileInputRef.current?.click()}
                      disabled={importing}
                      className="inline-flex items-center gap-1.5 text-xs bg-slate-100 hover:bg-slate-200 text-slate-800 px-3 py-1.5 rounded-lg border border-slate-300 font-medium"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      <span>Import CSV / Tally Export</span>
                    </button>
                    <button
                      onClick={handleSampleTallyImport}
                      disabled={importing}
                      className="inline-flex items-center gap-1.5 text-xs bg-indigo-600 hover:bg-indigo-700 text-white px-3 py-1.5 rounded-lg font-medium"
                    >
                      <FileSpreadsheet className="w-3.5 h-3.5" />
                      <span>Load Sample Tally Batch (+3)</span>
                    </button>
                  </div>
                </div>
                {importMsg && (
                  <div className="px-4 py-2 bg-emerald-50 border-b border-emerald-200 text-emerald-800 text-xs font-medium">
                    {importMsg}
                  </div>
                )}
                <div className="overflow-x-auto">
                  <table className="w-full text-sm text-left">
                    <thead className="bg-slate-50 text-slate-600 text-xs uppercase">
                      <tr>
                        <th className="px-4 py-2">ID / Student / Parent</th>
                        <th className="px-4 py-2">Due</th>
                        <th className="px-4 py-2">Overdue</th>
                        <th className="px-4 py-2">Lang</th>
                        <th className="px-4 py-2">Tier</th>
                        <th className="px-4 py-2">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {students.map((s) => (
                        <tr
                          key={s.id}
                          onClick={() => {
                            setSelected(s);
                            setTranscript([]);
                            setLastResult(null);
                          }}
                          className={`cursor-pointer hover:bg-indigo-50/60 transition ${
                            selected?.id === s.id ? "bg-indigo-50" : ""
                          }`}
                        >
                          <td className="px-4 py-2.5">
                            <div className="font-medium text-slate-900">
                              <span className="text-xs text-indigo-600 font-mono mr-1.5">{s.id}</span>
                              {s.student_name}
                              {Boolean(s.opt_out) && (
                                <span className="ml-2 text-[10px] bg-slate-200 text-slate-700 px-1.5 py-0.5 rounded font-semibold uppercase">
                                  Opt-Out
                                </span>
                              )}
                            </div>
                            <div className="text-xs text-slate-500">
                              {s.parent_name} • {s.class_name} • On-time {Math.round((s.past_on_time_rate ?? 0.8) * 100)}%
                            </div>
                          </td>
                          <td className="px-4 py-2.5 font-semibold">₹{s.due}</td>
                          <td className="px-4 py-2.5">{s.days_overdue}d</td>
                          <td className="px-4 py-2.5 uppercase text-xs">{s.lang}</td>
                          <td className="px-4 py-2.5">
                            <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${TIER_BADGE[s.risk]}`}>
                              {s.risk}
                            </span>
                          </td>
                          <td className="px-4 py-2.5 text-xs font-medium capitalize text-slate-700">
                            {s.status.replace("_", " ")}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>

              {/* Voice Call Simulator + Meta WhatsApp Utility Preview */}
              <section className="space-y-4">
                <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-4 flex flex-col h-[500px]">
                  <div className="flex items-start justify-between border-b border-slate-100 pb-2 mb-2 gap-2">
                    <div>
                      <h2 className="font-semibold text-slate-800">Live Voice Simulator</h2>
                      <p className="text-xs text-slate-500">
                        {selected
                          ? `${selected.id} • ${selected.parent_name} (₹${selected.due})`
                          : "Select a parent"}
                      </p>
                    </div>
                    <button
                      onClick={startMic}
                      disabled={callBlocked}
                      className={`p-2 rounded-full transition ${
                        callBlocked
                          ? "bg-slate-200 text-slate-400 cursor-not-allowed"
                          : listening
                          ? "bg-rose-600 text-white animate-pulse"
                          : "bg-indigo-100 text-indigo-700 hover:bg-indigo-200"
                      }`}
                      title={callBlocked ? "Dialing blocked by compliance guardrail" : "Speak in Hindi / English"}
                    >
                      <Mic className="w-4 h-4" />
                    </button>
                  </div>

                  {/* Simulate IST Time toggle */}
                  <div className="flex items-center justify-between gap-2 bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 mb-2 text-[11px]">
                    <span className="font-medium text-slate-600">Simulate IST Time:</span>
                    <div className="flex gap-1">
                      <button
                        onClick={() => setSimulatedHour(11)}
                        className={`px-2 py-0.5 rounded font-medium ${
                          simulatedHour === 11
                            ? "bg-emerald-600 text-white"
                            : "bg-white text-slate-600 border border-slate-200"
                        }`}
                      >
                        11:00 AM — Allowed
                      </button>
                      <button
                        onClick={() => setSimulatedHour(21)}
                        className={`px-2 py-0.5 rounded font-medium ${
                          simulatedHour === 21
                            ? "bg-rose-600 text-white"
                            : "bg-white text-slate-600 border border-slate-200"
                        }`}
                      >
                        09:00 PM — Blocked
                      </button>
                    </div>
                  </div>

                  {callBlocked && (
                    <div className="mb-2 bg-rose-50 border border-rose-200 text-rose-800 rounded-lg px-3 py-2 text-xs flex items-start gap-2">
                      <Ban className="w-4 h-4 shrink-0 mt-0.5" />
                      <div>
                        <div className="font-semibold">Dialing Blocked by Compliance Guardrail</div>
                        {compliance.reasons.map((r, i) => (
                          <div key={i}>{r}</div>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="flex-1 overflow-y-auto space-y-2 pr-1 text-sm">
                    {transcript.length === 0 && !callBlocked && (
                      <div className="text-xs text-slate-400 text-center mt-8 space-y-2">
                        <p>Start with Turn-1 RPV disclosure or click a quick scenario chip below.</p>
                        <button
                          onClick={() => sendTurn("Hello?")}
                          className="inline-flex items-center gap-1.5 bg-indigo-50 text-indigo-700 border border-indigo-200 px-3 py-1.5 rounded-full hover:bg-indigo-100"
                        >
                          <PhoneCall className="w-3.5 h-3.5" />
                          <span>Start Call (Turn-1 AI Disclosure + RPV)</span>
                        </button>
                      </div>
                    )}
                    {transcript.map((m, i) => (
                      <div
                        key={i}
                        className={`p-2.5 rounded-lg max-w-[90%] ${
                          m.role === "parent"
                            ? "ml-auto bg-slate-100 text-slate-800"
                            : "bg-indigo-600 text-white"
                        }`}
                      >
                        <p>{m.text}</p>
                        {m.intent && (
                          <span className="inline-block mt-1 text-[10px] uppercase tracking-wide bg-indigo-800/70 px-1.5 py-0.5 rounded">
                            intent: {m.intent} {m.engine ? `• ${m.engine}` : ""}
                          </span>
                        )}
                      </div>
                    ))}
                  </div>

                  <div className="flex flex-wrap gap-1.5 my-2">
                    {QUICK_SCENARIOS.map((q) => (
                      <button
                        key={q.label}
                        disabled={callBlocked}
                        onClick={() => sendTurn(q.text)}
                        className={`text-[11px] px-2 py-1 rounded border ${
                          callBlocked
                            ? "bg-slate-100 text-slate-400 border-slate-200 cursor-not-allowed"
                            : "bg-slate-100 hover:bg-indigo-100 text-slate-700 border-slate-200"
                        }`}
                      >
                        {q.label}
                      </button>
                    ))}
                  </div>

                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      sendTurn(utterance);
                    }}
                    className="flex gap-2"
                  >
                    <input
                      value={utterance}
                      disabled={callBlocked}
                      onChange={(e) => setUtterance(e.target.value)}
                      placeholder={callBlocked ? "Dialing locked..." : "Type parent response..."}
                      className="flex-1 border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 disabled:bg-slate-100"
                    />
                    <button
                      disabled={loading || callBlocked}
                      className="bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-300 text-white px-3 py-2 rounded-lg"
                    >
                      <Send className="w-4 h-4" />
                    </button>
                  </form>
                </div>

                {/* Meta-Approved WhatsApp Utility Template Card */}
                <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-emerald-900 font-semibold text-sm">
                      <MessageCircle className="w-4 h-4 text-emerald-600" />
                      <span>Parent WhatsApp Preview</span>
                    </div>
                    <span className="text-[10px] font-medium bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded-full border border-emerald-200">
                      Meta Utility Template • ₹0.115/msg
                    </span>
                  </div>
                  <p className="text-[10px] text-emerald-800">
                    Neutral Fee Reminder • Zero debt-collection threat language
                  </p>
                  {lastResult?.upi_link ? (
                    <div className="bg-white rounded-lg p-3 shadow-sm border border-emerald-100 text-xs space-y-2">
                      <p className="text-slate-700">
                        Namaste {lastResult.parent_name} ji, {lastResult.student_name} ki school fee ke liye secure UPI link:
                      </p>
                      <a
                        href={lastResult.upi_link}
                        className="block text-center bg-emerald-600 text-white font-medium py-2 rounded-md hover:bg-emerald-700"
                      >
                        Pay ₹{lastResult.split_offered ? Math.floor(lastResult.amount_due / 2) : lastResult.amount_due} via UPI
                      </a>
                      {lastResult.split_offered && (
                        <p className="text-[11px] text-amber-700 font-medium">
                          {policy?.split_ratio ?? "50/50"} School-Approved Micro-Split enabled ({policy?.max_split_gap_days ?? 15}d gap, zero underwriting).
                        </p>
                      )}
                    </div>
                  ) : (
                    <p className="text-xs text-emerald-800/70">
                      No UPI link triggered yet. Click "Agle Friday de dunga, link bhej do" or "Hospital mein kharcha ho gaya".
                    </p>
                  )}
                  <div className="text-[10px] text-emerald-900/70 border-t border-emerald-200 pt-1.5">
                    Grievance Officer: Principal Desk • grievance@svm-indore.edu.in • +91-731-4001200
                  </div>
                </div>
              </section>
            </div>

            {/* Escalation Queue */}
            <section className="bg-white rounded-xl border border-slate-200 shadow-sm p-4">
              <h2 className="font-semibold text-slate-800 mb-3 flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-rose-600" />
                Principal Human Escalation Queue ({escalations.length} Open)
              </h2>
              {escalations.length === 0 ? (
                <p className="text-xs text-slate-400">No open escalations.</p>
              ) : (
                <div className="grid md:grid-cols-2 gap-3">
                  {escalations.map((esc) => (
                    <div key={esc.id} className="border border-rose-200 bg-rose-50/60 rounded-lg p-3 text-xs space-y-1">
                      <div className="flex justify-between font-semibold text-rose-900">
                        <span>
                          {esc.student_id} • {esc.student_name} ({esc.parent_name})
                        </span>
                        <span className="uppercase">{esc.reason}</span>
                      </div>
                      <p className="text-slate-700">{esc.summary}</p>
                      <p className="text-slate-500">
                        Reminders paused • Deduplicated open brief ({esc.id})
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </>
        )}

        {/* School Policy Rules Tab */}
        {activeTab === "policy" && policy && (
          <section className="bg-white rounded-xl border border-slate-200 shadow-sm p-6 max-w-3xl space-y-5">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <div>
                <h2 className="text-lg font-bold text-slate-900">Zero-Underwriting Micro-Split Policy</h2>
                <p className="text-xs text-slate-500">
                  Live rules read by <code>/api/voice-turn</code>. No PAN/credit bureau checks — differentiator vs. Jodo / GrayQuest.
                </p>
              </div>
              {policySaved && (
                <span className="text-xs bg-emerald-100 text-emerald-800 px-3 py-1 rounded-full font-medium">
                  Saved to DB
                </span>
              )}
            </div>

            <div className="grid sm:grid-cols-2 gap-4 text-sm">
              <label className="flex items-center justify-between p-3 border border-slate-200 rounded-lg">
                <span>Auto-Split Enabled</span>
                <input
                  type="checkbox"
                  checked={policy.auto_split_enabled}
                  onChange={(e) => handleSavePolicy({ ...policy, auto_split_enabled: e.target.checked })}
                  className="w-4 h-4 accent-indigo-600"
                />
              </label>
              <label className="flex items-center justify-between p-3 border border-slate-200 rounded-lg">
                <span>Pause Automated Calls on Distress</span>
                <input
                  type="checkbox"
                  checked={policy.pause_on_distress}
                  onChange={(e) => handleSavePolicy({ ...policy, pause_on_distress: e.target.checked })}
                  className="w-4 h-4 accent-indigo-600"
                />
              </label>
              <label className="block p-3 border border-slate-200 rounded-lg space-y-1">
                <span className="text-xs text-slate-500">Min On-Time Payment Rate ({Math.round(policy.min_on_time_rate * 100)}%)</span>
                <input
                  type="range"
                  min="0.5"
                  max="0.95"
                  step="0.05"
                  value={policy.min_on_time_rate}
                  onChange={(e) => handleSavePolicy({ ...policy, min_on_time_rate: parseFloat(e.target.value) })}
                  className="w-full accent-indigo-600"
                />
              </label>
              <label className="block p-3 border border-slate-200 rounded-lg space-y-1">
                <span className="text-xs text-slate-500">Split Ratio</span>
                <select
                  value={policy.split_ratio}
                  onChange={(e) => handleSavePolicy({ ...policy, split_ratio: e.target.value })}
                  className="w-full border border-slate-300 rounded px-2 py-1 text-sm"
                >
                  <option value="50/50">50/50</option>
                  <option value="60/40">60/40</option>
                  <option value="40/60">40/60</option>
                </select>
              </label>
              <label className="block p-3 border border-slate-200 rounded-lg space-y-1">
                <span className="text-xs text-slate-500">Max Split Gap (Days)</span>
                <input
                  type="number"
                  min="5"
                  max="45"
                  value={policy.max_split_gap_days}
                  onChange={(e) => handleSavePolicy({ ...policy, max_split_gap_days: parseInt(e.target.value || "15", 10) })}
                  className="w-full border border-slate-300 rounded px-2 py-1 text-sm"
                />
              </label>
              <div className="p-3 border border-slate-200 rounded-lg space-y-1">
                <span className="text-xs text-slate-500">Allowed Calling Window (IST)</span>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    min="0"
                    max="23"
                    value={policy.calling_window_start}
                    onChange={(e) => handleSavePolicy({ ...policy, calling_window_start: parseInt(e.target.value || "8", 10) })}
                    className="w-16 border border-slate-300 rounded px-2 py-1 text-sm"
                  />
                  <span>to</span>
                  <input
                    type="number"
                    min="1"
                    max="24"
                    value={policy.calling_window_end}
                    onChange={(e) => handleSavePolicy({ ...policy, calling_window_end: parseInt(e.target.value || "19", 10) })}
                    className="w-16 border border-slate-300 rounded px-2 py-1 text-sm"
                  />
                  <span className="text-xs text-slate-500">IST</span>
                </div>
              </div>
            </div>
          </section>
        )}

        {/* Audit Vault Tab */}
        {activeTab === "audit" && (
          <section className="bg-white rounded-xl border border-slate-200 shadow-sm p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
              <div>
                <h2 className="text-lg font-bold text-slate-900">Compliance-by-Code Audit Vault</h2>
                <p className="text-xs text-slate-500">
                  6-Month Immutable Audio & Transcript Vault (RBI Jan 2027 Standard) • Every call verified against TRAI/DPDP/Meta rules.
                </p>
              </div>
              <button
                onClick={exportAuditJson}
                className="inline-flex items-center gap-1.5 text-xs bg-indigo-600 hover:bg-indigo-700 text-white px-3 py-2 rounded-lg font-medium"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export Audit JSON</span>
              </button>
            </div>
            <div className="space-y-3">
              {callLogs.map((log) => (
                <div key={log.id} className="border border-slate-200 rounded-lg p-4 space-y-2 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="font-semibold text-slate-900">
                      <span className="font-mono text-indigo-600 mr-2">{log.id}</span>
                      {log.student_id} • {log.student_name} ({log.parent_name})
                    </div>
                    <span className="uppercase px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-800 font-medium">
                      {log.intent} • {log.engine}
                    </span>
                  </div>
                  <div className="grid md:grid-cols-2 gap-2 bg-slate-50 p-2.5 rounded border border-slate-100">
                    <div>
                      <span className="font-semibold text-slate-600">Parent:</span> "{log.parent_utterance}"
                    </div>
                    <div>
                      <span className="font-semibold text-indigo-700">AI:</span> {log.ai_reply}
                    </div>
                  </div>
                  {log.compliance_audit && (
                    <div className="flex flex-wrap gap-1.5">
                      <Badge label={log.compliance_audit.calling_window_ist} />
                      <Badge label="AI & Recording Disclosed" />
                      <Badge label={log.compliance_audit.trai_a2p_status} />
                      <Badge label={log.compliance_audit.whatsapp_policy} />
                      <Badge label={log.compliance_audit.retention_policy} />
                    </div>
                  )}
                </div>
              ))}
            </div>
          </section>
        )}

        {/* ROI & Unit Economics Tab */}
        {activeTab === "roi" && (
          <section className="space-y-4">
            <div className="flex gap-2">
              <button
                onClick={() => setRoiView("school")}
                className={`px-4 py-2 rounded-lg text-sm font-medium border ${
                  roiView === "school"
                    ? "bg-indigo-600 text-white border-indigo-600"
                    : "bg-white text-slate-700 border-slate-300"
                }`}
              >
                School ROI Calculator (Principal View)
              </button>
              <button
                onClick={() => setRoiView("investor")}
                className={`px-4 py-2 rounded-lg text-sm font-medium border ${
                  roiView === "investor"
                    ? "bg-indigo-600 text-white border-indigo-600"
                    : "bg-white text-slate-700 border-slate-300"
                }`}
              >
                Investor Unit Economics (Judge View)
              </button>
            </div>

            {roiView === "school" ? (
              <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-6 space-y-6">
                <div className="grid md:grid-cols-2 gap-6">
                  <div className="space-y-4">
                    <h2 className="text-lg font-bold text-slate-900">Principal ROI Calculator</h2>
                    <label className="block space-y-1 text-sm">
                      <div className="flex justify-between">
                        <span>Total Students</span>
                        <span className="font-bold text-indigo-700">{totalStudentsSlider}</span>
                      </div>
                      <input
                        type="range"
                        min="300"
                        max="2500"
                        step="50"
                        value={totalStudentsSlider}
                        onChange={(e) => setTotalStudentsSlider(Number(e.target.value))}
                        className="w-full accent-indigo-600"
                      />
                    </label>
                    <label className="block space-y-1 text-sm">
                      <div className="flex justify-between">
                        <span>Monthly Late Payers %</span>
                        <span className="font-bold text-indigo-700">{latePctSlider}% (~{latePayers} parents)</span>
                      </div>
                      <input
                        type="range"
                        min="15"
                        max="35"
                        step="1"
                        value={latePctSlider}
                        onChange={(e) => setLatePctSlider(Number(e.target.value))}
                        className="w-full accent-indigo-600"
                      />
                    </label>
                  </div>

                  <div className="grid grid-cols-2 gap-3 text-sm">
                    <div className="p-4 rounded-lg border border-slate-200 bg-slate-50">
                      <div className="text-xs text-slate-500">Human Clerk / Telecaller</div>
                      <div className="text-2xl font-bold text-slate-900 mt-1">₹30,000/mo</div>
                      <div className="text-[11px] text-slate-500 mt-1">25–40 connected calls/day</div>
                    </div>
                    <div className="p-4 rounded-lg border border-emerald-200 bg-emerald-50">
                      <div className="text-xs text-emerald-800">FeeSetu AI ({feeSetuPlanName})</div>
                      <div className="text-2xl font-bold text-emerald-900 mt-1">₹{feeSetuPlanCost.toLocaleString("en-IN")}/mo</div>
                      <div className="text-[11px] text-emerald-700 mt-1">Clears all {latePayers} parents in 1 day</div>
                    </div>
                    <div className="p-4 rounded-lg border border-indigo-200 bg-indigo-50">
                      <div className="text-xs text-indigo-700">Monthly Payroll Savings</div>
                      <div className="text-2xl font-bold text-indigo-900 mt-1">₹{monthlySavings.toLocaleString("en-IN")}</div>
                    </div>
                    <div className="p-4 rounded-lg border border-amber-200 bg-amber-50">
                      <div className="text-xs text-amber-800">Est. Working Capital Unlocked</div>
                      <div className="text-2xl font-bold text-amber-900 mt-1">₹{workingCapitalUnlocked.toLocaleString("en-IN")}</div>
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-6 space-y-5">
                <div>
                  <h2 className="text-lg font-bold text-slate-900">Honest Production Unit Economics (India Telecom Adjusted)</h2>
                  <p className="text-xs text-slate-500">
                    Models real <strong>+78% 60-second pulse rounding</strong> &amp; <strong>12% voicemail overhead</strong> on a 250-late-payer Growth school.
                  </p>
                </div>
                <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                  <StatCard label="Gross Margin" value="~80%" icon={<TrendingUp className="w-5 h-5 text-emerald-600" />} />
                  <StatCard label="Contribution Margin" value="71%" icon={<CheckCircle2 className="w-5 h-5 text-indigo-600" />} />
                  <StatCard label="LTV : CAC" value="14.2x" icon={<TrendingUp className="w-5 h-5 text-emerald-600" />} />
                  <StatCard label="CAC Payback" value="2.1 mo" icon={<Clock className="w-5 h-5 text-amber-600" />} />
                </div>
                <div className="bg-slate-50 border border-slate-200 rounded-lg p-4 text-xs space-y-1.5 text-slate-700">
                  <div><strong>Billed Minutes (with +78% pulse rounding + 12% voicemail):</strong> ~470 billed mins / school / month</div>
                  <div><strong>DIY Indian Voice Stack COGS:</strong> 470 mins × ₹2.50 (Sarvam Saaras/Bulbul + Plivo + Gemini Flash) = <strong>₹1,175</strong></div>
                  <div><strong>Meta WhatsApp Utility Templates:</strong> ~250 messages × ₹0.115 (+ GST) = <strong>~₹34</strong></div>
                  <div><strong>Total Direct COGS (incl. infra buffer):</strong> <strong>~₹1,400/mo</strong> vs. ₹9,999 Growth ARPU</div>
                </div>
              </div>
            )}
          </section>
        )}
      </main>
    </div>
  );
}

function TabBtn({ active, onClick, icon, label }) {
  return (
    <button
      onClick={onClick}
      className={`inline-flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg font-medium transition ${
        active
          ? "bg-white text-indigo-950 shadow"
          : "bg-indigo-900/60 text-indigo-100 hover:bg-indigo-800"
      }`}
    >
      {icon}
      <span>{label}</span>
    </button>
  );
}

function Badge({ label }) {
  return (
    <span className="inline-flex items-center gap-1 bg-emerald-50 text-emerald-800 border border-emerald-200 px-2 py-0.5 rounded-full text-[10px] font-medium">
      <ShieldCheck className="w-3 h-3" />
      {label}
    </span>
  );
}

function StatCard({ label, value, icon }) {
  return (
    <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm flex items-center justify-between">
      <div>
        <div className="text-xs text-slate-500">{label}</div>
        <div className="text-2xl font-bold text-slate-900 mt-0.5">{value}</div>
      </div>
      <div className="p-2.5 bg-slate-50 rounded-lg">{icon}</div>
    </div>
  );
}
