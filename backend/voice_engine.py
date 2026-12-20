import json
import os
import re
from datetime import datetime, timedelta
from pathlib import Path
from typing import Any
from urllib.parse import quote_plus

import httpx
from dotenv import load_dotenv

_ROOT_ENV = Path(__file__).resolve().parent.parent / ".env"
_BACKEND_ENV = Path(__file__).resolve().parent / ".env"
if _ROOT_ENV.exists():
    load_dotenv(_ROOT_ENV)
if _BACKEND_ENV.exists():
    load_dotenv(_BACKEND_ENV, override=True)

ALLOWED_INTENTS = {
    "rpv_disclosure",
    "ptp",
    "already_paid",
    "distress",
    "upi_request",
    "dispute",
    "opt_out",
}


def check_calling_window(
    simulated_hour: int | None = None,
    start_hour: int | None = None,
    end_hour: int | None = None,
) -> dict[str, Any]:
    s_hour = start_hour if start_hour is not None else int(os.getenv("ALLOWED_CALL_START_HOUR", "8"))
    e_hour = end_hour if end_hour is not None else int(os.getenv("ALLOWED_CALL_END_HOUR", "19"))
    hour = simulated_hour if simulated_hour is not None else datetime.now().hour
    within = s_hour <= hour < e_hour
    return {
        "within_calling_hours": within,
        "window": f"{s_hour:02d}:00-{e_hour:02d}:00 IST",
        "evaluated_hour": hour,
        "simulated": simulated_hour is not None,
    }


def _inr(amount: int) -> str:
    return f"₹{amount:,}"


def build_upi_link(student_name: str, amount: int) -> str:
    note = quote_plus(f"School fee for {student_name}")
    school = quote_plus("Saraswati Vidya Mandir, Indore")
    return f"upi://pay?pa=fees.svm@upi&pn={school}&am={amount}&cu=INR&tn={note}"


def extract_utr(text: str) -> str | None:
    match = re.search(r"\b\d{8,18}\b", text)
    return match.group(0) if match else None


def format_for_tts(text: str) -> str:
    """Expand 6-18 digit runs (like UTRs) into comma-space separated digits for TTS.
    Leaves currency values (preceded by ₹ / Rs) and ISO dates (YYYY-MM-DD) untouched.
    """
    def _replace(match: re.Match[str]) -> str:
        start, end = match.span()
        before = text[max(0, start - 6):start]
        after = text[end:end + 2]
        # Skip ISO dates like 2026-12-20
        if (before.endswith("-") or after.startswith("-")) and len(match.group(0)) in {2, 4}:
            return match.group(0)
        if re.search(r"(?:₹|Rs\.?)\s*$", before, flags=re.IGNORECASE):
            return match.group(0)
        return ", ".join(match.group(0))

    return re.sub(r"\b\d{6,18}\b", _replace, text)


def _next_friday_iso() -> str:
    today = datetime.now()
    days_ahead = (4 - today.weekday()) % 7
    if days_ahead == 0:
        days_ahead = 7
    return (today + timedelta(days=days_ahead)).strftime("%Y-%m-%d")


def _split_first_amount(amount_due: int, split_ratio: str) -> int:
    try:
        p1, p2 = [float(x.strip()) for x in split_ratio.split("/")]
        return int(round(amount_due * (p1 / (p1 + p2))))
    except Exception:
        return amount_due // 2


def _first_name(full_name: str) -> str:
    return full_name.strip().split()[0] if full_name.strip() else "ji"


