import json
import sqlite3
import uuid
from pathlib import Path
from typing import Any

ROOT_DIR = Path(__file__).resolve().parent.parent
SEED_PATH = ROOT_DIR / "seed_data.json"
DB_PATH = Path(__file__).resolve().parent / "feesetu.db"


def get_conn() -> sqlite3.Connection:
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn


def load_seed_data() -> dict[str, Any]:
    with SEED_PATH.open("r", encoding="utf-8") as f:
        return json.load(f)


def _create_schema(cur: sqlite3.Cursor) -> None:
    cur.execute(
        """
        CREATE TABLE IF NOT EXISTS students (
            id TEXT PRIMARY KEY,
            student_name TEXT NOT NULL,
            class_name TEXT NOT NULL,
            parent_name TEXT NOT NULL,
            phone TEXT NOT NULL,
            due INTEGER NOT NULL,
            days_overdue INTEGER NOT NULL,
            lang TEXT NOT NULL DEFAULT 'hinglish',
            risk TEXT NOT NULL DEFAULT 'gentle',
            status TEXT NOT NULL DEFAULT 'pending',
            opt_out INTEGER NOT NULL DEFAULT 0,
            consent_given INTEGER NOT NULL DEFAULT 1,
            past_on_time_rate REAL NOT NULL DEFAULT 0.80,
            ptp_date TEXT,
            utr_claimed TEXT
        )
        """
    )
    cur.execute(
        """
        CREATE TABLE IF NOT EXISTS call_logs (
            id TEXT PRIMARY KEY,
            student_id TEXT NOT NULL,
            parent_utterance TEXT NOT NULL,
            ai_reply TEXT NOT NULL,
            intent TEXT NOT NULL,
            ptp_date TEXT,
            utr_number TEXT,
            distress_flag INTEGER NOT NULL DEFAULT 0,
            split_offered INTEGER NOT NULL DEFAULT 0,
            send_upi_link INTEGER NOT NULL DEFAULT 0,
            escalate_to_principal INTEGER NOT NULL DEFAULT 0,
            engine TEXT NOT NULL DEFAULT 'fallback',
            created_at TEXT DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY(student_id) REFERENCES students(id)
        )
        """
    )
    cur.execute(
        """
        CREATE TABLE IF NOT EXISTS escalations (
            id TEXT PRIMARY KEY,
            student_id TEXT NOT NULL,
            call_log_id TEXT,
            reason TEXT NOT NULL,
            summary TEXT NOT NULL,
            status TEXT NOT NULL DEFAULT 'open',
            created_at TEXT DEFAULT CURRENT_TIMESTAMP,
            updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY(student_id) REFERENCES students(id)
        )
        """
    )
    cur.execute(
        """
        CREATE TABLE IF NOT EXISTS payments (
            id TEXT PRIMARY KEY,
            student_id TEXT NOT NULL,
            amount INTEGER NOT NULL,
            kind TEXT NOT NULL,
            status TEXT NOT NULL,
            due_date TEXT,
            utr_number TEXT,
            created_at TEXT DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY(student_id) REFERENCES students(id)
        )
        """
    )


def _seed_tables(cur: sqlite3.Cursor) -> None:
    seed = load_seed_data()
    for s in seed["students"]:
        cur.execute(
            """
            INSERT INTO students
            (id, student_name, class_name, parent_name, phone, due, days_overdue,
             lang, risk, status, opt_out, consent_given, past_on_time_rate, ptp_date, utr_claimed)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                s["id"],
                s["student_name"],
                s["class_name"],
                s["parent_name"],
                s["phone"],
                int(s["due"]),
                int(s["days_overdue"]),
                s["lang"],
                s["risk"],
                s["status"],
                int(bool(s.get("opt_out", False))),
                int(bool(s.get("consent_given", True))),
                float(s.get("past_on_time_rate", 0.80)),
                s.get("ptp_date"),
                s.get("utr_claimed"),
            ),
        )

    for c in seed.get("call_logs", []):
        cur.execute(
            """
            INSERT INTO call_logs
            (id, student_id, parent_utterance, ai_reply, intent, ptp_date, utr_number,
             distress_flag, split_offered, send_upi_link, escalate_to_principal, engine)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                c["id"],
                c["student_id"],
                c["parent_utterance"],
                c["ai_reply"],
                c["intent"],
                c.get("ptp_date"),
                c.get("utr_number"),
                int(bool(c.get("distress_flag", False))),
                int(bool(c.get("split_offered", False))),
                int(bool(c.get("send_upi_link", False))),
                int(bool(c.get("escalate_to_principal", False))),
                c.get("engine", "seed"),
            ),
        )

    for e in seed.get("escalations", []):
        cur.execute(
            """
            INSERT INTO escalations (id, student_id, call_log_id, reason, summary, status)
            VALUES (?, ?, ?, ?, ?, ?)
            """,
            (
                e["id"],
                e["student_id"],
                e.get("call_log_id"),
                e["reason"],
                e["summary"],
                e.get("status", "open"),
            ),
        )

    for p in seed.get("payments", []):
        cur.execute(
            """
            INSERT INTO payments (id, student_id, amount, kind, status, due_date, utr_number)
            VALUES (?, ?, ?, ?, ?, ?, ?)
            """,
            (
                p["id"],
                p["student_id"],
                int(p["amount"]),
                p["kind"],
                p["status"],
                p.get("due_date"),
                p.get("utr_number"),
            ),
        )


def init_db() -> None:
    conn = get_conn()
    cur = conn.cursor()
    _create_schema(cur)
    cur.execute("SELECT COUNT(*) FROM students")
    if cur.fetchone()[0] == 0:
        _seed_tables(cur)
    conn.commit()
    conn.close()


def reset_db() -> dict[str, Any]:
    conn = get_conn()
    cur = conn.cursor()
    cur.execute("DROP TABLE IF EXISTS payments")
    cur.execute("DROP TABLE IF EXISTS escalations")
    cur.execute("DROP TABLE IF EXISTS call_logs")
    cur.execute("DROP TABLE IF EXISTS students")
    _create_schema(cur)
    _seed_tables(cur)
    conn.commit()
    cur.execute("SELECT COUNT(*) FROM students")
    s_count = cur.fetchone()[0]
    cur.execute("SELECT COUNT(*) FROM escalations WHERE status = 'open'")
    e_count = cur.fetchone()[0]
    conn.close()
    return {"students": s_count, "open_escalations": e_count}


def new_id(prefix: str) -> str:
    return f"{prefix}-{uuid.uuid4().hex[:6].upper()}"


def rows_to_dicts(rows: list[sqlite3.Row]) -> list[dict[str, Any]]:
    return [dict(r) for r in rows]
