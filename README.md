# ShikshaSetu Voice (FeeSetu AI)

> *"Har Parent Se Samvad, Samay Par Fees"*

Empathetic, vernacular-first **Voice AI for fee recovery** in India's budget private schools (3.31L+) and Tier-2/3 coaching institutes (60k–70k+).

## Why ShikshaSetu?
- **Relationship-preserving, not debt-collection:** Calls parents warmly in Hindi/Hinglish/English on behalf of the school.
- **Distress & Empathy Guardrail:** Flags family emergencies or fee disputes in real time, softens tone, pauses automated reminders, and escalates to the Principal.
- **Zero-Underwriting Micro-Splits:** Offers school-approved 50/50 split installments without NBFC underwriting.
- **Compliance-First:** Enforces 8:00 AM – 7:00 PM calling windows, opt-out handling, DPDP purpose limitation, and anti-harassment guardrails.

## Architecture
```text
[School CSV / Ledger] ──► [FastAPI Backend & Priority Queue]
                                    │
                                    ▼ (Initiates Call / Browser Voice Sim)
[Parent Audio] ──► [STT: Sarvam Saaras / Web Speech] ──► [LLM: Gemini 2.5 Flash / Rule Engine]
                                                            │
         ┌──────────────────────────────────────────────────┼──────────────────────────────┐
         ▼                                                  ▼                              ▼
[TTS: Sarvam Bulbul / SpeechSynthesis]       [Outcome & PTP Logger]          [WhatsApp + UPI Mock]
  (Speaks back in Hindi/English)               (SQLite: Paid / PTP /           (Sends live UPI link
                                                Split / Escalate)               to parent screen)
```

## Repo Structure
```text
shikshasetu/
├── backend/
│   ├── main.py              # FastAPI server + API routes
│   ├── db.py                # SQLite schema & 10 realistic Indian parent personas
│   ├── voice_engine.py      # 5-scenario Hinglish/Hindi/English brain + guardrails
│   └── requirements.txt
├── frontend/
│   ├── index.html
│   ├── package.json
│   ├── vite.config.js
│   ├── tailwind.config.js
│   ├── postcss.config.js
│   └── src/
│       ├── main.jsx
│       ├── index.css
│       └── App.jsx          # Dashboard + Live Voice Call Simulator + WhatsApp UPI Card
├── plans/
│   └── SPEC.md              # Architecture & API contract
├── .env.example
└── .gitignore
```

## Quick Start

### 1. Backend (FastAPI)
```bash
cd backend
python -m venv .venv
# Windows: .venv\Scripts\activate  |  macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
uvicorn main:app --reload --port 8000
```

### 2. Frontend (React + Vite + Tailwind)
```bash
cd frontend
npm install
npm run dev
```

Open `http://localhost:5173`.

## Core Demo Scenarios
1. **PTP Capture:** *"Agle hafte de dunga"* → Logs Promise-to-Pay date + triggers WhatsApp UPI link.
2. **Already Paid / UTR:** *"Maine toh UPI kar diya"* → Requests UTR for instant reconciliation.
3. **Distress Escalation:** *"Abhi paise nahi hain / hospital mein emergency hai"* → Softens tone, offers 50/50 split or Principal escalation.
4. **UPI Link Request:** *"Link bhej do"* → Sends simulated dynamic UPI payment link to the WhatsApp preview card.
5. **Fee Dispute:** *"Yeh extra charge kyun laga hai?"* → Explains desk review & escalates to human admin.