def _localized_reply(language: str, key: str, **kw: Any) -> str:
    lang = language.lower().strip()
    if lang == "ta":
        templates = {
            "rpv": "வணக்கம்! நான் Saraswati Vidya Mandir கணக்குத் துறையிலிருந்து AI உதவியாளர் பேசுகிறேன்; இந்த அழைப்பு பதிவு செய்யப்படுகிறது. நான் {parent_name} அவர்களுடன் பேசுகிறேனா?",
            "opt_out": "சரி {fname}, இனி உங்களுக்கு அழைப்புகள் வராது. அவசியமானால் மட்டும் WhatsApp-ல் தகவல் அனுப்பப்படும்.",
            "distress": "{fname}, இதைக்கேட்டு வருத்தமாக உள்ளது—குடும்பம் தான் முக்கியம். அனைத்து நினைவூட்டல்களையும் நிறுத்துகிறேன்; முதல்வர் அவர்கள் உங்களுடன் நேரடியாகப் பேசுவார்கள்{split_hint}",
            "dispute": "மன்னிக்கவும் {fname}, கட்டண விவரத்தை உடனே சரிபார்க்கிறோம். நினைவூட்டல்களை நிறுத்திவிட்டேன்; கணக்குத் துறை இன்று தெளிவான விவரம் அனுப்பும்.",
            "already_paid_utr": "மிக்க நன்றி {fname}! UTR {utr} பதிவு செய்யப்பட்டுள்ளது; சரிபார்த்து WhatsApp-ல் ரசீது அனுப்புகிறோம்.",
            "already_paid_no_utr": "நன்றி {fname}, உடனே சரிபார்க்கிறேன். உங்கள் 12-இலக்க UTR எண் அல்லது ஸ்கிரீன்ஷாட்டை WhatsApp-ல் அனுப்புங்கள்.",
            "upi_request": "நிச்சயம் {fname}! {student_name} அவர்களின் {amount} கட்டணத்திற்கான பாதுகாப்பான UPI லிங்கை WhatsApp-ல் அனுப்பிவிட்டேன்.",
            "ptp": "நன்றி {fname}, {ptp_date} தேதியை குறித்துக்கொண்டேன். உங்கள் வசதிக்காக WhatsApp-ல் பாதுகாப்பான UPI லிங்கை அனுப்பியுள்ளேன்.",
        }
        return templates[key].format(**kw)
    if lang == "kn":
        templates = {
            "rpv": "ನಮಸ್ಕಾರ! ನಾನು Saraswati Vidya Mandir ಅಕೌಂಟ್ಸ್ ಡೆಸ್ಕ್‌ನಿಂದ AI ಸಹಾಯಕಿ ಮಾತನಾಡುತ್ತಿದ್ದೇನೆ; ಈ ಕರೆಯನ್ನು ರೆಕಾರ್ಡ್ ಮಾಡಲಾಗುತ್ತಿದೆ. ನಾನು {parent_name} ಅವರೊಂದಿಗೆ ಮಾತನಾಡುತ್ತಿದ್ದೇನೆಯೇ?",
            "opt_out": "ಖಂಡಿತ {fname}, ಇನ್ನು ಮುಂದೆ ನಿಮಗೆ ಕರೆಗಳು ಬರುವುದಿಲ್ಲ. ಅಗತ್ಯವಿದ್ದರೆ ಮಾತ್ರ WhatsApp ಮೂಲಕ ಸಂದೇಶ ಕಳುಹಿಸಲಾಗುವುದು.",
            "distress": "{fname}, ಇದನ್ನು ಕೇಳಿ ಬೇಸರವಾಯಿತು—ಕುಟುಂಬವೇ ಮೊದಲು. ಎಲ್ಲಾ ಜ್ಞಾಪನೆಗಳನ್ನು ಈಗಲೇ ನಿಲ್ಲಿಸುತ್ತಿದ್ದೇನೆ; ಪ್ರಾಂಶುಪಾಲರು ನಿಮ್ಮೊಂದಿಗೆ ನೇರವಾಗಿ ಮಾತನಾಡುತ್ತಾರೆ{split_hint}",
            "dispute": "ಕ್ಷಮಿಸಿ {fname}, ಶುಲ್ಕದ ವಿವರವನ್ನು ತಕ್ಷಣ ಪರಿಶೀಲಿಸುತ್ತೇವೆ. ಜ್ಞಾಪನೆಗಳನ್ನು ನಿಲ್ಲಿಸಿದ್ದೇನೆ; ಅಕೌಂಟ್ಸ್ ಡೆಸ್ಕ್ ಇಂದು ಸ್ಪಷ್ಟ ವಿವರ ಕಳುಹಿಸುತ್ತದೆ.",
            "already_paid_utr": "ತುಂಬಾ ಧನ್ಯವಾದಗಳು {fname}! UTR {utr} ದಾಖಲಾಗಿದೆ; ಪರಿಶೀಲಿಸಿ WhatsApp ನಲ್ಲಿ ರಶೀದಿ ಕಳುಹಿಸುತ್ತೇವೆ.",
            "already_paid_no_utr": "ಧನ್ಯವಾದಗಳು {fname}, ಈಗಲೇ ಪರಿಶೀಲಿಸುತ್ತೇನೆ. ದಯವಿಟ್ಟು ನಿಮ್ಮ 12-ಅಂಕಿಯ UTR ಸಂಖ್ಯೆ ಅಥವಾ ಸ್ಕ್ರೀನ್‌ಶಾಟ್ ಅನ್ನು WhatsApp ನಲ್ಲಿ ಕಳುಹಿಸಿ.",
            "upi_request": "ಖಂಡಿತ {fname}! {student_name} ಅವರ {amount} ಶುಲ್ಕಕ್ಕಾಗಿ ಸುರಕ್ಷಿತ UPI ಲಿಂಕ್ ಅನ್ನು WhatsApp ನಲ್ಲಿ ಕಳುಹಿಸಿದ್ದೇನೆ.",
            "ptp": "ಧನ್ಯವಾದಗಳು {fname}, {ptp_date} ದಿನಾಂಕವನ್ನು ಗುರುತಿಸಿಕೊಂಡಿದ್ದೇನೆ. ನಿಮ್ಮ ಅನುಕೂಲಕ್ಕಾಗಿ WhatsApp ನಲ್ಲಿ ಸುರಕ್ಷಿತ UPI ಲಿಂಕ್ ಕಳುಹಿಸಿದ್ದೇನೆ.",
        }
        return templates[key].format(**kw)
    if lang == "en":
        templates = {
            "rpv": "Hello! This is the AI assistant from Saraswati Vidya Mandir, and this call is recorded. Am I speaking with {parent_name}?",
            "opt_out": "Understood, {fname}. We will stop voice calls and only send essential updates on WhatsApp.",
            "distress": "I am really sorry to hear that, {fname}—family comes first. I am pausing all reminders right now; Principal ma'am will reach out personally{split_hint}",
            "dispute": "Sorry about the confusion, {fname}. I have paused reminders and asked our Accounts Desk to share the itemized fee breakup today.",
            "already_paid_utr": "Thank you, {fname}! I have noted UTR {utr}; our Accounts team will verify and send the receipt on WhatsApp.",
            "already_paid_no_utr": "Thank you, {fname}, I will check this right away. Please share your 12-digit UTR number or screenshot on WhatsApp.",
            "upi_request": "Certainly, {fname}. I have sent the secure UPI link for {student_name}'s {amount} fee on WhatsApp.",
            "ptp": "Thank you, {fname}. I have noted {ptp_date} and sent the secure UPI link on WhatsApp for convenience.",
        }
        return templates[key].format(**kw)
    templates = {
        "rpv": "Namaste! Main Saraswati Vidya Mandir se AI sahayak bol rahi hoon, yeh call record ho rahi hai. Kya main {parent_name} ji se baat kar rahi hoon?",
        "opt_out": "Bilkul {fname} ji, ab se aapko call nahi aayegi. Zaroorat hone par sirf WhatsApp par message bheja jayega.",
        "distress": "{fname} ji, yeh sunkar bahut dukh hua—parivar sabse pehle hai. Main abhi saare reminders rok rahi hoon; Principal ma'am khud aapse baat kar lengi{split_hint}",
        "dispute": "Maaf kijiye {fname} ji, hum fee breakup abhi check karwa lete hain. Reminders rok diye hain—Accounts Desk aaj hi aapse clear detail share karega.",
        "already_paid_utr": "Bahut dhanyavaad {fname} ji! Maine UTR {utr} note kar liya hai; Accounts team verify karke WhatsApp par receipt bhej degi.",
        "already_paid_no_utr": "Dhanyavaad {fname} ji, main abhi check karwa leti hoon. Kripya apna 12-digit UTR number ya screenshot WhatsApp par bhej dijiyega.",
        "upi_request": "Ji zaroor {fname} ji! Maine {student_name} ki {amount} fee ka secure UPI link WhatsApp par bhej diya hai.",
        "ptp": "Dhanyavaad {fname} ji, maine {ptp_date} ka note kar liya hai. Aapki suvidha ke liye WhatsApp par secure UPI link bhej diya hai.",
    }
    return templates[key].format(**kw)


