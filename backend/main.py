import csv
import io
import json
import os
from collections import Counter
from pathlib import Path
from typing import Any, Literal

from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException, Query, Request
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from db import (
    build_compliance_audit,
    get_conn,
    get_policy,
    init_db,
    new_id,
    reset_db,
    rows_to_dicts,
    save_policy,
)
from voice_engine import analyze_turn, build_upi_link, check_calling_window, synthesize_sarvam_tts

_ROOT_ENV = Path(__file__).resolve().parent.parent / ".env"
_BACKEND_ENV = Path(__file__).resolve().parent / ".env"
if _ROOT_ENV.exists():
    load_dotenv(_ROOT_ENV)
if _BACKEND_ENV.exists():
    load_dotenv(_BACKEND_ENV, override=True)

app = FastAPI(title="FeeSetu API", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


class VoiceTurnRequest(BaseModel):
    student_id: str
    utterance: str
    language: str | None = None
    turn_number: int = 1


class TtsRequest(BaseModel):
    text: str
    language: str = "hi"


class CallLogCreateRequest(BaseModel):
    student_id: str
    parent_utterance: str
    ai_reply: str
    intent: str
    ptp_date: str | None = None
    utr_number: str | None = None
    distress_flag: bool = False
    split_offered: bool = False
    send_upi_link: bool = False
    escalate_to_principal: bool = False
    engine: str = "fallback"


class EscalationUpdateRequest(BaseModel):
    status: Literal["open", "resolved"]
    resolution_note: str | None = None


class PaymentUpdateRequest(BaseModel):
    status: Literal["pending", "verifying_utr", "ptp_scheduled", "scheduled", "paid"]
    utr_number: str | None = None


class WhatsAppUpiRequest(BaseModel):
    student_id: str
    amount: int | None = Field(default=None, gt=0)
    lang: Literal["hi", "hinglish", "en"] | None = None
    utr_request: bool = False


class CsvImportRequest(BaseModel):
    csv_text: str


class PolicyUpdateRequest(BaseModel):
    auto_split_enabled: bool | None = None
    min_on_time_rate: float | None = None
    split_ratio: str | None = None
    max_split_gap_days: int | None = None
    pause_on_distress: bool | None = None
    calling_window_start: int | None = None
    calling_window_end: int | None = None


@app.on_event("startup")
def on_startup() -> None:
    init_db()


def _bucket_risk(days_overdue: int) -> str:
    if days_overdue <= 7:
        return "gentle"
    if days_overdue <= 30:
        return "negotiate"
    return "escalate"


def _record_call_log_with_side_effects(
    conn: Any,
    payload: CallLogCreateRequest,
    student: Any,
    policy: dict[str, Any],
) -> dict[str, Any]:
    call_id = new_id("CALL")
    audit = build_compliance_audit(
        calling_window_start=policy["calling_window_start"],
        calling_window_end=policy["calling_window_end"],
        ai_recording_disclosed=True,
    )
    conn.execute(
        """
        INSERT INTO call_logs
        (id, student_id, parent_utterance, ai_reply, intent, ptp_date, utr_number,
         distress_flag, split_offered, send_upi_link, escalate_to_principal, engine, compliance_audit)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            call_id,
            payload.student_id,
            payload.parent_utterance,
            payload.ai_reply,
            payload.intent,
            payload.ptp_date,
            payload.utr_number,
            int(payload.distress_flag),
            int(payload.split_offered),
            int(payload.send_upi_link),
            int(payload.escalate_to_principal),
            payload.engine,
            json.dumps(audit),
        ),
    )

    status_map = {
        "ptp": "ptp_scheduled",
        "already_paid": "verifying_utr",
        "distress": "escalated",
        "dispute": "escalated",
        "upi_request": "link_sent",
        "opt_out": "opted_out",
    }
    new_status = status_map.get(payload.intent, student["status"])
    new_opt_out = 1 if payload.intent == "opt_out" else int(student["opt_out"])
    conn.execute(
        """
        UPDATE students
        SET status = ?,
            opt_out = ?,
            ptp_date = COALESCE(?, ptp_date),
            utr_claimed = COALESCE(?, utr_claimed)
        WHERE id = ?
        """,
        (new_status, new_opt_out, payload.ptp_date, payload.utr_number, payload.student_id),
    )

    escalation_id = None
    if payload.escalate_to_principal or payload.distress_flag or payload.intent == "dispute":
        reason = "distress" if payload.distress_flag or payload.intent == "distress" else "dispute"
        summary = (
            f"Parent reported: \"{payload.parent_utterance[:140]}\""
            + (
                f" • {policy['split_ratio']} split offered (₹{student['due'] // 2} × 2, {policy['max_split_gap_days']}d gap)."
                if payload.split_offered
                else ""
            )
        )
        existing = conn.execute(
            "SELECT id FROM escalations WHERE student_id = ? AND status = 'open' LIMIT 1",
            (payload.student_id,),
        ).fetchone()
        if existing:
            escalation_id = existing["id"]
            conn.execute(
                """
                UPDATE escalations
                SET call_log_id = ?, reason = ?, summary = ?, updated_at = CURRENT_TIMESTAMP
                WHERE id = ?
                """,
                (call_id, reason, summary, escalation_id),
            )
        else:
            escalation_id = new_id("ESC")
            conn.execute(
                """
                INSERT INTO escalations (id, student_id, call_log_id, reason, summary, status)
                VALUES (?, ?, ?, ?, ?, 'open')
                """,
                (escalation_id, payload.student_id, call_id, reason, summary),
            )

    payment_ids: list[str] = []
    if payload.split_offered:
        half = int(student["due"]) // 2
        p1, p2 = new_id("PAY"), new_id("PAY")
        conn.execute(
            "INSERT INTO payments (id, student_id, amount, kind, status, due_date) VALUES (?, ?, ?, 'part_1', 'pending', ?)",
            (p1, payload.student_id, half, payload.ptp_date),
        )
        conn.execute(
            "INSERT INTO payments (id, student_id, amount, kind, status, due_date) VALUES (?, ?, ?, 'part_2', 'scheduled', ?)",
            (p2, payload.student_id, int(student["due"]) - half, None),
        )
        payment_ids.extend([p1, p2])
    elif payload.utr_number:
        pid = new_id("PAY")
        conn.execute(
            "INSERT INTO payments (id, student_id, amount, kind, status, utr_number) VALUES (?, ?, ?, 'full', 'verifying_utr', ?)",
            (pid, payload.student_id, int(student["due"]), payload.utr_number),
        )
        payment_ids.append(pid)
    elif payload.intent == "ptp":
        pid = new_id("PAY")
        conn.execute(
            "INSERT INTO payments (id, student_id, amount, kind, status, due_date) VALUES (?, ?, ?, 'full', 'ptp_scheduled', ?)",
            (pid, payload.student_id, int(student["due"]), payload.ptp_date),
        )
        payment_ids.append(pid)
    elif payload.send_upi_link:
        pid = new_id("PAY")
        conn.execute(
            "INSERT INTO payments (id, student_id, amount, kind, status, due_date) VALUES (?, ?, ?, 'full', 'pending', ?)",
            (pid, payload.student_id, int(student["due"]), payload.ptp_date),
        )
        payment_ids.append(pid)

    return {
        "call_log_id": call_id,
        "escalation_id": escalation_id,
        "payment_ids": payment_ids,
        "new_status": new_status,
        "compliance_audit": audit,
    }


@app.get("/api/health")
def health() -> dict[str, Any]:
    policy = get_policy()
    return {
        "ok": True,
        "service": "feesetu-api",
        "providers": {
            "gemini_configured": bool(os.getenv("GEMINI_API_KEY", "").strip()),
            "sarvam_configured": bool(os.getenv("SARVAM_API_KEY", "").strip()),
        },
        "compliance": check_calling_window(
            start_hour=policy["calling_window_start"],
            end_hour=policy["calling_window_end"],
        ),
    }


@app.get("/api/policy")
def read_policy() -> dict[str, Any]:
    return {"ok": True, "policy": get_policy()}


@app.put("/api/policy")
def update_policy_endpoint(payload: PolicyUpdateRequest) -> dict[str, Any]:
    updates = {k: v for k, v in payload.model_dump().items() if v is not None}
    if "min_on_time_rate" in updates:
        updates["min_on_time_rate"] = max(0.0, min(1.0, float(updates["min_on_time_rate"])))
    if "max_split_gap_days" in updates:
        updates["max_split_gap_days"] = max(1, min(60, int(updates["max_split_gap_days"])))
    if "calling_window_start" in updates:
        updates["calling_window_start"] = max(0, min(23, int(updates["calling_window_start"])))
    if "calling_window_end" in updates:
        updates["calling_window_end"] = max(1, min(24, int(updates["calling_window_end"])))
    return {"ok": True, "policy": save_policy(updates)}


@app.get("/api/students")
def list_students() -> dict[str, Any]:
    conn = get_conn()
    rows = conn.execute("SELECT * FROM students ORDER BY id ASC").fetchall()
    conn.close()
    return {"ok": True, "students": rows_to_dicts(rows)}


@app.post("/api/students/import")
async def import_students(request: Request) -> dict[str, Any]:
    content_type = request.headers.get("content-type", "")
    raw_rows: list[dict[str, Any]] = []

    if "multipart/form-data" in content_type:
        form = await request.form()
        upload = form.get("file")
        if not upload or not hasattr(upload, "read"):
            raise HTTPException(status_code=400, detail="Missing CSV file field 'file'")
        data = (await upload.read()).decode("utf-8-sig")
        raw_rows = list(csv.DictReader(io.StringIO(data)))
    else:
        body = await request.json()
        if isinstance(body, list):
            raw_rows = body
        elif isinstance(body, dict) and isinstance(body.get("students"), list):
            raw_rows = body["students"]
        else:
            raise HTTPException(status_code=400, detail="Provide a JSON array, {'students': [...]}, or CSV upload")

    if not raw_rows:
        raise HTTPException(status_code=400, detail="No rows found to import")

    conn = get_conn()
    existing_count = conn.execute("SELECT COUNT(*) FROM students").fetchone()[0]
    imported: list[dict[str, Any]] = []
    for idx, r in enumerate(raw_rows, start=1):
        student_name = str(r.get("student_name") or r.get("Student Name") or r.get("name") or f"Imported Student {idx}").strip()
        parent_name = str(r.get("parent_name") or r.get("Parent Name") or r.get("parent") or "Parent").strip()
        class_name = str(r.get("class_name") or r.get("Class") or "Class 8A").strip()
        phone = str(r.get("phone") or r.get("Phone") or "+91-9800000000").strip()
        due = int(float(r.get("due") or r.get("amount_due") or r.get("Amount Due") or 2000))
        days_overdue = int(float(r.get("days_overdue") or r.get("Days Overdue") or 5))
        lang = str(r.get("lang") or r.get("language") or "hinglish").strip().lower()
        if lang not in {"hi", "en", "hinglish"}:
            lang = "hinglish"
        past_rate = float(r.get("past_on_time_rate") or 0.80)
        risk = _bucket_risk(days_overdue)
        sid = str(r.get("id") or f"STU-{existing_count + idx:03d}")

        conn.execute(
            """
            INSERT OR REPLACE INTO students
            (id, student_name, class_name, parent_name, phone, due, days_overdue,
             lang, risk, status, opt_out, consent_given, past_on_time_rate)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', 0, 1, ?)
            """,
            (sid, student_name, class_name, parent_name, phone, due, days_overdue, lang, risk, past_rate),
        )
        imported.append({"id": sid, "student_name": student_name, "due": due, "days_overdue": days_overdue, "risk": risk})

    conn.commit()
    conn.close()
    return {"ok": True, "imported_count": len(imported), "imported": imported}


@app.post("/api/students/import-csv")
def import_students_csv(payload: CsvImportRequest) -> dict[str, Any]:
    text = payload.csv_text.strip()
    if not text:
        raise HTTPException(status_code=400, detail="csv_text is empty")

    reader = csv.DictReader(io.StringIO(text))
    required = {"student_name", "class_name", "parent_name", "phone", "due", "days_overdue"}
    if not reader.fieldnames or not required.issubset({f.strip() for f in reader.fieldnames}):
        raise HTTPException(
            status_code=400,
            detail=f"CSV must include columns: {', '.join(sorted(required))}",
        )

    imported: list[str] = []
    skipped = 0
    conn = get_conn()
    try:
        for row in reader:
            name = (row.get("student_name") or "").strip()
            if not name:
                skipped += 1
                continue
            try:
                due = int(float((row.get("due") or "0").strip()))
                days = int(float((row.get("days_overdue") or "0").strip()))
            except ValueError:
                skipped += 1
                continue
            if due <= 0:
                skipped += 1
                continue

            student_id = (row.get("id") or "").strip() or new_id("STU")
            lang = (row.get("lang") or "hinglish").strip().lower()
            if lang not in {"hi", "hinglish", "en"}:
                lang = "hinglish"
            risk = (row.get("risk") or _bucket_risk(days)).strip().lower()
            if risk not in {"gentle", "negotiate", "escalate"}:
                risk = _bucket_risk(days)
            opt_out = 1 if (row.get("opt_out") or "").strip().lower() in {"1", "true", "yes"} else 0
            consent = 0 if (row.get("consent_given") or "1").strip().lower() in {"0", "false", "no"} else 1
            try:
                past_rate = max(0.0, min(1.0, float((row.get("past_on_time_rate") or "0.80").strip())))
            except ValueError:
                past_rate = 0.80

            conn.execute(
                """
                INSERT INTO students
                (id, student_name, class_name, parent_name, phone, due, days_overdue,
                 lang, risk, status, opt_out, consent_given, past_on_time_rate)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?)
                ON CONFLICT(id) DO UPDATE SET
                    student_name = excluded.student_name,
                    class_name = excluded.class_name,
                    parent_name = excluded.parent_name,
                    phone = excluded.phone,
                    due = excluded.due,
                    days_overdue = excluded.days_overdue,
                    lang = excluded.lang,
                    risk = excluded.risk,
                    opt_out = excluded.opt_out,
                    consent_given = excluded.consent_given,
                    past_on_time_rate = excluded.past_on_time_rate
                """,
                (
                    student_id,
                    name,
                    (row.get("class_name") or "").strip(),
                    (row.get("parent_name") or "").strip(),
                    (row.get("phone") or "").strip(),
                    due,
                    days,
                    lang,
                    risk,
                    opt_out,
                    consent,
                    past_rate,
                ),
            )
            imported.append(student_id)
        conn.commit()
    finally:
        conn.close()

    return {"ok": True, "imported_count": len(imported), "skipped": skipped, "student_ids": imported}


@app.get("/api/compliance/check")
def compliance_check(
    student_id: str = Query(...),
    simulated_hour: int | None = Query(None, ge=0, le=23),
) -> dict[str, Any]:
    conn = get_conn()
    student = conn.execute("SELECT * FROM students WHERE id = ?", (student_id,)).fetchone()
    policy = get_policy(conn)
    conn.close()
    if not student:
        raise HTTPException(status_code=404, detail="Student not found")

    window = check_calling_window(
        simulated_hour,
        start_hour=policy["calling_window_start"],
        end_hour=policy["calling_window_end"],
    )
    opt_out = bool(student["opt_out"])
    reasons: list[str] = []
    if opt_out:
        reasons.append("TRAI/DPDP Opt-Out active — WhatsApp-only communication allowed")
    if not window["within_calling_hours"]:
        reasons.append(f"Blocked by RBI {window['window']} window ({window['evaluated_hour']:02d}:00 IST)")

    return {
        "ok": True,
        "student_id": student_id,
        "allowed": len(reasons) == 0,
        "opt_out": opt_out,
        "within_calling_hours": window["within_calling_hours"],
        "window": window["window"],
        "evaluated_hour": window["evaluated_hour"],
        "reasons": reasons,
    }


@app.get("/api/call-logs")
def list_call_logs() -> dict[str, Any]:
    conn = get_conn()
    policy = get_policy(conn)
    rows = conn.execute(
        """
        SELECT c.*, s.student_name, s.parent_name, s.class_name, s.due
        FROM call_logs c
        JOIN students s ON s.id = c.student_id
        ORDER BY c.created_at DESC, c.rowid DESC
        LIMIT 100
        """
    ).fetchall()
    conn.close()
    default_audit = build_compliance_audit(
        calling_window_start=policy["calling_window_start"],
        calling_window_end=policy["calling_window_end"],
    )
    logs: list[dict[str, Any]] = []
    for r in rows:
        item = dict(r)
        raw_audit = item.get("compliance_audit")
        if raw_audit:
            try:
                item["compliance_audit"] = json.loads(raw_audit)
            except Exception:
                item["compliance_audit"] = default_audit
        else:
            item["compliance_audit"] = default_audit
        logs.append(item)
    return {"ok": True, "logs": logs}


@app.post("/api/call-logs")
def create_call_log(payload: CallLogCreateRequest) -> dict[str, Any]:
    conn = get_conn()
    student = conn.execute("SELECT * FROM students WHERE id = ?", (payload.student_id,)).fetchone()
    if not student:
        conn.close()
        raise HTTPException(status_code=404, detail="Student not found")
    policy = get_policy(conn)
    effects = _record_call_log_with_side_effects(conn, payload, student, policy)
    conn.commit()
    conn.close()
    return {"ok": True, **effects}


@app.get("/api/escalations")
def list_escalations() -> dict[str, Any]:
    conn = get_conn()
    rows = conn.execute(
        """
        SELECT e.*, s.student_name, s.parent_name, s.class_name, s.phone, s.due
        FROM escalations e
        JOIN students s ON s.id = e.student_id
        ORDER BY e.updated_at DESC, e.rowid DESC
        """
    ).fetchall()
    conn.close()
    return {"ok": True, "escalations": rows_to_dicts(rows)}


@app.patch("/api/escalations/{escalation_id}")
def update_escalation(escalation_id: str, payload: EscalationUpdateRequest) -> dict[str, Any]:
    conn = get_conn()
    try:
        existing = conn.execute("SELECT * FROM escalations WHERE id = ?", (escalation_id,)).fetchone()
        if not existing:
            raise HTTPException(status_code=404, detail="Escalation not found")
        summary = existing["summary"]
        if payload.resolution_note:
            note = payload.resolution_note.strip()
            if note and note not in summary:
                summary = f"{summary} • Resolution: {note}"
        conn.execute(
            "UPDATE escalations SET status = ?, summary = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?",
            (payload.status, summary, escalation_id),
        )
        conn.commit()
        row = conn.execute(
            """
            SELECT e.*, s.student_name, s.parent_name, s.class_name, s.phone, s.due
            FROM escalations e
            JOIN students s ON s.id = e.student_id
            WHERE e.id = ?
            """,
            (escalation_id,),
        ).fetchone()
        return {"ok": True, "escalation": dict(row)}
    finally:
        conn.close()


@app.get("/api/payments")
def list_payments(status: str | None = Query(None)) -> dict[str, Any]:
    conn = get_conn()
    try:
        if status:
            rows = conn.execute(
                """
                SELECT p.*, s.student_name, s.parent_name, s.class_name
                FROM payments p
                JOIN students s ON s.id = p.student_id
                WHERE p.status = ?
                ORDER BY p.created_at DESC, p.rowid DESC
                """,
                (status,),
            ).fetchall()
        else:
            rows = conn.execute(
                """
                SELECT p.*, s.student_name, s.parent_name, s.class_name
                FROM payments p
                JOIN students s ON s.id = p.student_id
                ORDER BY p.created_at DESC, p.rowid DESC
                """
            ).fetchall()
        return {"ok": True, "payments": rows_to_dicts(rows)}
    finally:
        conn.close()


@app.patch("/api/payments/{payment_id}")
def update_payment(payment_id: str, payload: PaymentUpdateRequest) -> dict[str, Any]:
    conn = get_conn()
    try:
        existing = conn.execute("SELECT * FROM payments WHERE id = ?", (payment_id,)).fetchone()
        if not existing:
            raise HTTPException(status_code=404, detail="Payment not found")
        conn.execute(
            "UPDATE payments SET status = ?, utr_number = COALESCE(?, utr_number) WHERE id = ?",
            (payload.status, payload.utr_number, payment_id),
        )
        if payload.status == "paid":
            unpaid = conn.execute(
                "SELECT COUNT(*) FROM payments WHERE student_id = ? AND status != 'paid'",
                (existing["student_id"],),
            ).fetchone()[0]
            if unpaid == 0:
                conn.execute("UPDATE students SET status = 'paid' WHERE id = ?", (existing["student_id"],))
        conn.commit()
        updated = conn.execute("SELECT * FROM payments WHERE id = ?", (payment_id,)).fetchone()
        return {"ok": True, "payment": dict(updated)}
    finally:
        conn.close()


@app.post("/api/integrations/whatsapp-upi")
def send_whatsapp_upi(payload: WhatsAppUpiRequest) -> dict[str, Any]:
    conn = get_conn()
    try:
        student = conn.execute("SELECT * FROM students WHERE id = ?", (payload.student_id,)).fetchone()
        if not student:
            raise HTTPException(status_code=404, detail="Student not found")
    finally:
        conn.close()

    amount = int(payload.amount if payload.amount is not None else student["due"])
    lang = payload.lang or student["lang"]
    upi_link = build_upi_link(student["student_name"], amount)

    if payload.utr_request:
        preview = (
            f"Hello {student['parent_name']} ji, to verify the ₹{amount:,} fee payment "
            f"for {student['student_name']} ({student['class_name']}), please reply with "
            "your 12-digit UTR number or screenshot."
            if lang == "en"
            else f"Namaste {student['parent_name']} ji, {student['student_name']} "
            f"({student['class_name']}) ki ₹{amount:,} payment verify karne ke liye "
            "kripya 12-digit UTR number ya screenshot yahan reply karein."
        )
    elif lang == "en":
        preview = (
            f"Hello {student['parent_name']} ji, here is the secure UPI link for "
            f"{student['student_name']}'s school fee of ₹{amount:,}: {upi_link} "
            "(Reply STOP for WhatsApp-only reminders.)"
        )
    else:
        preview = (
            f"Namaste {student['parent_name']} ji, {student['student_name']} "
            f"({student['class_name']}) ki ₹{amount:,} school fee ke liye surakshit UPI link: "
            f"{upi_link} (Call band karne ke liye STOP reply karein.)"
        )

    return {
        "ok": True,
        "message_id": new_id("WA"),
        "to_phone": student["phone"],
        "lang": lang,
        "template_type": "meta_utility_neutral",
        "upi_link": upi_link,
        "message_preview": preview,
    }


@app.get("/api/analytics")
def analytics() -> dict[str, Any]:
    conn = get_conn()
    students = rows_to_dicts(conn.execute("SELECT * FROM students").fetchall())
    open_esc = conn.execute("SELECT COUNT(*) FROM escalations WHERE status = 'open'").fetchone()[0]
    calls_count = conn.execute("SELECT COUNT(*) FROM call_logs").fetchone()[0]
    payments_count = conn.execute("SELECT COUNT(*) FROM payments").fetchone()[0]
    ptp_committed = conn.execute(
        "SELECT COALESCE(SUM(amount), 0) FROM payments WHERE kind = 'full' AND status IN ('ptp_scheduled', 'pending')"
    ).fetchone()[0]
    verifying_utr = conn.execute(
        "SELECT COALESCE(SUM(amount), 0) FROM payments WHERE status = 'verifying_utr'"
    ).fetchone()[0]
    paid_total = conn.execute(
        "SELECT COALESCE(SUM(amount), 0) FROM payments WHERE status = 'paid'"
    ).fetchone()[0]
    conn.close()

    return {
        "ok": True,
        "total_students": len(students),
        "total_due": sum(int(s["due"]) for s in students),
        "ptp_committed": int(ptp_committed),
        "verifying_utr": int(verifying_utr),
        "paid_total": int(paid_total),
        "open_escalations": int(open_esc),
        "calls_count": int(calls_count),
        "payments_count": int(payments_count),
        "opt_outs": sum(1 for s in students if s["opt_out"]),
        "lang_split": dict(Counter(s["lang"] for s in students)),
        "risk_split": dict(Counter(s["risk"] for s in students)),
    }


@app.post("/api/voice-turn")
async def voice_turn(payload: VoiceTurnRequest) -> dict[str, Any]:
    conn = get_conn()
    student = conn.execute("SELECT * FROM students WHERE id = ?", (payload.student_id,)).fetchone()
    if not student:
        conn.close()
        raise HTTPException(status_code=404, detail="Student not found")

    if bool(student["opt_out"]):
        conn.close()
        raise HTTPException(status_code=403, detail="Student parent opted out of voice calls (WhatsApp-only)")

    policy = get_policy(conn)
    lang = payload.language or student["lang"]
    result = await analyze_turn(
        parent_name=student["parent_name"],
        student_name=student["student_name"],
        amount_due=int(student["due"]),
        utterance=payload.utterance,
        language=lang,
        turn_number=payload.turn_number,
        past_on_time_rate=float(student["past_on_time_rate"]),
        policy=policy,
    )

    effects = _record_call_log_with_side_effects(
        conn,
        CallLogCreateRequest(
            student_id=payload.student_id,
            parent_utterance=payload.utterance,
            ai_reply=result["reply_text"],
            intent=result["intent"],
            ptp_date=result["ptp_date"],
            utr_number=result["utr_number"],
            distress_flag=result["distress_flag"],
            split_offered=result["split_offered"],
            send_upi_link=result["send_upi_link"],
            escalate_to_principal=result["escalate_to_principal"],
            engine=result["engine"],
        ),
        student,
        policy,
    )
    conn.commit()
    conn.close()

    return {
        "ok": True,
        "student_id": payload.student_id,
        "student_name": student["student_name"],
        "parent_name": student["parent_name"],
        "amount_due": int(student["due"]),
        "compliance": check_calling_window(
            start_hour=policy["calling_window_start"],
            end_hour=policy["calling_window_end"],
        ),
        **result,
        **effects,
    }


@app.post("/api/tts")
async def tts_endpoint(payload: TtsRequest) -> dict[str, Any]:
    text = payload.text.strip()
    if not text:
        raise HTTPException(status_code=400, detail="text is required")
    res = await synthesize_sarvam_tts(text, payload.language)
    return {"ok": True, **res}


@app.post("/api/demo/reset")
def demo_reset() -> dict[str, Any]:
    counts = reset_db()
    return {"ok": True, "message": "Demo database re-seeded from seed_data.json", **counts}
