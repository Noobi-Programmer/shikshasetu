// Native integration with ShikshaSetu Voice FastAPI backend (Vite proxies /api -> localhost:8000)
// Falls back cleanly to offline Smart Demo Mode if the backend is not running.

export function formatINR(amount) {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(amount || 0);
}

async function fetchJson(url, options = {}, timeoutMs = 4000) {
  const controller = new AbortController();
  const id = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      ...options,
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        ...(options.headers || {}),
      },
    });
    clearTimeout(id);
    if (!res.ok) {
      const errBody = await res.json().catch(() => ({}));
      const err = new Error(errBody.detail || `HTTP ${res.status}`);
      err.status = res.status;
      throw err;
    }
    return await res.json();
  } catch (err) {
    clearTimeout(id);
    throw err;
  }
}

export async function getHealth() {
  return fetchJson('/api/health', {}, 2500);
}

export async function getStudents() {
  return fetchJson('/api/students');
}

export async function getEscalations() {
  return fetchJson('/api/escalations');
}

export async function getAnalytics() {
  return fetchJson('/api/analytics');
}

export async function checkCompliance(studentId, simulatedHour = 11) {
  return fetchJson(
    `/api/compliance/check?student_id=${encodeURIComponent(studentId)}&simulated_hour=${simulatedHour}`
  );
}

export async function resetDemoDatabase() {
  return fetchJson('/api/demo/reset', { method: 'POST' });
}

export async function sendVoiceTurn({ student_id, utterance, language, turn_number }) {
  return fetchJson('/api/voice-turn', {
    method: 'POST',
    body: JSON.stringify({
      student_id,
      utterance,
      language,
      turn_number,
    }),
  }, 15000);
}

export async function synthesizeTts({ text, language }) {
  return fetchJson('/api/tts', {
    method: 'POST',
    body: JSON.stringify({ text, language }),
  }, 12000);
}

