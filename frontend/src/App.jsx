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
} from "lucide-react";

const QUICK_SCENARIOS = [
  { label: "PTP: Agle hafte", text: "Agle hafte de dunga, link bhej do" },
  { label: "Already Paid", text: "Maine toh UPI kar diya, UTR 412345678901" },
  { label: "Distress / Emergency", text: "Abhi hospital mein emergency hai, paise nahi hain" },
  { label: "Fee Dispute", text: "Yeh extra charge kyun laga hai?" },
  { label: "Opt-Out", text: "Please stop calling, WhatsApp only" },
];

const TIER_BADGE = {
  gentle: "bg-emerald-100 text-emerald-800",
  negotiation: "bg-amber-100 text-amber-800",
  escalation: "bg-rose-100 text-rose-800",
};

export default function App() {
  const [students, setStudents] = useState([]);
  const [escalations, setEscalations] = useState([]);
  const [selected, setSelected] = useState(null);
  const [utterance, setUtterance] = useState("");
  const [transcript, setTranscript] = useState([]);
  const [lastResult, setLastResult] = useState(null);
  const [listening, setListening] = useState(false);
  const [loading, setLoading] = useState(false);

  const loadData = async () => {
    try {
      const [sRes, eRes] = await Promise.all([
        fetch("/api/students"),
        fetch("/api/escalations"),
      ]);
      const sJson = await sRes.json();
      const eJson = await eRes.json();
      if (sJson.ok) {
        setStudents(sJson.students);
        if (!selected && sJson.students.length > 0) {
          setSelected(sJson.students[0]);
        }
      }
      if (eJson.ok) setEscalations(eJson.escalations);
    } catch (err) {
      console.error("Failed to fetch data:", err);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const speak = (text) => {
    if (!("speechSynthesis" in window)) return;
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = "hi-IN";
    utter.rate = 0.96;
    window.speechSynthesis.speak(utter);
  };

  const sendTurn = async (textToSend) => {
    const clean = (textToSend ?? utterance).trim();
    if (!clean || !selected) return;
    setLoading(true);
    setUtterance("");
    setTranscript((prev) => [...prev, { role: "parent", text: clean }]);

    try {
      const res = await fetch("/api/voice-turn", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          student_id: selected.id,
          utterance: clean,
          language: selected.language,
        }),
      });
      const data = await res.json();
      if (data.ok) {
        setLastResult(data);
        setTranscript((prev) => [
          ...prev,
          { role: "ai", text: data.reply_text, intent: data.intent },
        ]);
        speak(data.reply_text);
        await loadData();
      }
    } finally {
      setLoading(false);
    }
  };

  const startMic = () => {
    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRec) {
      alert("Browser speech recognition unavailable. Use the quick scenario buttons or text box.");
      return;
    }
    const rec = new SpeechRec();
    rec.lang = "hi-IN";
    rec.interimResults = false;
    rec.onstart = () => setListening(true);
    rec.onend = () => setListening(false);
    rec.onresult = (event) => {
      const spoken = event.results[0][0].transcript;
      sendTurn(spoken);
    };
    rec.start();
  };

  const totalDue = students.reduce((sum, s) => sum + s.amount_due, 0);
  const ptpCount = students.filter((s) => s.status === "ptp_scheduled").length;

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
          <div className="flex items-center gap-2 text-xs bg-indigo-900/70 px-3 py-1.5 rounded-full border border-indigo-700">
            <ShieldCheck className="w-4 h-4 text-emerald-400" />
            <span>Calling Window: 08:00–19:00 IST • DPDP Consent Verified</span>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto p-6 space-y-6">
        <section className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <StatCard label="Pending Fees" value={`₹${totalDue.toLocaleString("en-IN")}`} icon={<Clock className="w-5 h-5 text-amber-600" />} />
          <StatCard label="Active Parents" value={students.length} icon={<PhoneCall className="w-5 h-5 text-indigo-600" />} />
          <StatCard label="PTPs Scheduled" value={ptpCount} icon={<CheckCircle2 className="w-5 h-5 text-emerald-600" />} />
          <StatCard label="Principal Escalations" value={escalations.length} icon={<AlertTriangle className="w-5 h-5 text-rose-600" />} />
        </section>

        <div className="grid lg:grid-cols-3 gap-6">
          {/* Pending Fees Table */}
          <section className="lg:col-span-2 bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
              <h2 className="font-semibold text-slate-800">Pending Fee Queue</h2>
              <span className="text-xs text-slate-500">Click a parent to simulate call</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-slate-50 text-slate-600 text-xs uppercase">
                  <tr>
                    <th className="px-4 py-2">Student / Parent</th>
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
                        <div className="font-medium text-slate-900">{s.student_name}</div>
                        <div className="text-xs text-slate-500">
                          {s.parent_name} • {s.class_name}
                        </div>
                      </td>
                      <td className="px-4 py-2.5 font-semibold">₹{s.amount_due}</td>
                      <td className="px-4 py-2.5">{s.days_overdue}d</td>
                      <td className="px-4 py-2.5 capitalize text-xs">{s.language}</td>
                      <td className="px-4 py-2.5">
                        <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${TIER_BADGE[s.risk_tier]}`}>
                          {s.risk_tier}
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

          {/* Voice Call Simulator + WhatsApp Preview */}
          <section className="space-y-4">
            <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-4 flex flex-col h-[430px]">
              <div className="flex items-center justify-between border-b border-slate-100 pb-2 mb-3">
                <div>
                  <h2 className="font-semibold text-slate-800">Live Voice Simulator</h2>
                  <p className="text-xs text-slate-500">
                    {selected ? `${selected.parent_name} (₹${selected.amount_due})` : "Select a parent"}
                  </p>
                </div>
                <button
                  onClick={startMic}
                  className={`p-2 rounded-full transition ${
                    listening ? "bg-rose-600 text-white animate-pulse" : "bg-indigo-100 text-indigo-700 hover:bg-indigo-200"
                  }`}
                  title="Speak in Hindi / English"
                >
                  <Mic className="w-4 h-4" />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto space-y-2 pr-1 text-sm">
                {transcript.length === 0 && (
                  <p className="text-xs text-slate-400 text-center mt-10">
                    Click a scenario below or speak/type as the parent.
                  </p>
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
                        intent: {m.intent}
                      </span>
                    )}
                  </div>
                ))}
              </div>

              <div className="flex flex-wrap gap-1.5 my-2">
                {QUICK_SCENARIOS.map((q) => (
                  <button
                    key={q.label}
                    onClick={() => sendTurn(q.text)}
                    className="text-[11px] bg-slate-100 hover:bg-indigo-100 text-slate-700 px-2 py-1 rounded border border-slate-200"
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
                  onChange={(e) => setUtterance(e.target.value)}
                  placeholder="Type parent response..."
                  className="flex-1 border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
                <button
                  disabled={loading}
                  className="bg-indigo-600 hover:bg-indigo-700 text-white px-3 py-2 rounded-lg"
                >
                  <Send className="w-4 h-4" />
                </button>
              </form>
            </div>

            {/* Simulated Parent WhatsApp Card */}
            <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4">
              <div className="flex items-center gap-2 text-emerald-900 font-semibold text-sm mb-2">
                <MessageCircle className="w-4 h-4 text-emerald-600" />
                <span>Parent WhatsApp Preview</span>
              </div>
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
                  No UPI link triggered yet. Try the "PTP: Agle hafte" or "Distress / Emergency" scenario.
                </p>
              )}
            </div>
          </section>
        </div>

        {/* Escalation Queue */}
        <section className="bg-white rounded-xl border border-slate-200 shadow-sm p-4">
          <h2 className="font-semibold text-slate-800 mb-3 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-rose-600" />
            Principal Human Escalation Queue
          </h2>
          {escalations.length === 0 ? (
            <p className="text-xs text-slate-400">
              No escalated cases yet. Trigger "Distress / Emergency" or "Fee Dispute" to test empathy routing.
            </p>
          ) : (
            <div className="grid md:grid-cols-2 gap-3">
              {escalations.map((esc) => (
                <div key={esc.id} className="border border-rose-200 bg-rose-50/60 rounded-lg p-3 text-xs space-y-1">
                  <div className="flex justify-between font-semibold text-rose-900">
                    <span>{esc.student_name} ({esc.parent_name})</span>
                    <span className="uppercase">{esc.intent.replace("_", " ")}</span>
                  </div>
                  <p className="text-slate-700">"{esc.parent_utterance}"</p>
                  <p className="text-slate-500">AI paused automated reminders and routed brief to Principal.</p>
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
