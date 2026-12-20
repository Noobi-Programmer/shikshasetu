import React, { useEffect, useRef, useState } from 'react';
import {
  Mic,
  MicOff,
  PhoneCall,
  PhoneOff,
  Send,
  Volume2,
  VolumeX,
  CheckCheck,
  ShieldCheck,
  Sparkles,
  IndianRupee,
  AlertTriangle,
  Calendar,
  Wifi,
  Battery,
  CheckCircle2,
  Ban,
} from 'lucide-react';
import { QUICK_SCENARIOS, SCHOOL_INFO } from '../data/mockData';
import {
  checkCompliance,
  formatINR,
  offlineVoiceFallback,
  sendVoiceTurn,
  speakText,
} from '../services/api';

const SCENARIO_COLORS = {
  amber: 'border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100',
  sky: 'border-sky-200 bg-sky-50 text-sky-800 hover:bg-sky-100',
  rose: 'border-rose-200 bg-rose-50 text-rose-800 hover:bg-rose-100',
  emerald: 'border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100',
  violet: 'border-violet-200 bg-violet-50 text-violet-800 hover:bg-violet-100',
  slate: 'border-slate-300 bg-slate-100 text-slate-700 hover:bg-slate-200',
};

export default function VoiceSimulatorTab({
  students,
  activeStudentId,
  simulatedHour,
  backendOnline,
  onSelectStudent,
  onAfterTurn,
  onOfflineUpdate,
}) {
  const student = students.find((s) => s.id === activeStudentId) || students[0];
  const [lang, setLang] = useState(student?.lang || 'hi');
  const [callActive, setCallActive] = useState(false);
  const [turnNumber, setTurnNumber] = useState(1);
  const [voiceEnabled, setVoiceEnabled] = useState(true);
  const [isListening, setIsListening] = useState(false);
  const [isThinking, setIsThinking] = useState(false);
  const [inputText, setInputText] = useState('');
  const [messages, setMessages] = useState([]);
  const [telemetry, setTelemetry] = useState(null);
  const [whatsappItems, setWhatsappItems] = useState([]);
  const [paidSimulated, setPaidSimulated] = useState(false);
  const [complianceResult, setComplianceResult] = useState(null);

  const recognitionRef = useRef(null);
  const chatEndRef = useRef(null);

  useEffect(() => {
    if (!student) return;
    setLang(student.lang || 'hi');
    setPaidSimulated(student.status === 'recovered');
    setMessages([]);
    setTelemetry(null);
    setWhatsappItems([]);
    setCallActive(false);
    setTurnNumber(1);
    setComplianceResult(null);
  }, [student?.id]);

  useEffect(() => {
    if (!student) return;
    let active = true;
    const withinHours = simulatedHour >= 8 && simulatedHour < 19;
    const localReasons = [];
    if (student.opt_out) localReasons.push('Parent opted out of voice calls (WhatsApp-only)');
    if (!withinHours) localReasons.push(`Outside RBI 08:00–19:00 IST window (${String(simulatedHour).padStart(2, '0')}:00 IST)`);

    if (!backendOnline) {
      setComplianceResult({
        allowed: localReasons.length === 0,
        reasons: localReasons,
        opt_out: Boolean(student.opt_out),
        within_calling_hours: withinHours,
      });
      return;
    }

    checkCompliance(student.id, simulatedHour)
      .then((res) => {
        if (active) setComplianceResult(res);
      })
      .catch(() => {
        if (active) {
          setComplianceResult({
            allowed: localReasons.length === 0,
            reasons: localReasons,
            opt_out: Boolean(student.opt_out),
            within_calling_hours: withinHours,
          });
        }
      });

    return () => {
      active = false;
    };
  }, [student?.id, student?.opt_out, simulatedHour, backendOnline]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isThinking]);

  const nowTime = () =>
    new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });

  const startCall = () => {
    if (!student) return;
    if (complianceResult && !complianceResult.allowed) return;

    const rpvGreeting =
      lang === 'en'
        ? `Hello, this is the AI fee assistant calling from ${SCHOOL_INFO.name} accounts desk; this call is recorded for quality. Am I speaking with ${student.parent_name}?`
        : `Namaste! Main ${SCHOOL_INFO.name} ke accounts desk se AI sahayak bol rahi hoon; yeh call quality ke liye record ho rahi hai. Kya main ${student.parent_name} ji se baat kar rahi hoon?`;

    setCallActive(true);
    setTurnNumber(1);
    setMessages([{ role: 'ai', text: rpvGreeting, time: nowTime() }]);
    setTelemetry({
      intent: 'rpv_disclosure',
      engine: backendOnline ? 'ready' : 'offline-demo',
      ptp_date: null,
      distress_flag: false,
      split_offered: false,
      send_upi_link: false,
      escalate_to_principal: false,
    });
    setWhatsappItems([
      {
        id: `wa-init-${Date.now()}`,
        type: 'info',
        title: 'Meta Utility Notice • Verified School',
        body: `Namaste ${student.parent_name}, AI disclosure + Right-Party Verification (RPV) active before sharing any dues. Reply STOP anytime for WhatsApp-only.`,
        time: nowTime(),
      },
    ]);
    if (voiceEnabled) speakText(rpvGreeting, lang);
  };

  const endCall = () => {
    setCallActive(false);
    setIsListening(false);
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // ignore
      }
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
  };

  const handleParentMessage = async (rawText) => {
    const text = rawText.trim();
    if (!text || !student) return;

    if (complianceResult && !complianceResult.allowed) {
      return;
    }

    if (!callActive) {
      setCallActive(true);
    }

    setMessages((prev) => [...prev, { role: 'parent', text, time: nowTime() }]);
    setInputText('');
    setIsThinking(true);

    const currentTurn = turnNumber;
    let res;
    try {
      if (!backendOnline) throw new Error('offline');
      res = await sendVoiceTurn({
        student_id: student.id,
        utterance: text,
        language: lang,
        turn_number: currentTurn,
      });
    } catch {
      res = offlineVoiceFallback(student, text, lang, currentTurn);
    }

    setIsThinking(false);
    setTurnNumber((t) => t + 1);
    const replyText = res.reply_text || res.reply || 'Shukriya!';
    setMessages((prev) => [...prev, { role: 'ai', text: replyText, time: nowTime() }]);
    setTelemetry(res);

    if (voiceEnabled) speakText(replyText, lang);

    // Push live WhatsApp Meta Utility cards
    const newWA = [];
    if (res.send_upi_link) {
      const half = Math.floor((student.due || 0) / 2);
      newWA.push({
        id: `wa-upi-${Date.now()}`,
        type: 'upi',
        amount: student.due,
        half,
        splitOffered: Boolean(res.split_offered),
        ptpDate: res.ptp_date,
        time: nowTime(),
      });
    }
    if (res.intent === 'already_paid') {
      newWA.push({
        id: `wa-utr-${Date.now()}`,
        type: 'utr',
        utr: res.utr_number || 'Awaiting screenshot',
        time: nowTime(),
      });
    }
    if (res.distress_flag || res.intent === 'distress') {
      newWA.push({
        id: `wa-distress-${Date.now()}`,
        type: 'distress',
        time: nowTime(),
      });
    }
    if (res.intent === 'dispute') {
      newWA.push({
        id: `wa-breakup-${Date.now()}`,
        type: 'breakup',
        total: student.due,
        time: nowTime(),
      });
    }
    if (res.intent === 'opt_out') {
      newWA.push({
        id: `wa-optout-${Date.now()}`,
        type: 'opt_out',
        time: nowTime(),
      });
    }
    if (newWA.length > 0) {
      setWhatsappItems((prev) => [...prev, ...newWA]);
    }

    // Refresh live backend state or update local offline state
    if (res.engine === 'offline-demo') {
      onOfflineUpdate(student.id, res, text);
    } else {
      onAfterTurn();
    }
  };

  const toggleMic = () => {
    const SpeechRecognition =
      typeof window !== 'undefined' &&
      (window.SpeechRecognition || window.webkitSpeechRecognition);

    if (!SpeechRecognition) {
      alert('Speech Recognition requires Chrome/Edge. You can also use the Quick Scenario chips below!');
      return;
    }

    if (isListening) {
      recognitionRef.current?.stop();
      setIsListening(false);
      return;
    }

    const rec = new SpeechRecognition();
    rec.lang = lang === 'en' ? 'en-IN' : 'hi-IN';
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    rec.onstart = () => setIsListening(true);
    rec.onresult = (event) => {
      const transcript = event.results[0][0].transcript;
      setIsListening(false);
      handleParentMessage(transcript);
    };
    rec.onerror = () => setIsListening(false);
    rec.onend = () => setIsListening(false);
    recognitionRef.current = rec;
    rec.start();
  };

  const simulatePayment = (amount, isSplit = false) => {
    setPaidSimulated(true);
    const ref = `UPI${Math.floor(435500000000 + Math.random() * 99999999)}`;
    setWhatsappItems((prev) => [
      ...prev,
      {
        id: `wa-paid-${Date.now()}`,
        type: 'receipt',
        amount,
        ref,
        isSplit,
        time: nowTime(),
      },
    ]);
    onOfflineUpdate(
      student.id,
      {
        intent: isSplit ? 'ptp' : 'recovered',
        utr_number: ref,
        split_offered: isSplit,
      },
      `Paid ${formatINR(amount)} via WhatsApp UPI (${ref})`
    );
  };

  if (!student) return null;
  const blocked = complianceResult && !complianceResult.allowed;

  return (
    <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
      {/* Left 7 cols */}
      <div className="space-y-5 xl:col-span-7">
        {/* Call Control Card */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-3.5">
              <div className="relative">
                {callActive && (
                  <span className="animate-pulse-ring absolute inset-0 rounded-full bg-emerald-400/60" />
                )}
                <div
                  className={`relative flex h-12 w-12 items-center justify-center rounded-full text-sm font-bold text-white shadow-sm ${
                    blocked ? 'bg-rose-600' : callActive ? 'bg-emerald-600' : 'bg-slate-800'
                  }`}
                >
                  {(student.parent_name || 'P')
                    .split(' ')
                    .map((n) => n[0])
                    .join('')
                    .slice(0, 2)}
                </div>
              </div>
              <div>
                <select
                  value={student.id}
                  onChange={(e) => onSelectStudent(e.target.value)}
                  className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-sm font-bold text-slate-900 outline-none focus:border-indigo-400"
                >
                  {students.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.id}: {s.parent_name} — {s.student_name} ({formatINR(s.due)})
                      {s.opt_out ? ' [OPT-OUT]' : ''}
                    </option>
                  ))}
                </select>
                <p className="mt-1 text-xs text-slate-500">
                  {student.class_name} • {student.phone} • Overdue {student.days_overdue}d •{' '}
                  <span className="font-semibold text-slate-700">{student.status}</span>
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <select
                value={lang}
                onChange={(e) => setLang(e.target.value)}
                className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 outline-none"
              >
                <option value="hi">Hindi (हिंदी)</option>
                <option value="hinglish">Hinglish</option>
                <option value="en">English</option>
              </select>

              <button
                onClick={() => setVoiceEnabled((v) => !v)}
                className={`rounded-xl border p-2 transition ${
                  voiceEnabled
                    ? 'border-indigo-200 bg-indigo-50 text-indigo-600'
                    : 'border-slate-200 bg-white text-slate-400'
                }`}
                title="Toggle AI Voice Output"
              >
                {voiceEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
              </button>

              {!callActive ? (
                <button
                  onClick={startCall}
                  disabled={blocked}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold text-white shadow-sm transition ${
                    blocked
                      ? 'cursor-not-allowed bg-slate-300'
                      : 'bg-emerald-600 hover:bg-emerald-700'
                  }`}
                >
                  <PhoneCall className="h-3.5 w-3.5" />
                  Start AI Call
                </button>
              ) : (
                <button
                  onClick={endCall}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-4 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-rose-700"
                >
                  <PhoneOff className="h-3.5 w-3.5" />
                  End Call
                </button>
              )}
            </div>
          </div>

          {blocked && (
            <div className="mt-3 flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700">
              <Ban className="h-4 w-4 shrink-0" />
              <span>
                <strong>Compliance Guardrail Blocked Call:</strong>{' '}
                {complianceResult.reasons.join(' • ')}
              </span>
            </div>
          )}
        </div>

        {/* Transcript */}
        <div className="flex flex-col rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3">
            <span className="flex items-center gap-2 text-xs font-semibold text-slate-700">
              <span
                className={`h-2 w-2 rounded-full ${
                  callActive ? 'animate-pulse bg-emerald-500' : 'bg-slate-300'
                }`}
              />
              Live Voice Transcript (Turn {turnNumber})
            </span>
            <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[10px] font-semibold uppercase text-slate-600">
              Engine: {telemetry?.engine || (backendOnline ? 'Backend Ready' : 'Offline Demo')}
            </span>
          </div>

          <div className="h-72 space-y-3 overflow-y-auto bg-slate-50/50 p-5">
            {messages.length === 0 ? (
              <div className="flex h-full flex-col items-center justify-center text-center">
                <div className="mb-3 rounded-2xl bg-indigo-50 p-3 text-indigo-600">
                  <Sparkles className="h-6 w-6" />
                </div>
                <p className="text-sm font-semibold text-slate-800">
                  {blocked
                    ? 'Calling disabled by RBI / TRAI Compliance Guardrail'
                    : 'Click "Start AI Call" for Turn-1 RPV Disclosure'}
                </p>
                <p className="mt-1 max-w-sm text-xs text-slate-500">
                  Or tap any quick-test scenario below to see live intent extraction, WhatsApp Utility templates, and deduplicated Principal escalations.
                </p>
              </div>
            ) : (
              messages.map((m, idx) => (
                <div
                  key={idx}
                  className={`flex ${m.role === 'ai' ? 'justify-start' : 'justify-end'}`}
                >
                  <div
                    className={`max-w-[82%] rounded-2xl px-4 py-2.5 text-sm shadow-sm ${
                      m.role === 'ai'
                        ? 'rounded-tl-sm border border-slate-200 bg-white text-slate-800'
                        : 'rounded-tr-sm bg-indigo-600 text-white'
                    }`}
                  >
                    <p className="mb-1 text-[10px] font-semibold opacity-70">
                      {m.role === 'ai' ? 'ShikshaSetu AI' : student.parent_name} • {m.time}
                    </p>
                    <p className="leading-relaxed">{m.text}</p>
                  </div>
                </div>
              ))
            )}
            {isThinking && (
              <div className="flex justify-start">
                <div className="rounded-2xl border border-slate-200 bg-white px-4 py-2.5 text-xs text-slate-500">
                  Analyzing with Gemini / Sarvam / compliance guardrails...
                </div>
              </div>
            )}
            <div ref={chatEndRef} />
          </div>

          {/* Scenario Chips */}
          <div className="border-t border-slate-100 bg-white px-4 py-3">
            <p className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              One-Click Parent Scenarios (Pitch Demo)
            </p>
            <div className="flex flex-wrap gap-1.5">
              {QUICK_SCENARIOS.map((sc) => (
                <button
                  key={sc.id}
                  disabled={blocked}
                  onClick={() => handleParentMessage(sc.text)}
                  className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold transition disabled:cursor-not-allowed disabled:opacity-40 ${SCENARIO_COLORS[sc.color]}`}
                >
                  {sc.label}
                </button>
              ))}
            </div>
          </div>

          {/* Input */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleParentMessage(inputText);
            }}
            className="flex items-center gap-2 rounded-b-2xl border-t border-slate-100 bg-white p-3"
          >
            <button
              type="button"
              disabled={blocked}
              onClick={toggleMic}
              className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl transition disabled:opacity-40 ${
                isListening
                  ? 'animate-pulse bg-rose-600 text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
              title="Speak as Parent (Chrome/Edge)"
            >
              {isListening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
            </button>
            <input
              type="text"
              disabled={blocked}
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              placeholder={
                blocked
                  ? 'Call blocked by compliance guardrail'
                  : isListening
                    ? 'Listening...'
                    : 'Type or speak parent reply...'
              }
              className="flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-800 outline-none focus:border-indigo-400 focus:bg-white disabled:opacity-50"
            />
            <button
              type="submit"
              disabled={blocked}
              className="flex h-10 items-center gap-1.5 rounded-xl bg-indigo-600 px-4 text-xs font-semibold text-white transition hover:bg-indigo-700 disabled:opacity-40"
            >
              <Send className="h-3.5 w-3.5" /> Send
            </button>
          </form>
        </div>

        {/* Telemetry */}
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Live AI Decision & Compliance Telemetry
            </h3>
            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-600">
              <ShieldCheck className="h-3.5 w-3.5" /> RPV + Anti-Harassment ON
            </span>
          </div>
          {telemetry ? (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="rounded-xl bg-slate-50 p-3">
                <p className="text-[10px] font-semibold uppercase text-slate-400">Intent</p>
                <p className="mt-1 text-xs font-bold text-slate-900">{telemetry.intent}</p>
              </div>
              <div className="rounded-xl bg-slate-50 p-3">
                <p className="text-[10px] font-semibold uppercase text-slate-400">Distress Flag</p>
                <p
                  className={`mt-1 text-xs font-bold ${
                    telemetry.distress_flag ? 'text-rose-600' : 'text-emerald-700'
                  }`}
                >
                  {telemetry.distress_flag ? 'YES — Paused' : 'No'}
                </p>
              </div>
              <div className="rounded-xl bg-slate-50 p-3">
                <p className="text-[10px] font-semibold uppercase text-slate-400">PTP / Split</p>
                <p className="mt-1 flex items-center gap-1 text-xs font-bold text-indigo-700">
                  <Calendar className="h-3 w-3" />
                  {telemetry.ptp_date || (telemetry.split_offered ? '50/50 Split' : '—')}
                </p>
              </div>
              <div className="rounded-xl bg-slate-50 p-3">
                <p className="text-[10px] font-semibold uppercase text-slate-400">Escalation</p>
                <p
                  className={`mt-1 text-xs font-bold ${
                    telemetry.escalate_to_principal ? 'text-rose-600' : 'text-slate-600'
                  }`}
                >
                  {telemetry.escalate_to_principal ? 'Principal Queue' : 'Auto-Handled'}
                </p>
              </div>
            </div>
          ) : (
            <p className="text-xs text-slate-400">
              Start a call to inspect live intent, PTP capture, split offers, and escalation routing.
            </p>
          )}
        </div>
      </div>

      {/* Right 5 cols: WhatsApp Meta Utility Preview */}
      <div className="flex flex-col items-center xl:col-span-5">
        <div className="w-full max-w-[360px] rounded-[2.4rem] border-[8px] border-slate-900 bg-slate-900 shadow-xl">
          <div className="flex items-center justify-between px-6 pb-1.5 pt-2.5 text-[10px] font-semibold text-white">
            <span>{String(simulatedHour).padStart(2, '0')}:15</span>
            <div className="h-3.5 w-20 rounded-full bg-slate-800" />
            <div className="flex items-center gap-1">
              <Wifi className="h-3 w-3" />
              <Battery className="h-3.5 w-3.5" />
            </div>
          </div>

          <div className="flex items-center gap-2.5 bg-[#075E54] px-4 py-3 text-white">
            <div className="flex h-8 w-8 items-center justify-center rounded-full bg-emerald-400 text-xs font-bold text-[#075E54]">
              SS
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs font-bold">{SCHOOL_INFO.name}</p>
              <p className="text-[10px] text-emerald-100">Meta Utility Template • Verified</p>
            </div>
          </div>

          <div className="h-[520px] space-y-2.5 overflow-y-auto rounded-b-[1.9rem] bg-[#ECE5DD] p-3">
            {whatsappItems.length === 0 ? (
              <div className="mt-24 rounded-xl bg-white/90 p-4 text-center shadow-sm">
                <p className="text-xs font-semibold text-slate-700">
                  Parent WhatsApp Utility Preview
                </p>
                <p className="mt-1 text-[11px] text-slate-500">
                  Start the call to watch verified UPI payment links, 50/50 split offers, and distress pauses arrive here in real time.
                </p>
              </div>
            ) : (
              whatsappItems.map((item) => (
                <div
                  key={item.id}
                  className="max-w-[92%] rounded-xl rounded-tl-sm bg-white p-3 text-xs text-slate-800 shadow-sm"
                >
                  {item.type === 'info' && (
                    <>
                      <p className="font-bold text-[#075E54]">{item.title}</p>
                      <p className="mt-1 text-[11px] leading-relaxed text-slate-600">{item.body}</p>
                    </>
                  )}

                  {item.type === 'upi' && (
                    <div className="space-y-2">
                      <p className="font-bold text-slate-900">
                        Fee Link — {student.student_name}
                      </p>
                      <p className="text-[11px] text-slate-600">
                        Due: <span className="font-bold text-slate-900">{formatINR(item.amount)}</span>
                        <br />
                        VPA: <span className="font-mono text-[10px]">{SCHOOL_INFO.upi_vpa}</span>
                      </p>
                      {!paidSimulated ? (
                        <div className="space-y-1.5 pt-1">
                          <button
                            onClick={() => simulatePayment(item.amount, false)}
                            className="flex w-full items-center justify-center gap-1 rounded-lg bg-emerald-600 py-2 text-[11px] font-bold text-white transition hover:bg-emerald-700"
                          >
                            <IndianRupee className="h-3.5 w-3.5" />
                            Pay {formatINR(item.amount)} via UPI
                          </button>
                          {item.splitOffered && (
                            <button
                              onClick={() => simulatePayment(item.half, true)}
                              className="flex w-full items-center justify-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 py-1.5 text-[11px] font-bold text-indigo-700 transition hover:bg-indigo-100"
                            >
                              Pay 50% Now ({formatINR(item.half)}) • 0% Interest
                            </button>
                          )}
                        </div>
                      ) : (
                        <div className="flex items-center gap-1 rounded-lg bg-emerald-50 p-2 text-[11px] font-semibold text-emerald-700">
                          <CheckCircle2 className="h-3.5 w-3.5" /> Payment completed!
                        </div>
                      )}
                    </div>
                  )}

                  {item.type === 'utr' && (
                    <div className="space-y-1">
                      <p className="font-bold text-sky-700">UTR Verification Pending</p>
                      <p className="text-[11px] text-slate-600">
                        Recorded UTR: <span className="font-mono font-semibold">{item.utr}</span>. Reminders paused while Accounts Desk verifies.
                      </p>
                    </div>
                  )}

                  {item.type === 'distress' && (
                    <div className="space-y-1">
                      <p className="flex items-center gap-1 font-bold text-rose-700">
                        <AlertTriangle className="h-3.5 w-3.5" /> Automated Calls Paused
                      </p>
                      <p className="text-[11px] text-slate-600">
                        Hum aapki sthiti samajhte hain. Automated reminders band kar diye gaye hain. Principal ma'am aapki sahayata ke liye seedha sampark karengi.
                      </p>
                    </div>
                  )}

                  {item.type === 'breakup' && (
                    <div className="space-y-1.5">
                      <p className="font-bold text-violet-700">Itemized Fee Breakup</p>
                      <div className="space-y-1 rounded-lg bg-slate-50 p-2 text-[11px]">
                        <div className="flex justify-between">
                          <span>Base Tuition Fee</span>
                          <span className="font-semibold">{formatINR(Math.max(item.total - 500, 0))}</span>
                        </div>
                        <div className="flex justify-between">
                          <span>Lab / Activity Fund</span>
                          <span className="font-semibold">{formatINR(Math.min(500, item.total))}</span>
                        </div>
                        <div className="flex justify-between border-t border-slate-200 pt-1 font-bold">
                          <span>Total</span>
                          <span>{formatINR(item.total)}</span>
                        </div>
                      </div>
                    </div>
                  )}

                  {item.type === 'opt_out' && (
                    <div className="space-y-1">
                      <p className="font-bold text-slate-700">Opt-Out Confirmed</p>
                      <p className="text-[11px] text-slate-600">
                        Voice calls disabled per TRAI/DPDP preference. You will only receive gentle WhatsApp reminders.
                      </p>
                    </div>
                  )}

                  {item.type === 'receipt' && (
                    <div className="space-y-1 rounded-lg border border-emerald-200 bg-emerald-50 p-2">
                      <p className="flex items-center gap-1 font-bold text-emerald-700">
                        <CheckCircle2 className="h-3.5 w-3.5" /> Receipt Confirmed
                      </p>
                      <p className="text-[11px] text-emerald-900">
                        {item.isSplit ? 'First 50% Paid: ' : 'Paid: '}
                        <span className="font-bold">{formatINR(item.amount)}</span>
                      </p>
                      <p className="font-mono text-[10px] text-emerald-700">Ref: {item.ref}</p>
                    </div>
                  )}

                  <div className="mt-1 flex items-center justify-end gap-0.5 text-[9px] text-slate-400">
                    <span>{item.time}</span>
                    <CheckCheck className="h-3 w-3 text-sky-500" />
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
        <p className="mt-3 text-center text-[11px] text-slate-500">
          Grievance Officer: {SCHOOL_INFO.grievance_officer}
        </p>
      </div>
    </div>
  );
}
