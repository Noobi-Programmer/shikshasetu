import os
import re
from datetime import datetime, timedelta
from typing import Any
from urllib.parse import quote_plus


def check_calling_window() -> dict[str, Any]:
    start_hour = int(os.getenv("ALLOWED_CALL_START_HOUR", "8"))
    end_hour = int(os.getenv("ALLOWED_CALL_END_HOUR", "19"))
    current_hour = datetime.now().hour
    within = start_hour <= current_hour < end_hour
    return {
        "within_calling_hours": within,
        "window": f"{start_hour:02d}:00-{end_hour:02d}:00 IST",
        "current_hour": current_hour,
    }


def build_upi_link(student_name: str, amount: int) -> str:
    note = quote_plus(f"Fee for {student_name}")
    school = quote_plus("ShikshaSetu Public School")
    return f"upi://pay?pa=fees@shikshasetu&pn={school}&am={amount}&cu=INR&tn={note}"


def extract_utr(text: str) -> str | None:
    match = re.search(r"\b\d{10,16}\b", text)
    return match.group(0) if match else None


def analyze_turn(
    parent_name: str,
    student_name: str,
    amount_due: int,
    utterance: str,
    language: str = "hinglish",
) -> dict[str, Any]:
    lower = utterance.lower()
    half_amount = amount_due // 2
    upi_link = build_upi_link(student_name, amount_due)

    # 1. Opt-out / compliance guardrail
    if any(k in lower for k in ["stop", "mat call", "don't call", "band karo", "press 9"]):
        return {
            "reply_text": (
                f"Bilkul {parent_name} ji, main samajh gayi. Ab se aapko call nahi aayegi, "
                "sirf WhatsApp par fee reminder bheja jayega. Dhanyavaad."
            ),
            "intent": "opt_out",
            "ptp_date": None,
            "distress_flag": False,
            "utr_claimed": None,
            "send_upi_link": False,
            "split_offered": False,
            "escalated": False,
            "upi_link": None,
            "new_status": "opted_out",
        }

    # 2. Distress / medical or family emergency
    if any(k in lower for k in ["hospital", "emergency", "bimar", "beemar", "naukri", "job", "paise nahi", "problem"]):
        return {
            "reply_text": (
                f"{parent_name} ji, mujhe sunkar bahut afsos hua. Aap bilkul chinta mat kijiye — "
                f"aapke parivar ki sthiti sabse pehle hai. Main automated reminders rok rahi hoon aur "
                f"Principal ji ko ek vinamra note bhej rahi hoon. Agar convenient ho, toh school-approved "
                f"50/50 split (₹{half_amount} abhi aur ₹{amount_due - half_amount} 15 din baad) ka option bhi uplabdh hai."
            ),
            "intent": "distress_escalation",
            "ptp_date": None,
            "distress_flag": True,
            "utr_claimed": None,
            "send_upi_link": False,
            "split_offered": True,
            "escalated": True,
            "upi_link": build_upi_link(student_name, half_amount),
            "new_status": "escalated",
        }

    # 3. Fee dispute / extra charge
    if any(k in lower for k in ["extra", "zyada", "galat", "wrong", "dispute", "charge", "kyun laga"]):
        return {
            "reply_text": (
                f"Maaf kijiye {parent_name} ji, agar fee breakup mein koi confusion hai toh hum ise turant check karenge. "
                "Main aapki query Accounts Desk aur Principal office ko escalate kar rahi hoon — "
                "woh aapko aaj hi verified breakup share karenge."
            ),
            "intent": "fee_dispute",
            "ptp_date": None,
            "distress_flag": False,
            "utr_claimed": None,
            "send_upi_link": False,
            "split_offered": False,
            "escalated": True,
            "upi_link": None,
            "new_status": "escalated",
        }

    # 4. Already paid / UTR claim
    if any(k in lower for k in ["paid", "kar diya", "bhej diya", "already", "utr", "gpay", "phonepe", "paytm"]):
        utr = extract_utr(utterance)
        if utr:
            return {
                "reply_text": (
                    f"Bahut dhanyavaad {parent_name} ji! Maine aapka UTR number {utr} note kar liya hai. "
                    "Accounts team ise verify karke WhatsApp par receipt bhej degi."
                ),
                "intent": "utr_captured",
                "ptp_date": None,
                "distress_flag": False,
                "utr_claimed": utr,
                "send_upi_link": False,
                "split_offered": False,
                "escalated": False,
                "upi_link": None,
                "new_status": "verifying_utr",
            }
        return {
            "reply_text": (
                f"Dhanyavaad {parent_name} ji! Kya aap apna 12-digit UTR number share kar sakte hain "
                "ya WhatsApp par screenshot bhej sakte hain taaki hum turant receipt update kar sakein?"
            ),
            "intent": "utr_request",
            "ptp_date": None,
            "distress_flag": False,
            "utr_claimed": None,
            "send_upi_link": False,
            "split_offered": False,
            "escalated": False,
            "upi_link": None,
            "new_status": "verifying_utr",
        }

    # 5. Direct UPI link request
    if any(k in lower for k in ["link", "upi", "qr", "whatsapp", "bhej do"]):
        return {
            "reply_text": (
                f"Ji zaroor {parent_name} ji! Maine {student_name} ki ₹{amount_due} ki fee ke liye "
                "secure UPI payment link aapke WhatsApp par bhej diya hai. Dhanyavaad!"
            ),
            "intent": "send_upi_link",
            "ptp_date": None,
            "distress_flag": False,
            "utr_claimed": None,
            "send_upi_link": True,
            "split_offered": False,
            "escalated": False,
            "upi_link": upi_link,
            "new_status": "link_sent",
        }

    # 6. Promise-to-Pay (PTP) capture
    if any(k in lower for k in ["agle", "next week", "friday", "monday", "tarikh", "de dunga", "pay on", "kal"]):
        days_ahead = 1 if "kal" in lower else 7
        ptp_date = (datetime.now() + timedelta(days=days_ahead)).strftime("%Y-%m-%d")
        return {
            "reply_text": (
                f"Bahut accha {parent_name} ji, dhanyavaad! Maine {ptp_date} ko ₹{amount_due} ka "
                "Promise-to-Pay note kar liya hai. Main abhi WhatsApp par UPI link bhej rahi hoon "
                "taaki aapko payment karne mein aasani ho."
            ),
            "intent": "ptp_capture",
            "ptp_date": ptp_date,
            "distress_flag": False,
            "utr_claimed": None,
            "send_upi_link": True,
            "split_offered": False,
            "escalated": False,
            "upi_link": upi_link,
            "new_status": "ptp_scheduled",
        }

    # Default polite school desk greeting / fallback
    return {
        "reply_text": (
            f"Namaste {parent_name} ji, main ShikshaSetu Public School ke accounts desk se AI sahayak bol rahi hoon. "
            f"{student_name} ki ₹{amount_due} ki monthly fee pending hai. Kya main WhatsApp par UPI link bhej doon, "
            "ya aap batana chahenge ki kab tak payment convenient rahega?"
        ),
        "intent": "reminder_prompt",
        "ptp_date": None,
        "distress_flag": False,
        "utr_claimed": None,
        "send_upi_link": False,
        "split_offered": False,
        "escalated": False,
        "upi_link": None,
        "new_status": "pending",
    }
