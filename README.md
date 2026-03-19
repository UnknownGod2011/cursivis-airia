# Cursivis Enterprise

> **Selection = Context · Trigger = Intent · Airia = Intelligence**

Built for the **Airia Everywhere Hackathon**.

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

Cursivis Enterprise turns your cursor into an enterprise AI agent. Select text in any app — an email, a contract clause, a support ticket, a code snippet — press a trigger, and Airia classifies the content, routes it to the right specialist action, and returns the most useful enterprise-grade result. Optionally, it executes that result directly in your browser.

---

## The Problem

Enterprise workers spend hours every day on repetitive text work: triaging emails, explaining contract clauses, drafting support responses, summarizing reports. Every existing AI tool requires the same friction: open a chat window, explain context, paste content, wait, then manually apply the result.

Cursivis eliminates all of that.

---

## The Interaction

1. **Select** — highlight text in any app (email, contract, ticket, document)
2. **Trigger** — press a button (Logitech MX Creative Console or keyboard shortcut)
3. **Review** — result appears in the orb UI and copies to clipboard
4. **Act** — optionally press "Take Action" to execute in the browser

The AI decision is visible in every response:

```json
{
  "detectedType": "contract",
  "selectedAction": "explain_clause",
  "actionLabel": "Explain Clause",
  "routingConfidence": "high",
  "routingReasoning": "Content classified as \"contract\" → routed to \"explain_clause\".",
  "requiresApproval": false,
  "executionId": "3fa85f64-5717-4562-b3fc-2c963f66afa6"
}
```

---

## Why Airia Everywhere

Cursivis is built for the "Airia Everywhere" track because it demonstrates exactly that: Airia intelligence embedded directly into the desktop workflow, not locked inside a chat interface.

- Airia pipelines power every AI decision — intent routing, content analysis, action generation
- The Airia pipeline ID is the only configuration needed — no model selection, no prompt engineering in the client
- Enterprise teams can swap the Airia pipeline to change behavior without touching the application code
- Airia's execution model maps naturally to Cursivis's selection-to-action loop

---

## Enterprise Use Cases

| Use Case | Detected Type | Action |
|---|---|---|
| Email triage | `email` | `draft_reply`, `summarize_thread`, `extract_action_items` |
| Contract review | `contract` | `explain_clause`, `flag_risks`, `rewrite_plain` |
| Policy compliance | `policy` | `compliance_check`, `explain_clause` |
| Support ticket | `ticket` | `summarize_ticket`, `draft_response`, `escalation_check` |
| Report analysis | `report` | `summarize`, `extract_insights`, `bullet_points` |
| Code review | `code` | `explain_code`, `debug_code`, `improve_code` |

---

## Architecture

```
Logitech MX Trigger / Keyboard Shortcut
        │
Windows Companion App (WPF / .NET 8)
  ├── text selection capture
  ├── lasso screenshot capture
  ├── orb + result UI
  ├── smart / guided modes
  └── voice capture (hold-to-talk)
        │
Airia Agent Backend (Node.js)
  ├── POST /agent       ← specialist action router + Airia pipeline
  ├── POST /analyze     ← companion app route
  ├── POST /suggest-actions
  ├── POST /voice       ← voice command processing
  ├── POST /plan        ← browser action plan generation
  └── WS   /live        ← real-time voice WebSocket
        │
Airia (https://api.airia.ai)
  └── POST /v1/PipelineExecution/{pipelineId}
        │
Browser Execution Layer
  ├── Chromium extension (current logged-in tab)
  └── Playwright agent (managed browser fallback)
```

---

## Running Instructions

### Prerequisites

