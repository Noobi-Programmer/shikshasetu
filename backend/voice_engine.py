import json
import os
import re
from datetime import datetime, timedelta
from typing import Any
from urllib.parse import quote_plus

import httpx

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
    match = re.search(r"\b\d{10,16}\b", text)
    return match.group(0) if match else None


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
    split_ratio = str(policy.get("split_ratio", "50/50"))
    min_rate = float(policy.get("min_on_time_rate", 0.70))
    auto_split = bool(policy.get("auto_split_enabled", True))
    pause_on_distress = bool(policy.get("pause_on_distress", True))
    full_upi = build_upi_link(student_name, amount_due)

    # Turn 1: AI + recording disclosure + Right-Party Verification BEFORE quoting dues
    if turn_number <= 1 and any(k in lower for k in ["hello", "start", "namaste", "hi", "call start", "ring"]):
        reply = (
            f"Namaste! Main Saraswati Vidya Mandir se AI sahayak bol rahi hoon, yeh call record ho rahi hai. Kya main {parent_name} ji se baat kar rahi hoon?"
            if language != "en"
            else f"Hello! This is the AI assistant from Saraswati Vidya Mandir, and this call is recorded. Am I speaking with {parent_name}?"
        )
        return {
            "reply_text": reply,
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
            "reply_text": (
                f"Bilkul {fname} ji, ab se aapko call nahi aayegi. Zaroorat hone par sirf WhatsApp par message bheja jayega."
                if language != "en"
                else f"Understood, {fname}. We will stop voice calls and only send essential updates on WhatsApp."
            ),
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
        if language == "en":
            split_hint = ", and you are welcome to pay in two easy parts whenever ready." if eligible_split else "."
            reply = (
                f"I am really sorry to hear that, {fname}—family comes first. "
                f"I am pausing all reminders right now; Principal ma'am will reach out personally{split_hint}"
            )
        else:
            split_hint = ", aur aap chahein toh fees do hisson mein de sakte hain." if eligible_split else "."
            reply = (
                f"{fname} ji, yeh sunkar bahut dukh hua—parivar sabse pehle hai. "
                f"Main abhi saare reminders rok rahi hoon; Principal ma'am khud aapse baat kar lengi{split_hint}"
            )
        return {
            "reply_text": reply,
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
            "reply_text": (
                f"Maaf kijiye {fname} ji, hum fee breakup abhi check karwa lete hain. "
                "Reminders rok diye hain—Accounts Desk aaj hi aapse clear detail share karega."
                if language != "en"
                else f"Sorry about the confusion, {fname}. I have paused reminders and asked our Accounts Desk to share the itemized fee breakup today."
            ),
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
        if utr:
            return {
                "reply_text": (
                    f"Bahut dhanyavaad {fname} ji! Maine UTR {utr} note kar liya hai; Accounts team verify karke WhatsApp par receipt bhej degi."
                ),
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
        return {
            "reply_text": (
                f"Dhanyavaad {fname} ji, main abhi check karwa leti hoon. Kripya apna 12-digit UTR number ya screenshot WhatsApp par bhej dijiyega."
            ),
            "intent": "already_paid",
            "ptp_date": None,
            "distress_flag": False,
            "utr_number": None,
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
            "reply_text": (
                f"Ji zaroor {fname} ji! Maine {student_name} ki {_inr(amount_due)} fee ka secure UPI link WhatsApp par bhej diya hai."
                if language != "en"
                else f"Certainly, {fname}. I have sent the secure UPI link for {student_name}'s {_inr(amount_due)} fee on WhatsApp."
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
            "reply_text": (
                f"Dhanyavaad {fname} ji, maine {ptp_date} ka note kar liya hai. Aapki suvidha ke liye WhatsApp par secure UPI link bhej diya hai."
                if language != "en"
                else f"Thank you, {fname}. I have noted {ptp_date} and sent the secure UPI link on WhatsApp for convenience."
            ),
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

    prefix = "Namaste! Main Saraswati Vidya Mandir se AI sahayak bol rahi hoon, yeh call record ho rahi hai. " if turn_number <= 1 else ""
    return {
        "reply_text": f"{prefix}Kya main {parent_name} ji se baat kar rahi hoon?",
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


async def _try_sarvam_tts(text: str, language: str) -> str | None:
    api_key = os.getenv("SARVAM_API_KEY", "").strip()
    if not api_key:
        return None
    target_lang = SARVAM_LOCALE_MAP.get(language.lower().strip())
    if not target_lang:
        # Non-Sarvam scheduled language: skip HTTP call to avoid HTTP 400
        return None
    try:
        async with httpx.AsyncClient(timeout=4.0) as client:
            res = await client.post(
                "https://api.sarvam.ai/text-to-speech",
                headers={"api-subscription-key": api_key, "Content-Type": "application/json"},
                json={"inputs": [text], "target_language_code": target_lang, "model": "bulbul:v2"},
            )
            if res.status_code != 200:
                return None
            audios = res.json().get("audios") or []
            return audios[0] if audios else None
    except Exception:
        return None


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
    result["audio_base64"] = await _try_sarvam_tts(result["reply_text"], language)
    return result
