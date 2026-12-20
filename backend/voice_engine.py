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


def check_calling_window(simulated_hour: int | None = None) -> dict[str, Any]:
    start_hour = int(os.getenv("ALLOWED_CALL_START_HOUR", "8"))
    end_hour = int(os.getenv("ALLOWED_CALL_END_HOUR", "19"))
    hour = simulated_hour if simulated_hour is not None else datetime.now().hour
    within = start_hour <= hour < end_hour
    return {
        "within_calling_hours": within,
        "window": f"{start_hour:02d}:00-{end_hour:02d}:00 IST",
        "evaluated_hour": hour,
        "simulated": simulated_hour is not None,
    }


def build_upi_link(student_name: str, amount: int) -> str:
    note = quote_plus(f"School fee for {student_name}")
    school = quote_plus("ShikshaSetu Public School")
    return f"upi://pay?pa=fees@shikshasetu&pn={school}&am={amount}&cu=INR&tn={note}"


def extract_utr(text: str) -> str | None:
    match = re.search(r"\b\d{10,16}\b", text)
    return match.group(0) if match else None


def _next_friday_iso() -> str:
    today = datetime.now()
    days_ahead = (4 - today.weekday()) % 7
    if days_ahead == 0:
        days_ahead = 7
    return (today + timedelta(days=days_ahead)).strftime("%Y-%m-%d")


