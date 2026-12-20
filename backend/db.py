import sqlite3
from pathlib import Path
from typing import Any

DB_PATH = Path(__file__).parent / "shikshasetu.db"


def get_conn() -> sqlite3.Connection:
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn


SEED_STUDENTS = [
    ("Aarav Sharma", "Class 7A", "Rajesh Sharma", "+91-9876543210", 2400, 5, "hinglish", "gentle", "pending", 1),
    ("Ananya Verma", "Class 9B", "Sunita Verma", "+91-9876543211", 3200, 14, "hindi", "negotiation", "pending", 1),
    ("Rohan Patel", "Class 5C", "Mahesh Patel", "+91-9876543212", 1800, 38, "hinglish", "escalation", "pending", 1),
    ("Meera Iyer", "Class 10A", "Karthik Iyer", "+91-9876543213", 3800, 9, "english", "negotiation", "pending", 1),
    ("Kabir Khan", "Class 8B", "Salman Khan", "+91-9876543214", 2600, 21, "hindi", "negotiation", "pending", 1),
    ("Diya Nair", "Class 6A", "Priya Nair", "+91-9876543215", 2200, 4, "english", "gentle", "pending", 1),
    ("Vivaan Gupta", "JEE Batch B", "Amit Gupta", "+91-9876543216", 6500, 46, "hinglish", "escalation", "pending", 1),
    ("Sanya Yadav", "Class 4A", "Ramesh Yadav", "+91-9876543217", 1600, 12, "hindi", "negotiation", "pending", 1),
    ("Arjun Deshmukh", "NEET Batch A", "Sneha Deshmukh", "+91-9876543218", 7200, 6, "english", "gentle", "pending", 1),
    ("Isha Tiwari", "Class 11C", "Manoj Tiwari", "+91-9876543219", 3500, 33, "hinglish", "escalation", "pending", 1),
]


def init_db() -> None:
    conn = get_conn()
    cur = conn.cursor()
    cur.execute(
        """
        CREATE TABLE IF NOT EXISTS students (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            student_name TEXT NOT NULL,
            class_name TEXT NOT NULL,
            parent_name TEXT NOT NULL,
            phone TEXT NOT NULL,
            amount_due INTEGER NOT NULL,
            days_overdue INTEGER NOT NULL,
            language TEXT NOT NULL DEFAULT 'hinglish',
            risk_tier TEXT NOT NULL DEFAULT 'gentle',
            status TEXT NOT NULL DEFAULT 'pending',
            consent_given INTEGER NOT NULL DEFAULT 1,
            ptp_date TEXT,
            utr_claimed TEXT
        )
        """
    )
    cur.execute(
        """
        CREATE TABLE IF NOT EXISTS call_logs (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            student_id INTEGER NOT NULL,
            parent_utterance TEXT NOT NULL,
            ai_reply TEXT NOT NULL,
            intent TEXT NOT NULL,
            ptp_date TEXT,
            utr_claimed TEXT,
            distress_flag INTEGER NOT NULL DEFAULT 0,
            split_offered INTEGER NOT NULL DEFAULT 0,
            send_upi_link INTEGER NOT NULL DEFAULT 0,
            escalated INTEGER NOT NULL DEFAULT 0,
            created_at TEXT DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY(student_id) REFERENCES students(id)
        )
        """
    )
    cur.execute("SELECT COUNT(*) FROM students")
    if cur.fetchone()[0] == 0:
        cur.executemany(
            """
            INSERT INTO students
            (student_name, class_name, parent_name, phone, amount_due, days_overdue, language, risk_tier, status, consent_given)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            SEED_STUDENTS,
        )
    conn.commit()
    conn.close()


def rows_to_dicts(rows: list[sqlite3.Row]) -> list[dict[str, Any]]:
    return [dict(r) for r in rows]
