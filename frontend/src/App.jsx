import { useEffect, useRef, useState } from "react";
import {
  Phone,
  Mic,
  Send,
  RotateCcw,
  Upload,
  Download,
  CheckCheck,
  ShieldCheck,
  PauseCircle,
  Ban,
  Building2,
} from "lucide-react";

const QUICK_REPLIES = [
  { label: "Agle Friday de dunga", text: "Agle Friday de dunga, WhatsApp pe link bhej do" },
  { label: "Hospital mein kharcha hai", text: "Abhi hospital mein kharcha ho gaya hai, thoda samay chahiye" },
  { label: "UPI kar diya tha", text: "Maine toh UPI kar diya tha, receipt check karo" },
  { label: "Extra charge kyun?", text: "Yeh extra bus charge kyun laga hai?" },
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
    past_on_time_rate: 0.9,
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

const LANG_LABEL = { hi: "Hindi", hinglish: "Hinglish", en: "English" };

const STATUS_STYLE = {
  pending: "bg-slate-100 text-slate-700",
  link_sent: "bg-sky-50 text-sky-700 border border-sky-200",
  ptp_scheduled: "bg-emerald-50 text-emerald-700 border border-emerald-200",
  verifying_utr: "bg-amber-50 text-amber-700 border border-amber-200",
  escalated: "bg-rose-50 text-rose-700 border border-rose-200",
  opted_out: "bg-slate-100 text-slate-500 border border-slate-200",
  paid: "bg-emerald-50 text-emerald-700 border border-emerald-200",
};

const TIER_DOT = {
  gentle: "bg-emerald-500",
  negotiate: "bg-amber-500",
  escalate: "bg-rose-500",
};

const formatINR = (n) => `₹${Number(n || 0).toLocaleString("en-IN")}`;

const formatTimer = (sec) => {
  const m = String(Math.floor(sec / 60)).padStart(2, "0");
  const s = String(sec % 60).padStart(2, "0");
  return `${m}:${s}`;
};

const formatTimeNow = () =>
  new Date().toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", hour12: true }).toUpperCase();

export default function App() {
  const [activeTab, setActiveTab] = useState("calls");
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
  const [speaking, setSpeaking] = useState(false);
  const [callSeconds, setCallSeconds] = useState(0);
  const [loading, setLoading] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [importing, setImporting] = useState(false);
  const [importMsg, setImportMsg] = useState("");
  const fileInputRef = useRef(null);
  const scrollEndRef = useRef(null);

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

  useEffect(() => {
    if (transcript.length === 0) {
      setCallSeconds(0);
      return;
    }
    const id = setInterval(() => setCallSeconds((s) => s + 1), 1000);
    return () => clearInterval(id);
  }, [transcript.length > 0, selected?.id]);

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [transcript]);

  const speak = (text, audioBase64 = null, lang = "hi") => {
    if (audioBase64) {
      try {
        const audio = new Audio(`data:audio/wav;base64,${audioBase64}`);
        setSpeaking(true);
        audio.onended = () => setSpeaking(false);
        audio.play().catch(() => setSpeaking(false));
        return;
      } catch {
        setSpeaking(false);
      }
    }
    if (!("speechSynthesis" in window)) return;
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = lang === "en" ? "en-IN" : "hi-IN";
    utter.rate = 0.98;
    utter.onstart = () => setSpeaking(true);
    utter.onend = () => setSpeaking(false);
    utter.onerror = () => setSpeaking(false);
    window.speechSynthesis.speak(utter);
  };

  const callBlocked = compliance && !compliance.allowed;

  const sendTurn = async (textToSend) => {
    const clean = (textToSend ?? utterance).trim();
    if (!clean || !selected || callBlocked) return;
    setLoading(true);
    setUtterance("");
    const turnNumber = transcript.filter((m) => m.role === "parent").length + 1;
    setTranscript((prev) => [...prev, { role: "parent", text: clean, time: formatTimeNow() }]);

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
          { role: "ai", text: data.reply_text, time: formatTimeNow() },
        ]);
        speak(data.reply_text, data.audio_base64, selected.lang);
        await loadData(selected.id);
      }
    } finally {
      setLoading(false);
    }
  };

  const startMic = () => {
    if (callBlocked) return;
    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRec) {
      alert("Speech recognition is not available in this browser. Use the quick replies or text input.");
      return;
    }
    const rec = new SpeechRec();
    rec.lang = selected?.lang === "en" ? "en-IN" : "hi-IN";
    rec.interimResults = false;
    rec.onstart = () => setListening(true);
    rec.onend = () => setListening(false);
    rec.onresult = (event) => sendTurn(event.results[0][0].transcript);
    rec.start();
  };

  const handleResetDemo = async () => {
    setResetting(true);
    setImportMsg("");
    try {
      await fetch("/api/demo/reset", { method: "POST" });
      setTranscript([]);
      setLastResult(null);
      setCallSeconds(0);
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
        setTimeout(() => setPolicySaved(false), 1800);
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
        setImportMsg(`Imported ${data.imported_count} student records.`);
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
      const res = await fetch("/api/students/import", { method: "POST", body: formData });
      const data = await res.json();
      if (data.ok) {
        setImportMsg(`Imported ${data.imported_count} rows from ${file.name}.`);
        await loadData(selected?.id);
      } else {
        setImportMsg(data.detail || "Import failed.");
      }
    } finally {
      setImporting(false);
      e.target.value = "";
    }
  };

  const handleResolveEscalation = async (id) => {
    await fetch(`/api/escalations/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: "resolved", resolution_note: "Principal follow-up completed" }),
    });
    await loadData(selected?.id);
  };

  const exportAuditJson = () => {
    const blob = new Blob([JSON.stringify(callLogs, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "feesetu-audit-log.json";
    a.click();
    URL.revokeObjectURL(url);
  };

  const openEscCount = escalations.filter((e) => e.status === "open").length;
  const isPausedOutcome = lastResult?.intent === "distress" || lastResult?.intent === "dispute";
  const showPayButton = Boolean(lastResult?.upi_link) && (lastResult?.intent === "ptp" || lastResult?.intent === "upi_request");

  const latePayers = Math.round((totalStudentsSlider * latePctSlider) / 100);
  const planCost = totalStudentsSlider <= 500 ? 4999 : 9999;
  const planLabel = totalStudentsSlider <= 500 ? "Starter" : "Growth";
  const monthlySavings = 30000 - planCost;
  const workingCapital = Math.round(latePayers * 2800 * 0.45);

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-[#0F172A]">
      {/* Minimal Editorial Navbar */}
      <header className="bg-white border-b border-[#E2E8F0] sticky top-0 z-20">
        <div className="max-w-[1400px] mx-auto px-6 h-14 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex items-center gap-2 font-semibold text-[#0F172A] tracking-tight text-base">
              <span className="w-6 h-6 rounded-md bg-[#0F766E] text-white text-xs font-bold flex items-center justify-center">
                F
              </span>
              <span>FeeSetu</span>
            </div>
            <span className="h-4 w-px bg-[#E2E8F0]" />
            <div className="flex items-center gap-1.5 text-xs text-slate-600 bg-slate-50 border border-[#E2E8F0] px-2.5 py-1 rounded-md truncate">
              <Building2 className="w-3.5 h-3.5 text-slate-400" />
              <span>Saraswati Vidya Mandir</span>
            </div>
          </div>

          <nav className="flex items-center gap-1">
            <NavTab active={activeTab === "calls"} onClick={() => setActiveTab("calls")} label="Calls & Queue" />
            <NavTab
              active={activeTab === "escalations"}
              onClick={() => setActiveTab("escalations")}
              label="Escalations"
              badge={openEscCount}
            />
            <NavTab active={activeTab === "policy"} onClick={() => setActiveTab("policy")} label="Policy & Audit" />
            <NavTab active={activeTab === "roi"} onClick={() => setActiveTab("roi")} label="ROI" />
          </nav>

          <button
            onClick={handleResetDemo}
            disabled={resetting}
            title="Reset demo data"
            className="inline-flex items-center gap-1.5 text-xs text-slate-500 hover:text-slate-900 px-2.5 py-1.5 rounded-md hover:bg-slate-100 transition"
          >
            <RotateCcw className={`w-3.5 h-3.5 ${resetting ? "animate-spin" : ""}`} />
            <span className="hidden sm:inline">Reset</span>
          </button>
        </div>
      </header>

      <main className="max-w-[1400px] mx-auto px-6 py-5 space-y-5">
        {activeTab === "calls" && (
          <>
            {/* Crisp KPI Strip */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <Kpi label="Total Outstanding" value={formatINR(analytics?.total_due)} sub={`${analytics?.total_students ?? students.length} students`} />
              <Kpi label="Promised to Pay" value={formatINR(analytics?.ptp_committed)} sub="Scheduled inflows" accent="text-[#0F766E]" />
              <Kpi label="Open Escalations" value={openEscCount} sub="Needs principal follow-up" accent={openEscCount > 0 ? "text-rose-600" : ""} />
              <Kpi label="Opt-Outs" value={analytics?.opt_outs ?? 0} sub="WhatsApp-only" />
            </div>

            {/* Balanced Split: Queue (52%) | Active Outbound Call (48%) */}
            <div className="grid lg:grid-cols-12 gap-5 items-start">
              {/* Pending Fee Queue */}
              <section className="lg:col-span-6 bg-white border border-[#E2E8F0] rounded-xl overflow-hidden">
                <div className="px-4 py-3 border-b border-[#E2E8F0] flex items-center justify-between gap-2">
                  <h2 className="text-sm font-semibold text-[#0F172A]">Fee Queue</h2>
                  <div className="flex items-center gap-2">
                    <input ref={fileInputRef} type="file" accept=".csv" onChange={handleCsvUpload} className="hidden" />
                    <button
                      onClick={() => fileInputRef.current?.click()}
                      disabled={importing}
                      className="inline-flex items-center gap-1.5 text-xs text-slate-700 bg-white hover:bg-slate-50 border border-[#E2E8F0] px-2.5 py-1.5 rounded-md font-medium transition"
                    >
                      <Upload className="w-3.5 h-3.5 text-slate-400" />
                      <span>Import CSV</span>
                    </button>
                    <button
                      onClick={handleSampleTallyImport}
                      disabled={importing}
                      className="text-xs text-[#0F766E] hover:underline font-medium px-1.5"
                    >
                      + Sample batch
                    </button>
                  </div>
                </div>
                {importMsg && (
                  <div className="px-4 py-2 text-xs bg-emerald-50 text-emerald-800 border-b border-emerald-100">
                    {importMsg}
                  </div>
                )}
                <div className="overflow-x-auto">
                  <table className="w-full text-sm text-left">
                    <thead className="bg-slate-50/70 text-[11px] font-medium uppercase tracking-wider text-slate-500 border-b border-[#E2E8F0]">
                      <tr>
                        <th className="px-4 py-2.5">Student / Parent</th>
                        <th className="px-3 py-2.5 text-right">Due</th>
                        <th className="px-3 py-2.5 text-right">Age</th>
                        <th className="px-3 py-2.5">Status</th>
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
                            setCallSeconds(0);
                          }}
                          className={`cursor-pointer transition ${
                            selected?.id === s.id ? "bg-[#F0FDFA]" : "hover:bg-slate-50"
                          }`}
                        >
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-2">
                              <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${TIER_DOT[s.risk]}`} />
                              <span className="font-medium text-[#0F172A]">{s.student_name}</span>
                              {Boolean(s.opt_out) && (
                                <span className="text-[10px] text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded">
                                  Opt-out
                                </span>
                              )}
                            </div>
                            <div className="text-xs text-slate-500 pl-3.5 mt-0.5">
                              {s.parent_name} · {s.class_name} · {LANG_LABEL[s.lang] ?? s.lang}
                            </div>
                          </td>
                          <td className="px-3 py-3 text-right font-medium tabular-nums">
                            {formatINR(s.due)}
                          </td>
                          <td className="px-3 py-3 text-right text-xs text-slate-500 tabular-nums">
                            {s.days_overdue}d
                          </td>
                          <td className="px-3 py-3">
                            <span className={`text-[11px] font-medium px-2 py-0.5 rounded-full capitalize ${STATUS_STYLE[s.status] ?? STATUS_STYLE.pending}`}>
                              {s.status.replace("_", " ")}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>

              {/* Hero Active Outbound Call Workspace */}
              <section className="lg:col-span-6 space-y-4">
                <div className="bg-white border border-[#E2E8F0] rounded-xl overflow-hidden flex flex-col">
                  {/* Call Header */}
                  <div className="px-5 py-4 border-b border-[#E2E8F0] flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <div className={`w-10 h-10 rounded-full flex items-center justify-center ${callBlocked ? "bg-slate-100 text-slate-400" : "bg-[#F0FDFA] text-[#0F766E]"}`}>
                        <Phone className="w-4 h-4" />
                      </div>
                      <div>
                        <div className="flex items-center gap-2">
                          <h2 className="font-semibold text-sm text-[#0F172A]">
                            {selected ? selected.parent_name : "Select a parent"}
                          </h2>
                          {selected && (
                            <span className="text-[11px] font-medium text-slate-600 bg-slate-100 px-2 py-0.5 rounded">
                              {LANG_LABEL[selected.lang] ?? selected.lang}
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-2 text-xs text-slate-500 mt-0.5 tabular-nums">
                          <span>{selected?.phone}</span>
                          <span>·</span>
                          <span>{selected ? formatINR(selected.due) : "—"}</span>
                          <span>·</span>
                          <span className="font-mono text-[#0F766E]">{formatTimer(callSeconds)}</span>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      {/* Clean Time Window Pill */}
                      <div className="flex items-center bg-slate-100 p-0.5 rounded-lg text-[11px] font-medium">
                        <button
                          onClick={() => setSimulatedHour(11)}
                          className={`px-2.5 py-1 rounded-md transition ${
                            simulatedHour === 11 ? "bg-white text-[#0F172A] shadow-sm" : "text-slate-500"
                          }`}
                        >
                          11:00 AM IST
                        </button>
                        <button
                          onClick={() => setSimulatedHour(21)}
                          className={`px-2.5 py-1 rounded-md transition ${
                            simulatedHour === 21 ? "bg-white text-rose-600 shadow-sm" : "text-slate-500"
                          }`}
                        >
                          9:00 PM IST
                        </button>
                      </div>
                      <button
                        onClick={startMic}
                        disabled={callBlocked}
                        title="Speak to simulate parent"
                        className={`p-2 rounded-full border transition ${
                          callBlocked
                            ? "bg-slate-50 text-slate-300 border-slate-200 cursor-not-allowed"
                            : listening
                            ? "bg-rose-600 text-white border-rose-600"
                            : "bg-white text-[#0F172A] border-[#E2E8F0] hover:bg-slate-50"
                        }`}
                      >
                        <Mic className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  {/* Subtle Waveform Status Bar */}
                  {(speaking || listening) && (
                    <div className="px-5 py-2 bg-[#F0FDFA] border-b border-teal-100 flex items-center justify-between text-xs text-[#0F766E]">
                      <span>{listening ? "Listening…" : "Speaking…"}</span>
                      <div className="flex items-center gap-1 h-4">
                        {[0, 0.15, 0.3, 0.45, 0.2, 0.35].map((delay, i) => (
                          <span
                            key={i}
                            style={{ animationDelay: `${delay}s` }}
                            className="wave-bar w-0.5 h-3.5 bg-[#0F766E] rounded-full"
                          />
                        ))}
                      </div>
                    </div>
                  )}

                  {callBlocked && (
                    <div className="mx-5 mt-4 bg-rose-50 border border-rose-200 text-rose-800 rounded-lg px-3.5 py-2.5 text-xs flex items-start gap-2.5">
                      <Ban className="w-4 h-4 shrink-0 mt-0.5" />
                      <div>
                        <div className="font-medium">Outbound call paused</div>
                        {compliance.reasons.map((r, i) => (
                          <div key={i} className="text-rose-700 mt-0.5">{r}</div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Generous Conversation Transcript */}
                  <div className="px-5 py-4 h-[330px] overflow-y-auto space-y-3 bg-[#FCFDFF]">
                    {transcript.length === 0 && !callBlocked && (
                      <div className="h-full flex flex-col items-center justify-center text-center gap-3">
                        <p className="text-xs text-slate-400">
                          Ready to place outbound call to {selected?.parent_name}.
                        </p>
                        <button
                          onClick={() => sendTurn("Hello?")}
                          className="inline-flex items-center gap-2 text-xs font-medium bg-[#0F766E] hover:bg-[#115E59] text-white px-4 py-2 rounded-lg transition"
                        >
                          <Phone className="w-3.5 h-3.5" />
                          <span>Start Call</span>
                        </button>
                      </div>
                    )}
                    {transcript.map((m, i) => (
                      <div key={i} className={`flex flex-col ${m.role === "parent" ? "items-end" : "items-start"}`}>
                        <div
                          className={`max-w-[85%] px-3.5 py-2.5 rounded-2xl text-[13.5px] leading-relaxed ${
                            m.role === "parent"
                              ? "bg-[#0F172A] text-white rounded-br-sm"
                              : "bg-white border border-[#E2E8F0] text-[#0F172A] rounded-bl-sm shadow-sm"
                          }`}
                        >
                          {m.text}
                        </div>
                        <span className="text-[10px] text-slate-400 mt-1 px-1">
                          {m.role === "parent" ? selected?.parent_name : "FeeSetu Assistant"} · {m.time}
                        </span>
                      </div>
                    ))}
                    <div ref={scrollEndRef} />
                  </div>

                  {/* Quick Replies + Composer */}
                  <div className="px-5 py-3 border-t border-[#E2E8F0] bg-white space-y-2.5">
                    <div className="flex flex-wrap gap-1.5">
                      {QUICK_REPLIES.map((q) => (
                        <button
                          key={q.label}
                          disabled={callBlocked}
                          onClick={() => sendTurn(q.text)}
                          className="text-[11px] font-medium px-2.5 py-1 rounded-full border border-[#E2E8F0] text-slate-600 hover:border-[#0F766E] hover:text-[#0F766E] disabled:opacity-40 transition"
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
                        placeholder={callBlocked ? "Calling disabled" : "Type parent reply…"}
                        className="flex-1 bg-slate-50 border border-[#E2E8F0] rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#0F766E]/20 focus:border-[#0F766E] disabled:opacity-50"
                      />
                      <button
                        disabled={loading || callBlocked}
                        className="bg-[#0F172A] hover:bg-slate-800 disabled:bg-slate-300 text-white px-3.5 py-2 rounded-lg transition"
                      >
                        <Send className="w-4 h-4" />
                      </button>
                    </form>
                  </div>
                </div>

                {/* Authentic Minimal Parent WhatsApp Preview */}
                <div className="rounded-xl border border-[#E2E8F0] overflow-hidden">
                  <div className="px-4 py-2 bg-[#075E54] text-white flex items-center justify-between text-xs">
                    <span className="font-medium">Saraswati Vidya Mandir · WhatsApp</span>
                    <span className="text-[10px] text-emerald-100">Parent Preview</span>
                  </div>
                  <div className="p-4 bg-[#EFEAE2]">
                    {isPausedOutcome ? (
                      <div className="bg-white rounded-lg rounded-tl-none p-3 shadow-sm max-w-[90%] space-y-1.5">
                        <div className="flex items-center gap-1.5 text-xs font-medium text-slate-800">
                          <PauseCircle className="w-4 h-4 text-amber-600" />
                          <span>Reminders paused · Principal desk notified</span>
                        </div>
                        <p className="text-xs text-slate-600 leading-relaxed">
                          Namaste {lastResult.parent_name} ji, hamari team aapse jald hi sampark karegi. Abhi koi automated fee reminder nahi bheja jayega.
                        </p>
                        <div className="flex justify-end items-center gap-1 text-[10px] text-slate-400">
                          <span>{formatTimeNow()}</span>
                          <CheckCheck className="w-3.5 h-3.5 text-[#53BDEB]" />
                        </div>
                      </div>
                    ) : showPayButton ? (
                      <div className="bg-white rounded-lg rounded-tl-none p-3 shadow-sm max-w-[90%] space-y-2.5">
                        <p className="text-xs text-slate-700 leading-relaxed">
                          Namaste {lastResult.parent_name} ji, {lastResult.student_name} ki school fee ({formatINR(lastResult.amount_due)}) ke liye secure UPI link neeche diya gaya hai:
                        </p>
                        <a
                          href={lastResult.upi_link}
                          className="block text-center bg-[#00A884] hover:bg-[#008f72] text-white text-xs font-medium py-2 rounded-md transition"
                        >
                          Pay {formatINR(lastResult.amount_due)} via UPI
                        </a>
                        <div className="flex justify-end items-center gap-1 text-[10px] text-slate-400">
                          <span>{formatTimeNow()}</span>
                          <CheckCheck className="w-3.5 h-3.5 text-[#53BDEB]" />
                        </div>
                      </div>
                    ) : (
                      <div className="bg-white/80 rounded-lg p-3 text-xs text-slate-500">
                        Message appears here when a payment link is sent or reminders are paused.
                      </div>
                    )}
                  </div>
                </div>
              </section>
            </div>
          </>
        )}

        {/* Dedicated Escalations Tab */}
        {activeTab === "escalations" && (
          <section className="bg-white border border-[#E2E8F0] rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-[#E2E8F0] flex items-center justify-between">
              <div>
                <h2 className="text-base font-semibold text-[#0F172A]">Principal Escalations</h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Automated reminders are paused on every open case below.
                </p>
              </div>
              <span className="text-xs font-medium text-slate-600 bg-slate-100 px-2.5 py-1 rounded-full">
                {openEscCount} open
              </span>
            </div>
            <div className="divide-y divide-slate-100">
              {escalations.length === 0 ? (
                <p className="p-6 text-sm text-slate-400">No escalations.</p>
              ) : (
                escalations.map((esc) => (
                  <div key={esc.id} className="px-6 py-4 flex flex-wrap items-start justify-between gap-4">
                    <div className="space-y-1 max-w-2xl">
                      <div className="flex items-center gap-2">
                        <span className="font-medium text-sm text-[#0F172A]">
                          {esc.student_name}
                        </span>
                        <span className="text-xs text-slate-500">
                          ({esc.parent_name} · {esc.class_name})
                        </span>
                        <span className={`text-[10px] font-medium uppercase px-2 py-0.5 rounded-full ${esc.reason === "distress" ? "bg-rose-50 text-rose-700" : "bg-amber-50 text-amber-700"}`}>
                          {esc.reason}
                        </span>
                      </div>
                      <p className="text-xs text-slate-600 leading-relaxed">{esc.summary}</p>
                      <div className="text-xs text-slate-400 tabular-nums">
                        {esc.phone} · Due {formatINR(esc.due)}
                      </div>
                    </div>
                    <div>
                      {esc.status === "open" ? (
                        <button
                          onClick={() => handleResolveEscalation(esc.id)}
                          className="text-xs font-medium border border-[#E2E8F0] hover:bg-slate-50 text-[#0F172A] px-3 py-1.5 rounded-md transition"
                        >
                          Mark Resolved
                        </button>
                      ) : (
                        <span className="text-xs font-medium text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-full">
                          Resolved
                        </span>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          </section>
        )}

        {/* Policy & Audit Tab */}
        {activeTab === "policy" && (
          <div className="grid lg:grid-cols-12 gap-5 items-start">
            {policy && (
              <section className="lg:col-span-5 bg-white border border-[#E2E8F0] rounded-xl p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <h2 className="text-sm font-semibold text-[#0F172A]">School Policy Rules</h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Controls split eligibility, distress pause, and calling hours.
                    </p>
                  </div>
                  {policySaved && (
                    <span className="text-xs text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full">
                      Saved
                    </span>
                  )}
                </div>
                <div className="space-y-3 text-sm">
                  <label className="flex items-center justify-between py-2 border-b border-slate-100">
                    <span className="text-slate-700">Allow installment splits</span>
                    <input
                      type="checkbox"
                      checked={policy.auto_split_enabled}
                      onChange={(e) => handleSavePolicy({ ...policy, auto_split_enabled: e.target.checked })}
                      className="w-4 h-4 accent-[#0F766E]"
                    />
                  </label>
                  <label className="flex items-center justify-between py-2 border-b border-slate-100">
                    <span className="text-slate-700">Pause reminders on hardship</span>
                    <input
                      type="checkbox"
                      checked={policy.pause_on_distress}
                      onChange={(e) => handleSavePolicy({ ...policy, pause_on_distress: e.target.checked })}
                      className="w-4 h-4 accent-[#0F766E]"
                    />
                  </label>
                  <label className="block space-y-1.5 py-1">
                    <div className="flex justify-between text-xs text-slate-600">
                      <span>Minimum on-time history</span>
                      <span className="font-medium tabular-nums">{Math.round(policy.min_on_time_rate * 100)}%</span>
                    </div>
                    <input
                      type="range"
                      min="0.5"
                      max="0.95"
                      step="0.05"
                      value={policy.min_on_time_rate}
                      onChange={(e) => handleSavePolicy({ ...policy, min_on_time_rate: parseFloat(e.target.value) })}
                      className="w-full accent-[#0F766E]"
                    />
                  </label>
                  <div className="grid grid-cols-2 gap-3 pt-1">
                    <label className="block space-y-1">
                      <span className="text-xs text-slate-500">Split ratio</span>
                      <select
                        value={policy.split_ratio}
                        onChange={(e) => handleSavePolicy({ ...policy, split_ratio: e.target.value })}
                        className="w-full border border-[#E2E8F0] rounded-md px-2.5 py-1.5 text-sm bg-white"
                      >
                        <option value="50/50">50 / 50</option>
                        <option value="60/40">60 / 40</option>
                        <option value="40/60">40 / 60</option>
                      </select>
                    </label>
                    <label className="block space-y-1">
                      <span className="text-xs text-slate-500">Max gap (days)</span>
                      <input
                        type="number"
                        min="5"
                        max="45"
                        value={policy.max_split_gap_days}
                        onChange={(e) => handleSavePolicy({ ...policy, max_split_gap_days: parseInt(e.target.value || "15", 10) })}
                        className="w-full border border-[#E2E8F0] rounded-md px-2.5 py-1.5 text-sm"
                      />
                    </label>
                  </div>
                  <div className="pt-2 border-t border-slate-100 text-xs text-slate-500 space-y-1">
                    <div>Account VPA: <span className="font-mono text-slate-700">fees.svm@upi</span></div>
                    <div>Grievance Officer: <span className="text-slate-700">principal@svm-indore.edu.in</span></div>
                  </div>
                </div>
              </section>
            )}

            <section className="lg:col-span-7 bg-white border border-[#E2E8F0] rounded-xl overflow-hidden">
              <div className="px-5 py-4 border-b border-[#E2E8F0] flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-semibold text-[#0F172A]">Compliance Audit Log</h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    RBI 08:00–19:00 IST · DLT A2P · Meta Utility Template (₹0.115 + GST) · 6-mo Vault
                  </p>
                </div>
                <button
                  onClick={exportAuditJson}
                  className="inline-flex items-center gap-1.5 text-xs font-medium border border-[#E2E8F0] hover:bg-slate-50 px-3 py-1.5 rounded-md transition"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Export JSON</span>
                </button>
              </div>
              <div className="divide-y divide-slate-100 max-h-[520px] overflow-y-auto">
                {callLogs.map((log) => (
                  <div key={log.id} className="px-5 py-3.5 space-y-1.5 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-medium text-[#0F172A]">
                        {log.student_name} <span className="text-slate-400 font-normal">({log.parent_name})</span>
                      </span>
                      <span className="inline-flex items-center gap-1 text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full text-[10px] font-medium">
                        <ShieldCheck className="w-3 h-3" />
                        Verified
                      </span>
                    </div>
                    <p className="text-slate-500">"{log.parent_utterance}"</p>
                    <p className="text-slate-700">{log.ai_reply}</p>
                    {log.compliance_audit && (
                      <div className="flex flex-wrap gap-1.5 pt-1 text-[10px] text-slate-500">
                        <span className="bg-slate-100 px-2 py-0.5 rounded">{log.compliance_audit.calling_window_ist}</span>
                        <span className="bg-slate-100 px-2 py-0.5 rounded">AI & Recording Disclosed</span>
                        <span className="bg-slate-100 px-2 py-0.5 rounded">{log.compliance_audit.trai_a2p_status}</span>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </section>
          </div>
        )}

        {/* ROI & Unit Economics Tab */}
        {activeTab === "roi" && (
          <section className="space-y-4">
            <div className="inline-flex bg-slate-100 p-0.5 rounded-lg text-xs font-medium">
              <button
                onClick={() => setRoiView("school")}
                className={`px-3.5 py-1.5 rounded-md transition ${
                  roiView === "school" ? "bg-white text-[#0F172A] shadow-sm" : "text-slate-500"
                }`}
              >
                School ROI
              </button>
              <button
                onClick={() => setRoiView("investor")}
                className={`px-3.5 py-1.5 rounded-md transition ${
                  roiView === "investor" ? "bg-white text-[#0F172A] shadow-sm" : "text-slate-500"
                }`}
              >
                Unit Economics
              </button>
            </div>

            {roiView === "school" ? (
              <div className="bg-white border border-[#E2E8F0] rounded-xl p-6 grid md:grid-cols-2 gap-8">
                <div className="space-y-5">
                  <div>
                    <h2 className="text-base font-semibold text-[#0F172A]">Monthly Savings Estimator</h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Compare FeeSetu against a dedicated school fee clerk.
                    </p>
                  </div>
                  <label className="block space-y-1.5 text-sm">
                    <div className="flex justify-between">
                      <span className="text-slate-600">Total students</span>
                      <span className="font-semibold tabular-nums">{totalStudentsSlider.toLocaleString("en-IN")}</span>
                    </div>
                    <input
                      type="range"
                      min="300"
                      max="2500"
                      step="50"
                      value={totalStudentsSlider}
                      onChange={(e) => setTotalStudentsSlider(Number(e.target.value))}
                      className="w-full accent-[#0F766E]"
                    />
                  </label>
                  <label className="block space-y-1.5 text-sm">
                    <div className="flex justify-between">
                      <span className="text-slate-600">Late payers per month</span>
                      <span className="font-semibold tabular-nums">{latePctSlider}% ({latePayers})</span>
                    </div>
                    <input
                      type="range"
                      min="15"
                      max="35"
                      step="1"
                      value={latePctSlider}
                      onChange={(e) => setLatePctSlider(Number(e.target.value))}
                      className="w-full accent-[#0F766E]"
                    />
                  </label>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <Kpi label="Clerk / Telecaller" value={formatINR(30000)} sub="Per month" />
                  <Kpi label={`FeeSetu ${planLabel}`} value={formatINR(planCost)} sub="Per month" accent="text-[#0F766E]" />
                  <Kpi label="Payroll Savings" value={formatINR(monthlySavings)} sub="Every month" />
                  <Kpi label="Cash Flow Accelerated" value={formatINR(workingCapital)} sub="Estimated monthly" />
                </div>
              </div>
            ) : (
              <div className="bg-white border border-[#E2E8F0] rounded-xl p-6 space-y-5">
                <div>
                  <h2 className="text-base font-semibold text-[#0F172A]">Production Unit Economics</h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Adjusted for India's +78% 60-second pulse rounding and 12% voicemail overhead.
                  </p>
                </div>
                <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                  <Kpi label="Gross Margin" value="~80%" sub="At ₹9,999 Growth ARPU" accent="text-[#0F766E]" />
                  <Kpi label="Contribution Margin" value="71%" sub="After support & retries" />
                  <Kpi label="LTV : CAC" value="14.2×" sub="ERP channel GTM" />
                  <Kpi label="Payback" value="2.1 mo" sub="Estimated" />
                </div>
                <div className="border border-[#E2E8F0] rounded-lg p-4 bg-slate-50/70 text-xs text-slate-600 space-y-1.5 tabular-nums">
                  <div className="flex justify-between">
                    <span>470 billed mins × ₹2.50 (Sarvam + Plivo + Gemini)</span>
                    <span className="font-medium text-[#0F172A]">₹1,175</span>
                  </div>
                  <div className="flex justify-between">
                    <span>~250 Meta Utility WhatsApp messages (₹0.115 + GST)</span>
                    <span className="font-medium text-[#0F172A]">₹34</span>
                  </div>
                  <div className="flex justify-between pt-1.5 border-t border-[#E2E8F0] font-semibold text-[#0F172A]">
                    <span>Total direct monthly COGS (incl. buffer)</span>
                    <span>~₹1,400</span>
                  </div>
                </div>
              </div>
            )}
          </section>
        )}
      </main>
    </div>
  );
}

function NavTab({ active, onClick, label, badge = 0 }) {
  return (
    <button
      onClick={onClick}
      className={`inline-flex items-center gap-1.5 text-xs font-medium px-3 py-1.5 rounded-md transition ${
        active ? "bg-slate-100 text-[#0F172A]" : "text-slate-500 hover:text-[#0F172A] hover:bg-slate-50"
      }`}
    >
      <span>{label}</span>
      {badge > 0 && (
        <span className="text-[10px] font-semibold bg-rose-600 text-white px-1.5 py-0.2 rounded-full leading-4">
          {badge}
        </span>
      )}
    </button>
  );
}

function Kpi({ label, value, sub, accent = "text-[#0F172A]" }) {
  return (
    <div className="bg-white border border-[#E2E8F0] rounded-xl px-4 py-3.5">
      <div className="text-[11px] font-medium text-slate-500 uppercase tracking-wider">{label}</div>
      <div className={`text-2xl font-semibold mt-1 tabular-nums ${accent}`}>{value}</div>
      {sub && <div className="text-xs text-slate-400 mt-0.5">{sub}</div>}
    </div>
  );
}