def _fallback_turn(
    parent_name: str,
    student_name: str,
    amount_due: int,
    utterance: str,
    language: str,
    turn_number: int,
    past_on_time_rate: float,
) -> dict[str, Any]:
    lower = utterance.lower().strip()
    half_amount = amount_due // 2
    full_upi = build_upi_link(student_name, amount_due)

    # Turn 1 must disclose AI + call recording and perform Right-Party Verification BEFORE quoting dues
    if turn_number <= 1 and any(k in lower for k in ["hello", "start", "namaste", "hi", "call start", "ring"]):
        reply = (
            f"Namaste! Main ShikshaSetu Public School ke accounts desk se AI sahayak bol rahi hoon, "
            f"aur yeh call quality aur record ke liye record ki ja rahi hai. "
            f"Kya main {parent_name} ji se baat kar rahi hoon?"
        ) if language != "en" else (
            f"Hello! I am the AI assistant calling from ShikshaSetu Public School's accounts desk. "
            f"This call is being recorded for quality purposes. May I confirm I am speaking with {parent_name}?"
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

    # Opt-out guardrail
    if any(k in lower for k in ["stop", "mat call", "don't call", "band karo", "press 9", "opt out"]):
        return {
            "reply_text": (
                f"Bilkul {parent_name} ji, main samajh gayi. Ab se aapko call nahi aayegi, "
                "sirf Meta-approved neutral WhatsApp fee reminder bheja jayega. Dhanyavaad."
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

    # Distress / medical / family emergency
    if any(k in lower for k in ["hospital", "emergency", "bimar", "beemar", "naukri", "job", "paise nahi", "problem", "kharcha", "hardship", "shop"]):
        eligible_split = past_on_time_rate >= 0.70
        split_line = (
            f" Kyunki aapka past payment record accha raha hai, school-approved 50/50 split "
            f"(₹{half_amount} abhi aur ₹{amount_due - half_amount} 15 din baad) ka option bhi uplabdh hai — bina kisi credit check ke."
            if eligible_split
            else ""
        )
        return {
            "reply_text": (
                f"{parent_name} ji, mujhe sunkar bahut afsos hua. Aap bilkul chinta mat kijiye — "
                f"aapke parivar ki sthiti sabse pehle hai. Main automated reminders turant rok rahi hoon "
                f"aur Principal ji ko ek vinamra brief bhej rahi hoon.{split_line}"
            ),
            "intent": "distress",
            "ptp_date": None,
            "distress_flag": True,
            "utr_number": None,
            "send_upi_link": eligible_split,
            "split_offered": eligible_split,
            "escalate_to_principal": True,
            "upi_link": build_upi_link(student_name, half_amount) if eligible_split else None,
            "engine": "fallback",
        }

    # Fee dispute
    if any(k in lower for k in ["extra", "zyada", "galat", "wrong", "dispute", "charge", "kyun laga", "bus fee"]):
        return {
            "reply_text": (
                f"Maaf kijiye {parent_name} ji, agar fee breakup mein koi confusion hai toh hum ise turant verify karenge. "
                "Maine automated reminders pause kar diye hain aur aapki query Accounts Desk aur Principal office ko escalate kar di hai."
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
                    f"Bahut dhanyavaad {parent_name} ji! Maine aapka UTR number {utr} note kar liya hai. "
                    "Accounts team verify karke WhatsApp par receipt bhej degi."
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
                f"Dhanyavaad {parent_name} ji! Kya aap apna 12-digit UTR number share kar sakte hain? "
                "Maine WhatsApp par UTR verification link bhi bhej diya hai."
            ),
            "intent": "already_paid",
            "ptp_date": None,
            "distress_flag": False,
            "utr_number": None,
            "send_upi_link": True,
            "split_offered": False,
            "escalate_to_principal": False,
            "upi_link": full_upi,
            "engine": "fallback",
        }

    # Direct UPI link request
    if any(k in lower for k in ["link", "upi", "qr", "whatsapp", "bhej do"]) and not any(
        k in lower for k in ["friday", "agle", "next week", "monday", "tarikh", "de dunga", "kal"]
    ):
        return {
            "reply_text": (
                f"Ji zaroor {parent_name} ji! Maine {student_name} ki ₹{amount_due} ki school fee ke liye "
                "neutral WhatsApp Utility Template ke saath secure UPI link bhej diya hai."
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
                f"Bahut accha {parent_name} ji, dhanyavaad! Maine {ptp_date} ko ₹{amount_due} ka "
                "Promise-to-Pay note kar liya hai. Aasani ke liye maine WhatsApp par secure UPI link bhej diya hai."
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

    # Default polite RPV + reminder
    prefix = (
        "Namaste! Main ShikshaSetu Public School ke accounts desk se AI sahayak bol rahi hoon "
        "(yeh call record ki ja rahi hai). "
        if turn_number <= 1
        else ""
    )
    return {
        "reply_text": (
            f"{prefix}Kya main {parent_name} ji se baat kar rahi hoon? "
            "Verification ke baad hi main fee details share karungi."
        ),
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
) -> dict[str, Any] | None:
    api_key = os.getenv("GEMINI_API_KEY", "").strip()
    if not api_key:
        return None

    system_prompt = f"""You are ShikshaSetu Voice AI, a warm, empathetic school accounts desk assistant for ShikshaSetu Public School.
Strict Compliance Rules:
1. If turn_number == 1, disclose that you are an AI assistant, that the call is being recorded, and perform Right-Party Verification (confirm speaking with {parent_name}) BEFORE quoting any overdue rupee amount.
2. NEVER threaten withholding report cards, exams, or contacting relatives.
3. Speak concisely (2-3 short sentences) in language '{language}'.
4. Output STRICT JSON with keys:
   reply_text (string),
   intent (one of: rpv_disclosure, ptp, already_paid, distress, upi_request, dispute, opt_out),
   ptp_date (YYYY-MM-DD or null),
   distress_flag (boolean),
   utr_number (string or null),
   send_upi_link (boolean),
   split_offered (boolean; only true for distress when past_on_time_rate >= 0.70),
   escalate_to_principal (boolean).
Context: student={student_name}, parent={parent_name}, due_inr={amount_due}, turn_number={turn_number}, past_on_time_rate={past_on_time_rate}.
"""
    url = f"https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key={api_key}"
    payload = {
        "contents": [
            {"role": "user", "parts": [{"text": f"{system_prompt}\nParent said: {utterance}"}]}
        ],
        "generationConfig": {"responseMimeType": "application/json", "temperature": 0.2},
    }

    try:
        async with httpx.AsyncClient(timeout=4.0) as client:
            res = await client.post(url, json=payload)
            if res.status_code != 200:
                return None
            data = res.json()
            text = data["candidates"][0]["content"]["parts"][0]["text"]
            parsed = json.loads(text)
            intent = parsed.get("intent", "rpv_disclosure")
            if intent not in ALLOWED_INTENTS:
                intent = "rpv_disclosure"
            split_offered = bool(parsed.get("split_offered", False)) and past_on_time_rate >= 0.70
            send_upi = bool(parsed.get("send_upi_link", False))
            upi_amt = amount_due // 2 if split_offered else amount_due
            return {
                "reply_text": str(parsed.get("reply_text", "")),
                "intent": intent,
                "ptp_date": parsed.get("ptp_date"),
                "distress_flag": bool(parsed.get("distress_flag", False)),
                "utr_number": parsed.get("utr_number"),
                "send_upi_link": send_upi,
                "split_offered": split_offered,
                "escalate_to_principal": bool(parsed.get("escalate_to_principal", False)),
                "upi_link": build_upi_link(student_name, upi_amt) if send_upi else None,
                "engine": "gemini-2.5-flash",
            }
    except Exception:
        return None


async def _try_sarvam_tts(text: str, language: str) -> str | None:
    api_key = os.getenv("SARVAM_API_KEY", "").strip()
    if not api_key:
        return None
    target_lang = "en-IN" if language == "en" else "hi-IN"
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
) -> dict[str, Any]:
    result = await _try_gemini(
        parent_name, student_name, amount_due, utterance, language, turn_number, past_on_time_rate
    )
    if not result or not result.get("reply_text"):
        result = _fallback_turn(
            parent_name, student_name, amount_due, utterance, language, turn_number, past_on_time_rate
        )
    audio_b64 = await _try_sarvam_tts(result["reply_text"], language)
    result["audio_base64"] = audio_b64
    return result
