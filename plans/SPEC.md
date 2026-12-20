# ShikshaSetu Voice — Architecture & API Spec

## Endpoints
- `GET /api/health` — Service status and compliance calling-window state.
- `GET /api/students` — List pending-fee students with risk buckets (`gentle`, `negotiation`, `escalation`).
- `GET /api/call-logs` — Recent call transcripts and structured outcomes.
- `GET /api/escalations` — Distressed or disputed cases routed to the Principal queue.
- `POST /api/voice-turn` — Core conversational turn endpoint.

### `POST /api/voice-turn` Request
```json
{
  "student_id": 1,
  "utterance": "Agle hafte de dunga, link bhej do",
  "language": "hinglish"
}
```

### `POST /api/voice-turn` Response
```json
{
  "ok": true,
  "reply_text": "Bilkul ji, dhanyavaad...",
  "intent": "ptp_capture",
  "ptp_date": "2026-12-27",
  "distress_flag": false,
  "utr_claimed": null,
  "send_upi_link": true,
  "split_offered": false,
  "escalated": false,
  "upi_link": "upi://pay?pa=fees@shikshasetu&pn=ShikshaSetu+Public+School&am=2400&cu=INR",
  "compliance": {
    "within_calling_hours": true,
    "window": "08:00-19:00 IST"
  }
}
```
