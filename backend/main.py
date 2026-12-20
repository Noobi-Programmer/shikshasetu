from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

from db import get_conn, init_db, rows_to_dicts
from voice_engine import analyze_turn, check_calling_window

app = FastAPI(title="ShikshaSetu Voice API", version="0.1.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


class VoiceTurnRequest(BaseModel):
    student_id: int
    utterance: str
    language: str = "hinglish"


@app.on_event("startup")
def on_startup() -> None:
    init_db()


@app.get("/api/health")
def health() -> dict:
    return {
        "ok": True,
        "service": "shikshasetu-voice",
        "compliance": check_calling_window(),
    }


@app.get("/api/students")
def list_students() -> dict:
    conn = get_conn()
    rows = conn.execute(
        "SELECT * FROM students ORDER BY days_overdue DESC"
    ).fetchall()
    conn.close()
    return {"ok": True, "students": rows_to_dicts(rows)}


@app.get("/api/call-logs")
def list_call_logs() -> dict:
    conn = get_conn()
    rows = conn.execute(
        """
        SELECT c.*, s.student_name, s.parent_name, s.class_name, s.amount_due
        FROM call_logs c
        JOIN students s ON s.id = c.student_id
        ORDER BY c.id DESC
        LIMIT 50
        """
    ).fetchall()
    conn.close()
    return {"ok": True, "logs": rows_to_dicts(rows)}


@app.get("/api/escalations")
def list_escalations() -> dict:
    conn = get_conn()
    rows = conn.execute(
        """
        SELECT c.*, s.student_name, s.parent_name, s.class_name, s.phone, s.amount_due
        FROM call_logs c
        JOIN students s ON s.id = c.student_id
        WHERE c.escalated = 1
        ORDER BY c.id DESC
        """
    ).fetchall()
    conn.close()
    return {"ok": True, "escalations": rows_to_dicts(rows)}


@app.post("/api/voice-turn")
def voice_turn(payload: VoiceTurnRequest) -> dict:
    conn = get_conn()
    student = conn.execute(
        "SELECT * FROM students WHERE id = ?", (payload.student_id,)
    ).fetchone()
    if not student:
        conn.close()
        raise HTTPException(status_code=404, detail="Student not found")

    result = analyze_turn(
        parent_name=student["parent_name"],
        student_name=student["student_name"],
        amount_due=student["amount_due"],
        utterance=payload.utterance,
        language=payload.language,
    )

    conn.execute(
        """
        INSERT INTO call_logs
        (student_id, parent_utterance, ai_reply, intent, ptp_date, utr_claimed,
         distress_flag, split_offered, send_upi_link, escalated)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            payload.student_id,
            payload.utterance,
            result["reply_text"],
            result["intent"],
            result["ptp_date"],
            result["utr_claimed"],
            int(result["distress_flag"]),
            int(result["split_offered"]),
            int(result["send_upi_link"]),
            int(result["escalated"]),
        ),
    )

    conn.execute(
        """
        UPDATE students
        SET status = ?,
            ptp_date = COALESCE(?, ptp_date),
            utr_claimed = COALESCE(?, utr_claimed)
        WHERE id = ?
        """,
        (result["new_status"], result["ptp_date"], result["utr_claimed"], payload.student_id),
    )
    conn.commit()
    conn.close()

    return {
        "ok": True,
        "student_id": payload.student_id,
        "student_name": student["student_name"],
        "parent_name": student["parent_name"],
        "amount_due": student["amount_due"],
        "compliance": check_calling_window(),
        **{k: v for k, v in result.items() if k != "new_status"},
    }