- **Node.js 20+** — [nodejs.org](https://nodejs.org)
- **npm 10+** — included with Node.js
- **Airia account** — [app.airia.ai](https://app.airia.ai)
- **AIRIA_API_KEY** and **AIRIA_PIPELINE_ID** — see below

### Step 1: Get Your Airia Credentials

**API Key:**
1. Go to [https://app.airia.ai](https://app.airia.ai)
2. Navigate to Settings → API Keys
3. Click New API Key, name it, set scope to your project
4. Copy the key

**Pipeline ID:**
1. Open your agent in Airia Studio
2. Click Settings → Interfaces
3. Click View API Info next to the API interface
4. Copy the Pipeline GUID

### Step 2: Configure the Backend

```bash
cd backend/airia-agent
cp .env.example .env
```

Open `.env` and set:

```
AIRIA_API_KEY=your_api_key_here
AIRIA_PIPELINE_ID=your_pipeline_guid_here
```

### Step 3: Install and Start

```bash
cd backend/airia-agent
npm install
npm start
```

Expected output:

```
[startup] Validating Airia API connection...
[startup] Endpoint  : https://api.airia.ai/v1/PipelineExecution/{pipelineId}
[startup] Pipeline  : your-pipeline-guid
[startup] Key       : ***xxxx
[startup] ✓ Airia connection OK — pipeline responded in 842ms: "ready"
[airia-agent] Listening on http://127.0.0.1:8080
[airia-agent] Health: http://127.0.0.1:8080/health
```

### Step 4: Test the Backend

**Health check:**
```bash
curl http://localhost:8080/health
```

**Agent endpoint:**
```bash
curl -X POST http://localhost:8080/agent \
  -H "Content-Type: application/json" \
  -d '{
    "text": "Please review this indemnification clause and explain what it means in plain English.",
    "mode": "smart"
  }'
```

Expected response:
```json
{
  "detectedType": "contract",
  "selectedAction": "explain_clause",
  "actionLabel": "Explain Clause",
  "routingConfidence": "high",
  "result": "...",
  "executionId": "...",
  "provider": "Airia"
}
```

**Smoke test:**
```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\smoke-test.ps1 -AiriaApiKey "..." -AiriaPipelineId "..."
```

### Step 5: Launch the Full Demo Stack (Windows)

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\run-demo.ps1 -AiriaApiKey "..." -AiriaPipelineId "..."
```

---

## Environment Variables

| Variable | Required | Description |
|---|---|---|
| `AIRIA_API_KEY` | Yes | Airia API key (Settings → API Keys) |
| `AIRIA_PIPELINE_ID` | Yes | Airia Pipeline GUID (Agent → Interfaces → API Interface) |
| `AIRIA_BASE_URL` | No | Airia API base URL (default: `https://api.airia.ai`) |
| `CURSIVIS_ROLE_PRESET` | No | Enterprise role: `legal`, `support`, `sales`, `operations`, `general` |
| `CURSIVIS_REQUIRE_APPROVAL` | No | Require approval for high-risk actions (`true`/`false`) |
| `PORT` | No | Backend HTTP port (default: `8080`) |

---

## API Reference

| Method | Path | Description |
|---|---|---|
| GET | `/health` | Service health check |
| POST | `/agent` | Main agentic endpoint — routing metadata + Airia result |
| POST | `/analyze` | Analyze text/image selection (companion app route) |
| POST | `/suggest-actions` | Get ranked action suggestions for Guided Mode |
| POST | `/voice` | Voice command processing |
| POST | `/plan` | Generate browser action plan |
| WS | `/live` | Real-time voice WebSocket gateway |

### `/agent` Response Schema

```json
{
  "protocolVersion": "1.0.0",
  "resultType": "explain|summary|draft|insights|debug|...",
  "action": "explain_clause",
  "intent": "explain_clause",
  "result": "AI-generated output text",
  "alternatives": ["flag_risks", "rewrite_plain", "compliance_check"],
  "detectedType": "contract",
  "selectedAction": "explain_clause",
  "actionLabel": "Explain Clause",
  "routingConfidence": "high",
  "routingReasoning": "Content classified as \"contract\" → routed to \"explain_clause\".",
  "requiresApproval": false,
  "executionId": "3fa85f64-5717-4562-b3fc-2c963f66afa6",
  "latencyMs": 920,
  "provider": "Airia",
  "timestampUtc": "2026-03-19T12:00:00.000Z"
}
```

---

## Project Structure

```
cursivis-airia/
├── backend/airia-agent/             # Node.js Airia backend
│   ├── src/
│   │   ├── core/
│   │   │   └── actionRouter.js      # Enterprise specialist action router
│   │   ├── services/
│   │   │   ├── airiaClient.js       # Airia API adapter (pipeline execution)
│   │   │   └── airiaAgent.js        # inferIntent, analyzeSelection, generateActionPlan
│   │   ├── routes/
│   │   │   ├── agent.js             # POST /agent
│   │   │   ├── voice.js             # POST /voice
│   │   │   └── plan.js              # POST /plan
│   │   ├── app.js                   # Express app + legacy routes
│   │   ├── server.js                # HTTP + WebSocket server entry
│   │   ├── startupCheck.js          # Airia connectivity validation
│   │   ├── contentClassifier.js     # Content type classification
│   │   ├── browserActionPlanner.js  # Browser action plan builder
│   │   └── schemas.js               # JSON schema validators
│   ├── .env.example
│   ├── Dockerfile
│   └── package.json
├── desktop/
│   ├── cursivis-companion/          # WPF companion app (.NET 8)
│   ├── browser-action-agent/        # Playwright browser executor
│   ├── browser-extension-chromium/  # Chromium extension (MV3)
│   └── browser-native-host/         # Native messaging bridge
├── plugin/logitech-plugin/          # Logitech MX Creative Console (C#)
├── shared/ipc-protocol/             # JSON schema contracts
├── docs/
│   ├── ARCHITECTURE_PLAN.md
│   ├── HACKATHON_BUILD_POST.md
│   ├── DEMO_SCENARIOS.md
│   └── AIRIA_INTEGRATION.md
├── scripts/
│   ├── run-demo.ps1
│   └── smoke-test.ps1
├── aria-agent-json.json             # Airia OpenAPI spec (reference)
├── aria-agent-yaml.yaml             # Airia OpenAPI spec (YAML reference)
└── LICENSE
```

---

## Docs

- [ARCHITECTURE_PLAN.md](docs/ARCHITECTURE_PLAN.md) — full system design
- [docs/AIRIA_INTEGRATION.md](docs/AIRIA_INTEGRATION.md) — Airia integration details
- [docs/HACKATHON_BUILD_POST.md](docs/HACKATHON_BUILD_POST.md) — how it was built
- [docs/DEMO_SCENARIOS.md](docs/DEMO_SCENARIOS.md) — demo walkthrough with expected outputs

---

## License

MIT — see [LICENSE](LICENSE)
