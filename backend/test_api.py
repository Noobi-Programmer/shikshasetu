"""Isolated smoke tests for ShikshaSetu Voice / FeeSetu AI backend."""

from __future__ import annotations

import shutil
import sys
import tempfile
import unittest
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from fastapi.testclient import TestClient

import db
import main


class BackendApiTests(unittest.TestCase):
    def setUp(self) -> None:
        self.tmpdir = tempfile.mkdtemp()
        self.orig_db_path = db.DB_PATH
        db.DB_PATH = Path(self.tmpdir) / "test_feesetu.db"
        db.reset_db()
        self.client = TestClient(main.app)

    def tearDown(self) -> None:
        db.DB_PATH = self.orig_db_path
        shutil.rmtree(self.tmpdir, ignore_errors=True)

    def test_students_analytics_and_compliance(self) -> None:
        s = self.client.get("/api/students").json()
        self.assertTrue(s["ok"])
        self.assertEqual(len(s["students"]), 10)

        a = self.client.get("/api/analytics").json()
        self.assertTrue(a["ok"])
        self.assertEqual(a["total_students"], 10)
        self.assertEqual(a["total_due"], 37500)
        self.assertEqual(a["open_escalations"], 2)
        self.assertEqual(a["verifying_utr"], 3600)
        self.assertEqual(a["paid_total"], 0)
        self.assertEqual(a["opt_outs"], 1)

        ok = self.client.get("/api/compliance/check?student_id=STU-001&simulated_hour=11").json()
        self.assertTrue(ok["allowed"])
        late = self.client.get("/api/compliance/check?student_id=STU-001&simulated_hour=21").json()
        self.assertFalse(late["allowed"])
        opt = self.client.get("/api/compliance/check?student_id=STU-010&simulated_hour=11").json()
        self.assertFalse(opt["allowed"])

    def test_escalation_patch_resolve(self) -> None:
        res = self.client.patch(
            "/api/escalations/ESC-SEED-001",
            json={"status": "resolved", "resolution_note": "Principal approved 50/50 split"},
        )
        self.assertEqual(res.status_code, 200)
        esc = res.json()["escalation"]
        self.assertEqual(esc["status"], "resolved")
        self.assertIn("Principal approved 50/50 split", esc["summary"])

        a = self.client.get("/api/analytics").json()
        self.assertEqual(a["open_escalations"], 1)

    def test_payments_list_confirm_and_upi_request_log(self) -> None:
        res = self.client.patch(
            "/api/payments/PAY-SEED-002",
            json={"status": "paid", "utr_number": "412345678901"},
        )
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.json()["payment"]["status"], "paid")

        a = self.client.get("/api/analytics").json()
        self.assertEqual(a["paid_total"], 3600)
        self.assertEqual(a["verifying_utr"], 0)

        # Direct upi_request via /api/call-logs now creates a pending payment row
        log = self.client.post(
            "/api/call-logs",
            json={
                "student_id": "STU-007",
                "parent_utterance": "Link bhej do",
                "ai_reply": "Sent UPI link",
                "intent": "upi_request",
                "send_upi_link": True,
            },
        )
        self.assertEqual(log.status_code, 200)
        self.assertEqual(len(log.json()["payment_ids"]), 1)

        pays = self.client.get("/api/payments?status=paid").json()
        self.assertEqual(len(pays["payments"]), 1)

    def test_whatsapp_upi_preview(self) -> None:
        res = self.client.post(
            "/api/integrations/whatsapp-upi",
            json={"student_id": "STU-007", "lang": "hinglish"},
        )
        self.assertEqual(res.status_code, 200)
        data = res.json()
        self.assertTrue(data["ok"])
        self.assertEqual(data["template_type"], "meta_utility_neutral")
        self.assertIn("upi://pay?", data["upi_link"])
        self.assertIn("Kabir Sharma", data["message_preview"])

    def test_csv_bulk_import(self) -> None:
        csv_path = BACKEND_DIR.parent / "sample_pending_fees.csv"
        res = self.client.post(
            "/api/students/import-csv",
            json={"csv_text": csv_path.read_text(encoding="utf-8")},
        )
        self.assertEqual(res.status_code, 200)
        data = res.json()
        self.assertEqual(data["imported_count"], 3)
        self.assertEqual(data["skipped"], 0)

        students = {s["id"]: s for s in self.client.get("/api/students").json()["students"]}
        self.assertEqual(len(students), 13)
        self.assertEqual(students["STU-011"]["risk"], "gentle")
        self.assertEqual(students["STU-012"]["risk"], "negotiate")
        self.assertEqual(students["STU-013"]["risk"], "escalate")


if __name__ == "__main__":
    unittest.main()