export async function recordCallLog(payload) {
  return fetchJson('/api/call-logs', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function getCallLogs() {
  return fetchJson('/api/call-logs');
}

export async function getPolicy() {
  return fetchJson('/api/policy');
}

export async function updatePolicy(payload) {
  return fetchJson('/api/policy', {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
}

export async function importStudents(payload) {
  if (payload instanceof FormData) {
    const controller = new AbortController();
    const id = setTimeout(() => controller.abort(), 8000);
    try {
      const res = await fetch('/api/students/import', {
        method: 'POST',
        body: payload,
        signal: controller.signal,
      });
      clearTimeout(id);
      if (!res.ok) {
        const errBody = await res.json().catch(() => ({}));
        throw new Error(errBody.detail || `HTTP ${res.status}`);
      }
      return await res.json();
    } catch (err) {
      clearTimeout(id);
      throw err;
    }
  }
  return fetchJson('/api/students/import', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function resolveEscalation(escalationId, payload) {
  return fetchJson(`/api/escalations/${encodeURIComponent(escalationId)}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export async function updatePayment(paymentId, payload) {
  return fetchJson(`/api/payments/${encodeURIComponent(paymentId)}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

function addDaysISO(days) {
  const d = new Date('2026-12-20T10:00:00');
  d.setDate(d.getDate() + days);
  return d.toISOString().split('T')[0];
}

export function offlineVoiceFallback(student, utterance, language, turnNumber = 1) {
  const text = (utterance || '').toLowerCase();
  const firstName = (student.parent_name || 'Parent').split(' ')[0];
  const half = Math.floor((student.due || 0) / 2);

  if (/stop|opt out|call mat|do not call|nahi call/.test(text)) {
    return {
      ok: true,
      intent: 'opt_out',
      reply_text: `Bilkul ${firstName} ji, maine aapka voice-call opt-out record kar liya hai. Ab aage se sirf WhatsApp par gentle reminders bheje jayenge.`,
      ptp_date: null,
      utr_number: null,
      distress_flag: false,
      split_offered: false,
      send_upi_link: false,
      escalate_to_principal: false,
      engine: 'offline-demo',
    };
  }

  if (/hospital|medical|emergency|bimari|bimar|job|naukri|mushkil|paise nahi|afford/.test(text)) {
    return {
      ok: true,
      intent: 'distress',
      reply_text: `Yeh sunkar dukh hua ${firstName} ji. Kripya pehle parivar ka dhyan rakhein. Maine saare automated reminders rok diye hain aur Principal ma'am ko note bhej diya hai. Agar chahein toh zero-interest 50/50 split (${formatINR(half)} × 2) bhi available hai.`,
      ptp_date: addDaysISO(14),
      utr_number: null,
      distress_flag: true,
      split_offered: true,
      send_upi_link: false,
      escalate_to_principal: true,
      engine: 'offline-demo',
    };
  }

  if (/extra|charge|kyun|why|dispute|galat|samajh nahi|500/.test(text)) {
    return {
      ok: true,
      intent: 'dispute',
      reply_text: `Bilkul sahi sawaal hai ${firstName} ji. Extra charge aksar Term-2 Lab/Activity fee hoti hai. Zero confusion ke liye maine yeh case Accounts Head ko escalate kar diya hai aur itemized breakup WhatsApp par bhej diya hai.`,
      ptp_date: null,
      utr_number: null,
      distress_flag: false,
      split_offered: false,
      send_upi_link: false,
      escalate_to_principal: true,
      engine: 'offline-demo',
    };
  }

  if (/already paid|paid|bhej diya|kar diya|phonepe|gpay|paytm|utr/.test(text)) {
    const match = utterance.match(/\b\d{8,14}\b/);
    return {
      ok: true,
      intent: 'already_paid',
      reply_text: `Dhanyavaad ${firstName} ji! Maine aapka UTR claim (${match ? match[0] : 'pending screenshot'}) note kar liya hai aur reminders rok diye hain. Accounts desk aaj verify karke receipt bhej dega.`,
      ptp_date: null,
      utr_number: match ? match[0] : 'PENDING-UTR',
      distress_flag: false,
      split_offered: false,
      send_upi_link: false,
      escalate_to_principal: false,
      engine: 'offline-demo',
    };
  }

  if (/link|whatsapp|upi|qr|pay now/.test(text)) {
    return {
      ok: true,
      intent: 'upi_request',
      reply_text: `Done ${firstName} ji! Maine Meta Utility Template ke zariye aapke WhatsApp par ${formatINR(student.due)} ka secure UPI link bhej diya hai.`,
      ptp_date: addDaysISO(0),
      utr_number: null,
      distress_flag: false,
      split_offered: false,
      send_upi_link: true,
      escalate_to_principal: false,
      engine: 'offline-demo',
    };
  }

  if (/agle hafte|next week|salary|tankhwah|tareekh|split|half|kist/.test(text)) {
    const ptpDate = addDaysISO(7);
    return {
      ok: true,
      intent: 'ptp',
      reply_text: `Bilkul ${firstName} ji, maine ${ptpDate} ko Promise-to-Pay schedule kar diya hai. Suvidha ke liye aap bina kisi loan ke 50/50 split (${formatINR(half)} abhi + ${formatINR(student.due - half)} ${ptpDate} ko) bhi chun sakte hain.`,
      ptp_date: ptpDate,
      utr_number: null,
      distress_flag: false,
      split_offered: true,
      send_upi_link: true,
      escalate_to_principal: false,
      engine: 'offline-demo',
    };
  }

  if (turnNumber === 1) {
    return {
      ok: true,
      intent: 'rpv_disclosure',
      reply_text: `Namaste! Main Saraswati Vidya Mandir ke accounts desk se AI sahayak bol rahi hoon; yeh call quality ke liye record ho rahi hai. Kya main ${student.parent_name} ji se baat kar rahi hoon?`,
      ptp_date: null,
      utr_number: null,
      distress_flag: false,
      split_offered: false,
      send_upi_link: false,
      escalate_to_principal: false,
      engine: 'offline-demo',
    };
  }

  return {
    ok: true,
    intent: 'upi_request',
    reply_text: `Shukriya ${firstName} ji. Maine WhatsApp par ${formatINR(student.due)} ka UPI link aur 50/50 split option bhej diya hai.`,
    ptp_date: null,
    utr_number: null,
    distress_flag: false,
    split_offered: true,
    send_upi_link: true,
    escalate_to_principal: false,
    engine: 'offline-demo',
  };
}

let activeAudioInstance = null;

const SPEECH_LOCALE_MAP = {
  hi: 'hi-IN',
  hinglish: 'hi-IN',
  en: 'en-IN',
  bn: 'bn-IN',
  gu: 'gu-IN',
  kn: 'kn-IN',
  ml: 'ml-IN',
  mr: 'mr-IN',
  or: 'or-IN',
  pa: 'pa-IN',
  ta: 'ta-IN',
  te: 'te-IN',
  as: 'as-IN',
  ne: 'ne-NP',
  ur: 'ur-IN',
};

export function formatForSpeech(text) {
  if (!text) return '';
  return String(text).replace(/\b\d{6,18}\b/g, (match, offset, full) => {
    const before = full.slice(Math.max(0, offset - 6), offset);
    const after = full.slice(offset + match.length, offset + match.length + 2);
    if ((before.endsWith('-') || after.startsWith('-')) && (match.length === 2 || match.length === 4)) {
      return match;
    }
    if (/(?:₹|Rs\.?)\s*$/i.test(before)) {
      return match;
    }
    return match.split('').join(', ');
  });
}

export function stopActiveAudio() {
  if (activeAudioInstance) {
    try {
      activeAudioInstance.pause();
      activeAudioInstance.currentTime = 0;
    } catch {
      // ignore
    }
    activeAudioInstance = null;
  }
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      // ignore
    }
  }
}

export function speakText(text, lang) {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return 'no-voice';
  const targetLocale = SPEECH_LOCALE_MAP[(lang || 'hi').toLowerCase()] || 'hi-IN';
  const prefix = targetLocale.split('-')[0].toLowerCase();
  try {
    const voices = window.speechSynthesis.getVoices() || [];
    const exactMatch = voices.find((v) => v.lang && v.lang.toLowerCase() === targetLocale.toLowerCase());
    const prefixMatch = voices.find((v) => v.lang && v.lang.toLowerCase().startsWith(prefix));
    const chosen = exactMatch || prefixMatch;

    if (!chosen && prefix !== 'en') {
      console.warn(`[TTS] No local browser voice installed for locale '${targetLocale}'. Skipping speech to avoid wrong-language gibberish.`);
      return 'no-voice';
    }

    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(formatForSpeech(text));
    u.lang = targetLocale;
    if (chosen) u.voice = chosen;
    u.rate = 0.96;
    window.speechSynthesis.speak(u);
    return 'browser-fallback';
  } catch (err) {
    console.warn('[TTS] speechSynthesis failed:', err);
    return 'no-voice';
  }
}

export function playVoiceReply(audioBase64, fallbackText, lang, audioMime = 'audio/wav') {
  stopActiveAudio();
  if (audioBase64) {
    try {
      const mime = audioMime || 'audio/wav';
      const audio = new Audio(`data:${mime};base64,${audioBase64}`);
      activeAudioInstance = audio;
      audio.play().catch((err) => {
        console.warn('[TTS] Sarvam audio playback failed, falling back to browser TTS:', err);
        speakText(fallbackText, lang);
      });
      return 'sarvam';
    } catch (err) {
      console.warn('[TTS] Audio construction failed:', err);
    }
  }
  return speakText(fallbackText, lang);
}
