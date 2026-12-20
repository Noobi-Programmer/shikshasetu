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
  IndianRupee,
  AlertTriangle,
  Calendar,
  Wifi,
  Battery,
  CheckCircle2,
  Ban,
  AudioLines,
} from 'lucide-react';
import { INDIAN_LANGUAGES, LANG_MAP, QUICK_SCENARIOS, SCHOOL_INFO } from '../data/mockData';
import {
  checkCompliance,
  formatINR,
  offlineVoiceFallback,
  sendVoiceTurn,
  speakText,
} from '../services/api';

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
  const [callSeconds, setCallSeconds] = useState(0);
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
    if (!callActive) {
      setCallSeconds(0);
      return;
    }
    const timer = setInterval(() => setCallSeconds((s) => s + 1), 1000);
    return () => clearInterval(timer);
  }, [callActive]);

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
    if (!withinHours)
      localReasons.push(
        `Outside RBI 08:00–19:00 IST window (${String(simulatedHour).padStart(2, '0')}:00 IST)`
      );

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

  const formatTimer = (sec) =>
    `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`;

  const nowTime = () =>
    new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });

  const startCall = () => {
    if (!student) return;
    if (complianceResult && !complianceResult.allowed) return;

    const meta = LANG_MAP[lang] || LANG_MAP.hi;
    const rpvGreeting = meta.greeting.replace('{parent}', student.parent_name);

    setCallActive(true);
    setTurnNumber(2);
    setMessages([{ role: 'ai', text: rpvGreeting, time: nowTime() }]);
    setTelemetry({
      intent: 'rpv_disclosure',
      engine: backendOnline ? 'live-api' : 'local-demo',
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
        title: 'Meta Utility Notice',
        body: `Namaste ${student.parent_name}, AI disclosure + Right-Party Verification (RPV) is active before sharing any dues. Reply STOP anytime for WhatsApp-only.`,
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
    if (complianceResult && !complianceResult.allowed) return;

    if (!callActive) setCallActive(true);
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

    const newWA = [];
    if (res.send_upi_link) {
      const half = Math.floor((student.due || 0) / 2);
      newWA.push({
        id: `wa-upi-${Date.now()}`,
        type: 'upi',
        amount: student.due,
        half,
        splitOffered: Boolean(res.split_offered),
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
    if (newWA.length > 0) setWhatsappItems((prev) => [...prev, ...newWA]);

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
      alert('Speech Recognition requires Chrome or Edge. Use the quick scenario buttons below!');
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
      { intent: isSplit ? 'ptp' : 'recovered', utr_number: ref, split_offered: isSplit },
      `Paid ${formatINR(amount)} via WhatsApp UPI (${ref})`
    );
  };

  if (!student) return null;
  const blocked = complianceResult && !complianceResult.allowed;

  return (
    <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
      {/* Left 7 cols: Obsidian Call Stage + Transcript + Telemetry */}
      <div className="space-y-4 xl:col-span-7">
        {/* Executive Dark Call Stage */}
        <div className="overflow-hidden rounded-2xl bg-[#0B1120] p-5 text-white shadow-soft">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3.5">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-teal-500/15 ring-1 ring-teal-400/30">
                {callActive ? (
                  <div className="flex h-5 items-center gap-0.5">
                    {[0, 1, 2, 3, 4].map((i) => (
                      <span
                        key={i}
                        className="eq-bar w-1 rounded-full bg-teal-300"
                        style={{ height: '100%', animationDelay: `${i * 0.14}s` }}
                      />
                    ))}
                  </div>
                ) : (
                  <AudioLines className="h-5 w-5 text-teal-300" />
                )}
              </div>

              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={student.id}
                    onChange={(e) => onSelectStudent(e.target.value)}
                    className="max-w-[230px] truncate rounded-lg border border-white/15 bg-white/10 px-2.5 py-1 text-xs font-semibold text-white outline-none focus:border-teal-400"
                  >
                    {students.map((s) => (
                      <option key={s.id} value={s.id} className="bg-slate-900 text-white">
                        {s.id} · {s.parent_name} ({formatINR(s.due)})
                        {s.opt_out ? ' [OPT-OUT]' : ''}
                      </option>
                    ))}
                  </select>
                  {callActive && (
                    <span className="shrink-0 whitespace-nowrap rounded-full bg-emerald-500/20 px-2 py-0.5 font-mono text-[10px] font-semibold text-emerald-300 tabular-nums">
                      LIVE · {formatTimer(callSeconds)}
                    </span>
                  )}
                </div>
                <p className="mt-1.5 truncate text-xs text-slate-400">
                  {student.student_name} · {student.class_name} · Overdue{' '}
                  <span className="text-slate-200">{student.days_overdue} days</span>
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                value={lang}
                onChange={(e) => setLang(e.target.value)}
                className="w-[155px] truncate rounded-xl border border-white/15 bg-white/10 px-2.5 py-2 text-xs font-medium text-white outline-none"
                title="Live Sarvam Voice (12) + WhatsApp/Text Beta (12)"
              >
                <optgroup label="Live Sarvam Voice (12)" className="bg-slate-900 text-teal-300">
                  {INDIAN_LANGUAGES.filter((l) => l.sarvamVoiceNative).map((l) => (
                    <option key={l.code} value={l.code} className="bg-slate-900 text-white">
                      {l.name} — {l.native}
                    </option>
                  ))}
                </optgroup>
                <optgroup label="WhatsApp / Text Beta (12)" className="bg-slate-900 text-amber-300">
                  {INDIAN_LANGUAGES.filter((l) => !l.sarvamVoiceNative).map((l) => (
                    <option key={l.code} value={l.code} className="bg-slate-900 text-white">
                      {l.name} — {l.native}
                    </option>
                  ))}
                </optgroup>
              </select>

              <button
                onClick={() => setVoiceEnabled((v) => !v)}
                className={`shrink-0 rounded-xl border p-2 transition ${
                  voiceEnabled
                    ? 'border-teal-400/40 bg-teal-500/20 text-teal-300'
                    : 'border-white/15 bg-white/5 text-slate-400'
                }`}
                title="Toggle AI Voice Output"
              >
                {voiceEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
              </button>

              {!callActive ? (
                <button
                  onClick={startCall}
                  disabled={blocked}
                  className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl bg-teal-500 px-4 py-2 text-xs font-bold text-[#042F2E] transition hover:bg-teal-400 disabled:cursor-not-allowed disabled:bg-slate-700 disabled:text-slate-400"
                >
                  <PhoneCall className="h-3.5 w-3.5" />
                  Start Call
                </button>
              ) : (
                <button
                  onClick={endCall}
                  className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl bg-rose-500 px-4 py-2 text-xs font-bold text-white transition hover:bg-rose-600"
                >
                  <PhoneOff className="h-3.5 w-3.5" />
                  End
                </button>
              )}
            </div>
          </div>

          {LANG_MAP[lang] && !LANG_MAP[lang].sarvamVoiceNative && (
            <div className="mt-3 inline-flex items-center rounded-full border border-amber-400/30 bg-amber-500/15 px-2.5 py-1 text-[10px] font-medium text-amber-200">
              WhatsApp + Text Beta · Native voice rolling out
            </div>
          )}

          {blocked && (
            <div className="mt-4 flex items-center gap-2 rounded-xl border border-rose-500/30 bg-rose-500/15 px-3.5 py-2.5 text-xs text-rose-200">
              <Ban className="h-4 w-4 shrink-0 text-rose-400" />
              <span>
                <strong className="text-white">Call blocked by guardrail:</strong>{' '}
                {complianceResult.reasons.join(' · ')}
              </span>
            </div>
          )}
        </div>

        {/* Conversation Surface */}
        <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-card">
          <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3">
            <span className="text-xs font-semibold text-slate-700">
              Conversation Transcript{' '}
              <span className="ml-1 font-normal text-slate-400">· Turn {turnNumber}</span>
            </span>
            <span className="font-mono text-[10px] font-semibold uppercase tracking-wide text-slate-500">
              {telemetry?.engine || (backendOnline ? 'API Connected' : 'Smart Demo')}
            </span>
          </div>

          <div className="h-[290px] space-y-3.5 overflow-y-auto bg-[#FAFAFB] p-5">
            {messages.length === 0 ? (
              <div className="flex h-full flex-col items-center justify-center text-center">
                <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-2xl bg-slate-100 text-slate-500">
                  <AudioLines className="h-5 w-5" />
                </div>
                <p className="text-sm font-semibold text-slate-800">
                  {blocked ? 'Calling paused by compliance rules' : 'Ready to start voice session'}
                </p>
                <p className="mt-1 max-w-xs text-xs text-slate-500">
                  Tap <strong>Start Call</strong> for Turn-1 RPV disclosure, or test any parent response below.
                </p>
              </div>
            ) : (
              messages.map((m, idx) => (
                <div
                  key={idx}
                  className={`flex ${m.role === 'ai' ? 'justify-start' : 'justify-end'}`}
                >
                  <div
                    className={`max-w-[82%] rounded-2xl px-4 py-2.5 text-[13px] leading-relaxed ${
                      m.role === 'ai'
                        ? 'rounded-tl-sm border border-slate-200/80 bg-white text-slate-800 shadow-card'
                        : 'rounded-tr-sm bg-[#0F172A] text-white'
                    }`}
                  >
                    <p
                      className={`mb-1 text-[10px] font-medium ${
                        m.role === 'ai' ? 'text-teal-700' : 'text-slate-400'
                      }`}
                    >
                      {m.role === 'ai' ? 'ShikshaSetu AI' : student.parent_name} · {m.time}
                    </p>
                    <p>{m.text}</p>
                  </div>
                </div>
              ))
            )}
            {isThinking && (
              <div className="flex justify-start">
                <div className="rounded-2xl border border-slate-200 bg-white px-4 py-2 text-xs text-slate-500">
                  Listening & extracting intent...
                </div>
              </div>
            )}
            <div ref={chatEndRef} />
          </div>

          {/* Quick Scenario Chips */}
          <div className="border-t border-slate-100 bg-white px-5 py-3">
            <p className="mb-2 text-[10px] font-semibold uppercase tracking-widest text-slate-400">
              Quick Demo Scenarios
            </p>
            <div className="flex flex-wrap gap-1.5">
              {QUICK_SCENARIOS.map((sc) => (
                <button
                  key={sc.id}
                  disabled={blocked}
                  onClick={() => handleParentMessage(sc.text)}
                  className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-700 transition hover:border-teal-400 hover:bg-teal-50 hover:text-teal-800 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  {sc.label}
                </button>
              ))}
            </div>
          </div>

          {/* Input Bar */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleParentMessage(inputText);
            }}
            className="flex items-center gap-2 border-t border-slate-100 bg-white p-3.5"
          >
            <button
              type="button"
              disabled={blocked}
              onClick={toggleMic}
              className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl transition disabled:opacity-40 ${
                isListening
                  ? 'animate-pulse bg-rose-600 text-white'
                  : 'border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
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
                    ? 'Listening to microphone...'
                    : 'Type or speak parent reply...'
              }
              className="flex-1 rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-sm text-slate-800 outline-none transition placeholder:text-slate-400 focus:border-teal-500 focus:bg-white disabled:opacity-50"
            />
            <button
              type="submit"
              disabled={blocked}
              className="flex h-10 items-center gap-1.5 rounded-xl bg-slate-900 px-4 text-xs font-semibold text-white transition hover:bg-teal-700 disabled:opacity-40"
            >
              <Send className="h-3.5 w-3.5" /> Send
            </button>
          </form>
        </div>

        {/* Clean Telemetry Strip */}
        <div className="rounded-2xl border border-slate-200/80 bg-white px-5 py-4 shadow-card">
          <div className="mb-3 flex items-center justify-between">
            <p className="text-[11px] font-semibold uppercase tracking-widest text-slate-400">
              AI Decision Telemetry
            </p>
            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-teal-700">
              <ShieldCheck className="h-3.5 w-3.5" /> RPV & Guardrails ON
            </span>
          </div>
          {telemetry ? (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div>
                <p className="text-[10px] font-medium uppercase text-slate-400">Intent</p>
                <p className="mt-0.5 font-mono text-xs font-semibold text-slate-900">
                  {telemetry.intent}
                </p>
              </div>
              <div>
                <p className="text-[10px] font-medium uppercase text-slate-400">Distress</p>
                <p
                  className={`mt-0.5 text-xs font-semibold ${
                    telemetry.distress_flag ? 'text-rose-600' : 'text-emerald-700'
                  }`}
                >
                  {telemetry.distress_flag ? 'Flagged · Paused' : 'None'}
                </p>
              </div>
              <div>
                <p className="text-[10px] font-medium uppercase text-slate-400">PTP / Split</p>
                <p className="mt-0.5 flex items-center gap-1 text-xs font-semibold text-slate-800">
                  <Calendar className="h-3 w-3 text-slate-400" />
                  {telemetry.ptp_date || (telemetry.split_offered ? '50/50 Split' : '—')}
                </p>
              </div>
              <div>
                <p className="text-[10px] font-medium uppercase text-slate-400">Routing</p>
                <p
                  className={`mt-0.5 text-xs font-semibold ${
                    telemetry.escalate_to_principal ? 'text-rose-600' : 'text-slate-700'
                  }`}
                >
                  {telemetry.escalate_to_principal ? 'Principal Queue' : 'Automated'}
                </p>
              </div>
            </div>
          ) : (
            <p className="text-xs text-slate-400">
              Live intent classification, distress detection, and PTP dates appear here during a call.
            </p>
          )}
        </div>
      </div>

      {/* Right 5 cols: Sleek Parent WhatsApp Preview */}
      <div className="flex flex-col items-center xl:col-span-5">
        <div className="w-full max-w-[356px] rounded-[2.6rem] border-[9px] border-[#0B1120] bg-[#0B1120] shadow-phone">
          <div className="flex items-center justify-between px-6 pb-2 pt-2.5 text-[10px] font-semibold text-white">
            <span className="tabular-nums">{String(simulatedHour).padStart(2, '0')}:15</span>
            <div className="h-4 w-20 rounded-full bg-slate-900" />
            <div className="flex items-center gap-1">
              <Wifi className="h-3 w-3" />
              <Battery className="h-3.5 w-3.5" />
            </div>
          </div>

          <div className="flex items-center gap-2.5 bg-[#075E54] px-4 py-3 text-white">
            <div className="flex h-8 w-8 items-center justify-center rounded-full bg-teal-300 text-xs font-bold text-[#042F2E]">
              SS
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs font-bold">{SCHOOL_INFO.name}</p>
              <p className="text-[10px] text-emerald-100/90">Verified Utility Account</p>
            </div>
          </div>

          <div className="h-[520px] space-y-2.5 overflow-y-auto rounded-b-[2rem] bg-[#EAE4DC] p-3.5">
            {whatsappItems.length === 0 ? (
              <div className="mt-28 rounded-xl bg-white/95 p-4 text-center shadow-sm">
                <p className="text-xs font-semibold text-slate-800">
                  Parent WhatsApp Preview
                </p>
                <p className="mt-1 text-[11px] leading-relaxed text-slate-500">
                  UPI payment links, 50/50 split cards, and receipt confirmations appear here live during the call.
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
                        Fee Link · {student.student_name}
                      </p>
                      <p className="text-[11px] text-slate-600">
                        Due:{' '}
                        <span className="font-mono font-bold text-slate-900">
                          {formatINR(item.amount)}
                        </span>
                        <br />
                        VPA: <span className="font-mono text-[10px]">{SCHOOL_INFO.upi_vpa}</span>
                      </p>
                      {!paidSimulated ? (
                        <div className="space-y-1.5 pt-1">
                          <button
                            onClick={() => simulatePayment(item.amount, false)}
                            className="flex w-full items-center justify-center gap-1 rounded-lg bg-[#008069] py-2 text-[11px] font-bold text-white transition hover:bg-[#016a57]"
                          >
                            <IndianRupee className="h-3.5 w-3.5" />
                            Pay {formatINR(item.amount)} via UPI
                          </button>
                          {item.splitOffered && (
                            <button
                              onClick={() => simulatePayment(item.half, true)}
                              className="flex w-full items-center justify-center gap-1 rounded-lg border border-teal-200 bg-teal-50 py-1.5 text-[11px] font-semibold text-teal-800 transition hover:bg-teal-100"
                            >
                              Pay 50% ({formatINR(item.half)}) · 0% Interest
                            </button>
                          )}
                        </div>
                      ) : (
                        <div className="flex items-center gap-1 rounded-lg bg-emerald-50 p-2 text-[11px] font-semibold text-emerald-700">
                          <CheckCircle2 className="h-3.5 w-3.5" /> Payment settled
                        </div>
                      )}
                    </div>
                  )}

                  {item.type === 'utr' && (
                    <div className="space-y-1">
                      <p className="font-bold text-sky-700">UTR Verification Logged</p>
                      <p className="text-[11px] text-slate-600">
                        Ref: <span className="font-mono font-semibold">{item.utr}</span>. Reminders paused while Accounts Desk verifies.
                      </p>
                    </div>
                  )}

                  {item.type === 'distress' && (
                    <div className="space-y-1">
                      <p className="flex items-center gap-1 font-bold text-rose-700">
                        <AlertTriangle className="h-3.5 w-3.5" /> Reminders Paused
                      </p>
                      <p className="text-[11px] text-slate-600">
                        Hum aapki sthiti samajhte hain. Automated calls band kar diye gaye hain. Principal ma'am aapki sahayata ke liye sampark karengi.
                      </p>
                    </div>
                  )}

                  {item.type === 'breakup' && (
                    <div className="space-y-1.5">
                      <p className="font-bold text-slate-900">Itemized Fee Breakup</p>
                      <div className="space-y-1 rounded-lg bg-slate-50 p-2 text-[11px]">
                        <div className="flex justify-between">
                          <span>Tuition Fee</span>
                          <span className="font-mono font-semibold">
                            {formatINR(Math.max(item.total - 500, 0))}
                          </span>
                        </div>
                        <div className="flex justify-between">
                          <span>Lab / Activity Fund</span>
                          <span className="font-mono font-semibold">
                            {formatINR(Math.min(500, item.total))}
                          </span>
                        </div>
                        <div className="flex justify-between border-t border-slate-200 pt-1 font-bold">
                          <span>Total</span>
                          <span className="font-mono">{formatINR(item.total)}</span>
                        </div>
                      </div>
                    </div>
                  )}

                  {item.type === 'opt_out' && (
                    <div className="space-y-1">
                      <p className="font-bold text-slate-800">Opt-Out Confirmed</p>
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
                        <span className="font-mono font-bold">{formatINR(item.amount)}</span>
                      </p>
                      <p className="font-mono text-[10px] text-emerald-700">{item.ref}</p>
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
        <p className="mt-3 text-center text-[11px] text-slate-400">
          {SCHOOL_INFO.grievance_officer}
        </p>
      </div>
    </div>
  );
}
