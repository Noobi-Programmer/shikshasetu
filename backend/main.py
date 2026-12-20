import os
from collections import Counter
from typing import Any

from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

from db import get_conn, init_db, new_id, reset_db, rows_to_dicts
from voice_engine import analyze_turn, check_calling_window

load_dotenv()

app = FastAPI(title="ShikshaSetu Voice API", version="0.2.0")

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


@app.on_event("startup")
def on_startup() -> None:
    init_db()


def _record_call_log_with_side_effects(conn: Any, payload: CallLogCreateRequest, student: Any) -> dict[str, Any]:
    call_id = new_id("CALL")
    conn.execute(
        """
        INSERT INTO call_logs
        (id, student_id, parent_utterance, ai_reply, intent, ptp_date, utr_number,
         distress_flag, split_offered, send_upi_link, escalate_to_principal, engine)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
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
        ),
    )

    # Update student status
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

    # Side effect 1: Upsert/deduplicate open escalations per student_id
    escalation_id = None
    if payload.escalate_to_principal or payload.distress_flag or payload.intent == "dispute":
        reason = "distress" if payload.distress_flag or payload.intent == "distress" else "dispute"
        summary = (
            f"Parent reported: \"{payload.parent_utterance[:140]}\""
            + (f" • 50/50 split offered (₹{student['due'] // 2} × 2)." if payload.split_offered else "")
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

    # Side effect 2: Auto-create payments rows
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

    return {"call_log_id": call_id, "escalation_id": escalation_id, "payment_ids": payment_ids, "new_status": new_status}


@app.get("/api/health")
def health() -> dict[str, Any]:
    return {
        "ok": True,
        "service": "shikshasetu-voice",
        "providers": {
            "gemini_configured": bool(os.getenv("GEMINI_API_KEY", "").strip()),
            "sarvam_configured": bool(os.getenv("SARVAM_API_KEY", "").strip()),
        },
        "compliance": check_calling_window(),
    }


@app.get("/api/students")
def list_students() -> dict[str, Any]:
    conn = get_conn()
    rows = conn.execute("SELECT * FROM students ORDER BY id ASC").fetchall()
    conn.close()
    return {"ok": True, "students": rows_to_dicts(rows)}


@app.get("/api/compliance/check")
def compliance_check(
    student_id: str = Query(...),
    simulated_hour: int | None = Query(None, ge=0, le=23),
) -> dict[str, Any]:
    conn = get_conn()
    student = conn.execute("SELECT * FROM students WHERE id = ?", (student_id,)).fetchone()
    conn.close()
    if not student:
        raise HTTPException(status_code=404, detail="Student not found")

    window = check_calling_window(simulated_hour)
    opt_out = bool(student["opt_out"])
    reasons: list[str] = []
    if opt_out:
        reasons.append("TRAI/DPDP Opt-Out active — WhatsApp-only communication allowed")
    if not window["within_calling_hours"]:
        reasons.append(f"Outside RBI 08:00–19:00 IST calling window ({window['evaluated_hour']:02d}:00 IST)")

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
    rows = conn.execute(
        """
        SELECT c.*, s.student_name, s.parent_name, s.class_name, s.due
        FROM call_logs c
        JOIN students s ON s.id = c.student_id
        ORDER BY c.created_at DESC, c.rowid DESC
        LIMIT 50
        """
    ).fetchall()
    conn.close()
    return {"ok": True, "logs": rows_to_dicts(rows)}


@app.post("/api/call-logs")
def create_call_log(payload: CallLogCreateRequest) -> dict[str, Any]:
    conn = get_conn()
    student = conn.execute("SELECT * FROM students WHERE id = ?", (payload.student_id,)).fetchone()
    if not student:
        conn.close()
        raise HTTPException(status_code=404, detail="Student not found")
    effects = _record_call_log_with_side_effects(conn, payload, student)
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


@app.get("/api/analytics")
def analytics() -> dict[str, Any]:
    conn = get_conn()
    students = rows_to_dicts(conn.execute("SELECT * FROM students").fetchall())
    open_esc = conn.execute("SELECT COUNT(*) FROM escalations WHERE status = 'open'").fetchone()[0]
    calls_count = conn.execute("SELECT COUNT(*) FROM call_logs").fetchone()[0]
    payments_count = conn.execute("SELECT COUNT(*) FROM payments").fetchone()[0]
    ptp_committed = conn.execute(
        "SELECT COALESCE(SUM(amount), 0) FROM payments WHERE status IN ('ptp_scheduled', 'pending')"
    ).fetchone()[0]
    conn.close()

    return {
        "ok": True,
        "total_students": len(students),
        "total_due": sum(int(s["due"]) for s in students),
        "ptp_committed": int(ptp_committed),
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

    lang = payload.language or student["lang"]
    result = await analyze_turn(
        parent_name=student["parent_name"],
        student_name=student["student_name"],
        amount_due=int(student["due"]),
        utterance=payload.utterance,
        language=lang,
        turn_number=payload.turn_number,
        past_on_time_rate=float(student["past_on_time_rate"]),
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
    )
    conn.commit()
    conn.close()

    return {
        "ok": True,
        "student_id": payload.student_id,
        "student_name": student["student_name"],
        "parent_name": student["parent_name"],
        "amount_due": int(student["due"]),
        "compliance": check_calling_window(),
        **result,
        **effects,
    }


@app.post("/api/demo/reset")
def demo_reset() -> dict[str, Any]:
    counts = reset_db()
    return {"ok": True, "message": "Demo database re-seeded from seed_data.json", **counts}
