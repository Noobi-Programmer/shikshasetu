import { useEffect, useState } from "react";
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
} from "lucide-react";

const QUICK_SCENARIOS = [
  { label: "Agle Friday de dunga", text: "Agle Friday de dunga, WhatsApp pe link bhej do" },
  { label: "Hospital mein kharcha ho gaya", text: "Abhi hospital mein kharcha ho gaya hai, thoda samay chahiye" },
  { label: "Link bhej do", text: "Please link bhej do WhatsApp par" },
];

const TIER_BADGE = {
  gentle: "bg-emerald-100 text-emerald-800",
  negotiate: "bg-amber-100 text-amber-800",
  escalate: "bg-rose-100 text-rose-800",
};

export default function App() {
  const [students, setStudents] = useState([]);
  const [escalations, setEscalations] = useState([]);
  const [analytics, setAnalytics] = useState(null);
  const [selected, setSelected] = useState(null);
  const [simulatedHour, setSimulatedHour] = useState(11);
  const [compliance, setCompliance] = useState(null);
  const [utterance, setUtterance] = useState("");
  const [transcript, setTranscript] = useState([]);
  const [lastResult, setLastResult] = useState(null);
  const [listening, setListening] = useState(false);
  const [loading, setLoading] = useState(false);
  const [resetting, setResetting] = useState(false);

  const loadData = async (keepSelectedId = null) => {
    try {
      const [sRes, eRes, aRes] = await Promise.all([
        fetch("/api/students"),
        fetch("/api/escalations"),
        fetch("/api/analytics"),
      ]);
      const [sJson, eJson, aJson] = await Promise.all([
        sRes.json(),
        eRes.json(),
        aRes.json(),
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
  }, [selected?.id, simulatedHour]);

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
      </header>

      <main className="max-w-7xl mx-auto p-6 space-y-6">
        <section className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <StatCard
            label="Total Due (10 Students)"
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
          {/* Pending Fees Table */}
          <section className="lg:col-span-2 bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
              <h2 className="font-semibold text-slate-800">Pending Fee Queue</h2>
              <span className="text-xs text-slate-500">
                5 HI • 3 Hinglish • 2 EN (Click a parent to simulate)
              </span>
            </div>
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
                          {s.parent_name} • {s.class_name}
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
            <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-4 flex flex-col h-[490px]">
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

              {/* Simulate Time (IST) toggle */}
              <div className="flex items-center justify-between gap-2 bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 mb-2 text-[11px]">
                <span className="font-medium text-slate-600">Simulate Time (IST):</span>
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
                    09:00 PM — Block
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
                      50/50 School-Approved Micro-Split enabled (no underwriting).
                    </p>
                  )}
                </div>
              ) : (
                <p className="text-xs text-emerald-800/70">
                  No UPI link triggered yet. Click "Agle Friday de dunga" or "Link bhej do".
                </p>
              )}
              <div className="text-[10px] text-emerald-900/70 border-t border-emerald-200 pt-1.5">
                Grievance Officer: Mrs. Sunita Sharma • grievance@shikshasetu.edu.in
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
      </main>
    </div>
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