def _fallback_turn(
    parent_name: str,
    student_name: str,
    amount_due: int,
    utterance: str,
    language: str,
    turn_number: int,
    past_on_time_rate: float,
    policy: dict[str, Any],
) -> dict[str, Any]:
    lower = utterance.lower().strip()
    fname = _first_name(parent_name)
    min_rate = float(policy.get("min_on_time_rate", 0.70))
    auto_split = bool(policy.get("auto_split_enabled", True))
    pause_on_distress = bool(policy.get("pause_on_distress", True))
    full_upi = build_upi_link(student_name, amount_due)

    # Turn 1: AI + recording disclosure + Right-Party Verification BEFORE quoting dues
    if turn_number <= 1 and any(k in lower for k in ["hello", "start", "namaste", "hi", "call start", "ring"]):
        return {
            "reply_text": _localized_reply(language, "rpv", parent_name=parent_name),
            "intent": "rpv_disclosure",
            "ptp_date": None,
            "distress_flag": False,
            "utr_number": None,
            "send_upi_link": False,
            "split_offered": False,
            "escalate_to_principal": False,
            "upi_link": None,
            "engine": "fallback",
        }

    # Opt-out
    if any(k in lower for k in ["stop", "mat call", "don't call", "band karo", "press 9", "opt out"]):
        return {
            "reply_text": _localized_reply(language, "opt_out", fname=fname),
            "intent": "opt_out",
            "ptp_date": None,
            "distress_flag": False,
            "utr_number": None,
            "send_upi_link": False,
            "split_offered": False,
            "escalate_to_principal": False,
            "upi_link": None,
            "engine": "fallback",
        }

    # Distress / emergency — warm, human, NEVER recite policy % or show Pay Now button
    if any(k in lower for k in ["hospital", "emergency", "bimar", "beemar", "naukri", "job", "paise nahi", "problem", "kharcha", "hardship", "shop"]):
        eligible_split = auto_split and (past_on_time_rate >= min_rate)
        lang_norm = language.lower().strip()
        if not eligible_split:
            split_hint = "."
        elif lang_norm == "ta":
            split_hint = ", மேலும் விரும்பினால் கட்டணத்தை இரண்டு தவணைகளாகச் செலுத்தலாம்."
        elif lang_norm == "kn":
            split_hint = ", ಮತ್ತು ಬೇಕಾದರೆ ಶುಲ್ಕವನ್ನು ಎರಡು ಕಂತುಗಳಲ್ಲಿ ಪಾವತಿಸಬಹುದು."
        elif lang_norm == "en":
            split_hint = ", and you are welcome to pay in two easy parts whenever ready."
        else:
            split_hint = ", aur aap chahein toh fees do hisson mein de sakte hain."
        return {
            "reply_text": _localized_reply(language, "distress", fname=fname, split_hint=split_hint),
            "intent": "distress",
            "ptp_date": None,
            "distress_flag": True,
            "utr_number": None,
            "send_upi_link": False,
            "split_offered": eligible_split,
            "escalate_to_principal": pause_on_distress,
            "upi_link": None,
            "engine": "fallback",
        }

    # Fee dispute — warm pause, NO Pay Now button
    if any(k in lower for k in ["extra", "zyada", "galat", "wrong", "dispute", "charge", "kyun laga", "bus fee"]):
        return {
            "reply_text": _localized_reply(language, "dispute", fname=fname),
            "intent": "dispute",
            "ptp_date": None,
            "distress_flag": False,
            "utr_number": None,
            "send_upi_link": False,
            "split_offered": False,
            "escalate_to_principal": True,
            "upi_link": None,
            "engine": "fallback",
        }

    # Already paid / UTR
    if any(k in lower for k in ["paid", "kar diya", "bhej diya", "already", "utr", "gpay", "phonepe", "paytm"]):
        utr = extract_utr(utterance)
        reply = (
            _localized_reply(language, "already_paid_utr", fname=fname, utr=utr)
            if utr
            else _localized_reply(language, "already_paid_no_utr", fname=fname)
        )
        return {
            "reply_text": reply,
            "intent": "already_paid",
            "ptp_date": None,
            "distress_flag": False,
            "utr_number": utr,
            "send_upi_link": False,
            "split_offered": False,
            "escalate_to_principal": False,
            "upi_link": None,
            "engine": "fallback",
        }

    # Direct UPI link request
    if any(k in lower for k in ["link", "upi", "qr", "whatsapp", "bhej do"]) and not any(
        k in lower for k in ["friday", "agle", "next week", "monday", "tarikh", "de dunga", "kal"]
    ):
        return {
            "reply_text": _localized_reply(
                language, "upi_request", fname=fname, student_name=student_name, amount=_inr(amount_due)
            ),
            "intent": "upi_request",
            "ptp_date": None,
            "distress_flag": False,
            "utr_number": None,
            "send_upi_link": True,
            "split_offered": False,
            "escalate_to_principal": False,
            "upi_link": full_upi,
            "engine": "fallback",
        }

    # PTP capture
    if any(k in lower for k in ["agle", "next week", "friday", "monday", "tarikh", "de dunga", "pay on", "kal"]):
        ptp_date = (datetime.now() + timedelta(days=1)).strftime("%Y-%m-%d") if "kal" in lower else _next_friday_iso()
        return {
            "reply_text": _localized_reply(language, "ptp", fname=fname, ptp_date=ptp_date),
            "intent": "ptp",
            "ptp_date": ptp_date,
            "distress_flag": False,
            "utr_number": None,
            "send_upi_link": True,
            "split_offered": False,
            "escalate_to_principal": False,
            "upi_link": full_upi,
            "engine": "fallback",
        }

    return {
        "reply_text": _localized_reply(language, "rpv", parent_name=parent_name),
        "intent": "rpv_disclosure",
        "ptp_date": None,
        "distress_flag": False,
        "utr_number": None,
        "send_upi_link": False,
        "split_offered": False,
        "escalate_to_principal": False,
        "upi_link": None,
        "engine": "fallback",
    }


