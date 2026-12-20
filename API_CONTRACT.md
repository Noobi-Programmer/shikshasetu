# ShikshaSetu Voice (FeeSetu AI) — API Contract

All 7 core endpoints powering the stage demo and compliance engine.

1. `GET /api/health` — Service status, AI provider availability (`gemini`, `sarvam`, or `fallback`), and calling-window state.
2. `GET /api/students` — Returns all seeded/live students (`STU-001`..`STU-010`, total due ₹37,500) with risk tier, language, `opt_out`, and `past_on_time_rate`.
3. `GET /api/compliance/check?student_id=STU-001&simulated_hour=11` — Enforces RBI 8:00 AM–7:00 PM IST window and TRAI/DPDP `opt_out` block (`STU-010`).
4. `POST /api/voice-turn` — Turn-based AI voice endpoint. Uses Gemini 2.5 Flash (structured JSON) + Sarvam Saaras/Bulbul when API keys exist; falls back seamlessly (<4s timeout) to the deterministic 5-scenario Hindi/Hinglish/English responder.
   - **Turn 1 Compliance:** Must disclose AI + recording and perform Right-Party Verification (RPV) before quoting overdue rupees.
   - **Intents:** `ptp`, `already_paid`, `distress`, `upi_request`, `dispute`, `opt_out`, `rpv_disclosure`.
5. `POST /api/call-logs` — Persists call logs with automatic side effects:
   - Upserts/deduplicates open `escalations` per `student_id` (no duplicate open rows).
   - Creates `payments` rows (`full`, `part_1` + `part_2` for 50/50 split, or `verifying_utr`).
   - Updates student status, `ptp_date`, and `utr_claimed`.
6. `GET /api/escalations` — Returns open/resolved Principal escalations with student metadata.
7. `GET /api/analytics` — Live KPI rollup (`total_due`, `ptp_committed`, `open_escalations`, `lang_split`, `risk_split`, `opt_outs`, `payments_count`).
8. `POST /api/demo/reset` — Re-seeds `feesetu.db` cleanly from `seed_data.json` for instant pitch resets.