async def _try_gemini(
    parent_name: str,
    student_name: str,
    amount_due: int,
    utterance: str,
    language: str,
    turn_number: int,
    past_on_time_rate: float,
    policy: dict[str, Any],
) -> dict[str, Any] | None:
    api_key = os.getenv("GEMINI_API_KEY", "").strip()
    if not api_key:
        return None

    min_rate = float(policy.get("min_on_time_rate", 0.70))
    auto_split = bool(policy.get("auto_split_enabled", True))
    pause_on_distress = bool(policy.get("pause_on_distress", True))

    system_prompt = f"""You are the warm, natural AI assistant calling from Saraswati Vidya Mandir, Indore.
Rules:
1. Keep every reply to MAX 2 short, natural spoken sentences (25-35 words). Sound like a kind human phone call.
2. NEVER mention percentages, internal rules, credit checks, or "(policy >= 70%)" to the parent.
3. If turn_number == 1, disclose you are an AI assistant, the call is recorded, and confirm speaking with {parent_name} BEFORE quoting dues.
4. For distress or dispute, pause reminders, set send_upi_link=false, escalate_to_principal=true.
5. Output STRICT JSON: reply_text, intent (rpv_disclosure|ptp|already_paid|distress|upi_request|dispute|opt_out), ptp_date (YYYY-MM-DD|null), distress_flag (bool), utr_number (string|null), send_upi_link (bool), split_offered (bool), escalate_to_principal (bool).
Context: student={student_name}, parent={parent_name}, due_inr={amount_due}, lang={language}, turn={turn_number}, on_time_eligible={auto_split and past_on_time_rate >= min_rate}.
"""
    url = f"https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key={api_key}"
    payload = {
        "contents": [{"role": "user", "parts": [{"text": f"{system_prompt}\nParent: {utterance}"}]}],
        "generationConfig": {"responseMimeType": "application/json", "temperature": 0.3},
    }

    try:
        async with httpx.AsyncClient(timeout=4.0) as client:
            res = await client.post(url, json=payload)
            if res.status_code != 200:
                return None
            text = res.json()["candidates"][0]["content"]["parts"][0]["text"]
            parsed = json.loads(text)
            intent = parsed.get("intent", "rpv_disclosure")
            if intent not in ALLOWED_INTENTS:
                intent = "rpv_disclosure"
            is_pause = intent in {"distress", "dispute"}
            split_offered = bool(parsed.get("split_offered", False)) and auto_split and (past_on_time_rate >= min_rate)
            send_upi = False if is_pause else bool(parsed.get("send_upi_link", False))
            escalate = pause_on_distress if intent == "distress" else bool(parsed.get("escalate_to_principal", False))
            return {
                "reply_text": str(parsed.get("reply_text", "")),
                "intent": intent,
                "ptp_date": parsed.get("ptp_date"),
                "distress_flag": bool(parsed.get("distress_flag", False)) or intent == "distress",
                "utr_number": parsed.get("utr_number"),
                "send_upi_link": send_upi,
                "split_offered": split_offered,
                "escalate_to_principal": escalate,
                "upi_link": build_upi_link(student_name, amount_due) if send_upi else None,
                "engine": "gemini-2.5-flash",
            }
    except Exception:
        return None


SARVAM_LOCALE_MAP: dict[str, str] = {
    "hi": "hi-IN",
    "hinglish": "hi-IN",
    "en": "en-IN",
    "bn": "bn-IN",
    "gu": "gu-IN",
    "kn": "kn-IN",
    "ml": "ml-IN",
    "mr": "mr-IN",
    "or": "od-IN",  # Sarvam Bulbul uses od-IN for Odia
    "pa": "pa-IN",
    "ta": "ta-IN",
    "te": "te-IN",
}


async def synthesize_sarvam_tts(text: str, language: str) -> dict[str, Any]:
    formatted_text = format_for_tts(text)
    api_key = os.getenv("SARVAM_API_KEY", "").strip()
    if not api_key:
        print("[Sarvam TTS] SARVAM_API_KEY not set — falling back to browser TTS")
        return {
            "audio_base64": None,
            "audio_mime": None,
            "tts_engine": "browser-fallback",
            "formatted_text": formatted_text,
            "error": "SARVAM_API_KEY not configured",
        }
    target_lang = SARVAM_LOCALE_MAP.get(language.lower().strip())
    if not target_lang:
        print(f"[Sarvam TTS] Non-Sarvam language '{language}' — skipping HTTP call")
        return {
            "audio_base64": None,
            "audio_mime": None,
            "tts_engine": "browser-fallback",
            "formatted_text": formatted_text,
            "error": f"Language '{language}' not supported by Sarvam Bulbul",
        }
    payload = {
        "inputs": [formatted_text],
        "target_language_code": target_lang,
        "speaker": "anushka",
        "model": "bulbul:v2",
        "enable_preprocessing": True,
    }
    try:
        async with httpx.AsyncClient(timeout=10.0) as client:
            res = await client.post(
                "https://api.sarvam.ai/text-to-speech",
                headers={"api-subscription-key": api_key, "Content-Type": "application/json"},
                json=payload,
            )
            if res.status_code != 200:
                print(f"[Sarvam TTS] HTTP {res.status_code} ({target_lang}): {res.text[:500]}")
                return {
                    "audio_base64": None,
                    "audio_mime": None,
                    "tts_engine": "browser-fallback",
                    "formatted_text": formatted_text,
                    "error": f"HTTP {res.status_code}: {res.text[:200]}",
                }
            data = res.json()
            audios = data.get("audios") or []
            if not audios:
                print(f"[Sarvam TTS] Empty audios array ({target_lang}): {data}")
                return {
                    "audio_base64": None,
                    "audio_mime": None,
                    "tts_engine": "browser-fallback",
                    "formatted_text": formatted_text,
                    "error": "Empty audio response from Sarvam",
                }
            return {
                "audio_base64": audios[0],
                "audio_mime": "audio/wav",
                "tts_engine": "sarvam",
                "formatted_text": formatted_text,
                "error": None,
            }
    except Exception as exc:
        print(f"[Sarvam TTS] Exception ({target_lang}): {exc!r}")
        return {
            "audio_base64": None,
            "audio_mime": None,
            "tts_engine": "browser-fallback",
            "formatted_text": formatted_text,
            "error": str(exc),
        }


async def _try_sarvam_tts(text: str, language: str) -> str | None:
    res = await synthesize_sarvam_tts(text, language)
    return res["audio_base64"]


async def analyze_turn(
    parent_name: str,
    student_name: str,
    amount_due: int,
    utterance: str,
    language: str = "hinglish",
    turn_number: int = 1,
    past_on_time_rate: float = 0.80,
    policy: dict[str, Any] | None = None,
) -> dict[str, Any]:
    active_policy = policy or {
        "auto_split_enabled": True,
        "min_on_time_rate": 0.70,
        "split_ratio": "50/50",
        "max_split_gap_days": 15,
        "pause_on_distress": True,
    }
    result = await _try_gemini(
        parent_name, student_name, amount_due, utterance, language, turn_number, past_on_time_rate, active_policy
    )
    if not result or not result.get("reply_text"):
        result = _fallback_turn(
            parent_name, student_name, amount_due, utterance, language, turn_number, past_on_time_rate, active_policy
        )
    tts = await synthesize_sarvam_tts(result["reply_text"], language)
    result["audio_base64"] = tts["audio_base64"]
    result["audio_mime"] = tts["audio_mime"]
    result["tts_engine"] = tts["tts_engine"]
    return result
