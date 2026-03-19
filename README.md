# Cursivis Enterprise

> **Selection = Context Â· Trigger = Intent Â· Airia = Intelligence**

Built for the **Airia Everywhere Hackathon**.

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

Cursivis Enterprise turns your cursor into an enterprise AI agent. Select text in any app â€” an email, a contract clause, a support ticket, a code snippet â€” press a trigger, and Airia classifies the content, routes it to the right specialist action, and returns the most useful enterprise-grade result. Optionally, it executes that result directly in your browser.

---

## The Problem

Enterprise workers spend hours every day on repetitive text work: triaging emails, explaining contract clauses, drafting support responses, summarizing reports. Every existing AI tool requires the same friction: open a chat window, explain context, paste content, wait, then manually apply the result.

Cursivis eliminates all of that.

---

## The Interaction

1. **Select** â€” highlight text in any app (email, contract, ticket, document)
2. **Trigger** â€” press a button (Logitech MX Creative Console or keyboard shortcut)
3. **Review** â€” result appears in the orb UI and copies to clipboard
4. **Act** â€” optionally press "Take Action" to execute in the browser

The AI decision is visible in every response:

```json
{
  "detectedType": "contract",
  "selectedAction": "explain_clause",
  "actionLabel": "Explain Clause",
  "routingConfidence": "high",
  "routingReasoning": "Content classified as \"contract\" â†’ routed to \"explain_clause\".",
  "requiresApproval": false,
  "executionId": "3fa85f64-5717-4562-b3fc-2c963f66afa6"
}
```

---

## Why Airia Everywhere

Cursivis is built for the "Airia Everywhere" track because it demonstrates exactly that: Airia intelligence embedded directly into the desktop workflow, not locked inside a chat interface.

- Airia pipelines power every AI decision â€” intent routing, content analysis, action generation
- The Airia pipeline ID is the only configuration needed â€” no model selection, no prompt engineering in the client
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
        â”‚
Windows Companion App (WPF / .NET 8)
  â”œâ”€â”€ text selection capture
  â”œâ”€â”€ lasso screenshot capture
  â”œâ”€â”€ orb + result UI
  â”œâ”€â”€ smart / guided modes
  â””â”€â”€ voice capture (hold-to-talk)
        â”‚
Airia Agent Backend (Node.js)
  â”œâ”€â”€ POST /agent       â† specialist action router + Airia pipeline
  â”œâ”€â”€ POST /analyze     â† companion app route
  â”œâ”€â”€ POST /suggest-actions
  â”œâ”€â”€ POST /voice       â† voice command processing
  â”œâ”€â”€ POST /plan        â† browser action plan generation
  â””â”€â”€ WS   /live        â† real-time voice WebSocket
        â”‚
Airia (https://api.airia.ai)
  â””â”€â”€ POST /v1/PipelineExecution/{pipelineId}
        â”‚
Browser Execution Layer
  â”œâ”€â”€ Chromium extension (current logged-in tab)
  â””â”€â”€ Playwright agent (managed browser fallback)
```

---

## Running Instructions

### Prerequisites

- **Node.js 20+** â€” [nodejs.org](https://nodejs.org)
- **npm 10+** â€” included with Node.js
- **Airia account** â€” [app.airia.ai](https://app.airia.ai)
- **AIRIA_API_KEY** and **AIRIA_PIPELINE_ID** â€” see below

### Step 1: Get Your Airia Credentials

**API Key:**
1. Go to [https://app.airia.ai](https://app.airia.ai)
2. Navigate to Settings â†’ API Keys
3. Click New API Key, name it, set scope to your project
4. Copy the key

**Pipeline ID:**
1. Open your agent in Airia Studio
2. Click Settings â†’ Interfaces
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
[startup] âœ“ Airia connection OK â€” pipeline responded in 842ms: "ready"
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
| `AIRIA_API_KEY` | Yes | Airia API key (Settings â†’ API Keys) |
| `AIRIA_PIPELINE_ID` | Yes | Airia Pipeline GUID (Agent â†’ Interfaces â†’ API Interface) |
| `AIRIA_BASE_URL` | No | Airia API base URL (default: `https://api.airia.ai`) |
| `CURSIVIS_ROLE_PRESET` | No | Enterprise role: `legal`, `support`, `sales`, `operations`, `general` |
| `CURSIVIS_REQUIRE_APPROVAL` | No | Require approval for high-risk actions (`true`/`false`) |
| `PORT` | No | Backend HTTP port (default: `8080`) |

---

## API Reference

| Method | Path | Description |
|---|---|---|
| GET | `/health` | Service health check |
| POST | `/agent` | Main agentic endpoint â€” routing metadata + Airia result |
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
  "routingReasoning": "Content classified as \"contract\" â†’ routed to \"explain_clause\".",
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
â”œâ”€â”€ backend/airia-agent/             # Node.js Airia backend
â”‚   â”œâ”€â”€ src/
â”‚   â”‚   â”œâ”€â”€ core/
â”‚   â”‚   â”‚   â””â”€â”€ actionRouter.js      # Enterprise specialist action router
â”‚   â”‚   â”œâ”€â”€ services/
â”‚   â”‚   â”‚   â”œâ”€â”€ airiaClient.js       # Airia API adapter (pipeline execution)
â”‚   â”‚   â”‚   â””â”€â”€ airiaAgent.js        # inferIntent, analyzeSelection, generateActionPlan
â”‚   â”‚   â”œâ”€â”€ routes/
â”‚   â”‚   â”‚   â”œâ”€â”€ agent.js             # POST /agent
â”‚   â”‚   â”‚   â”œâ”€â”€ voice.js             # POST /voice
â”‚   â”‚   â”‚   â””â”€â”€ plan.js              # POST /plan
â”‚   â”‚   â”œâ”€â”€ app.js                   # Express app + legacy routes
â”‚   â”‚   â”œâ”€â”€ server.js                # HTTP + WebSocket server entry
â”‚   â”‚   â”œâ”€â”€ startupCheck.js          # Airia connectivity validation
â”‚   â”‚   â”œâ”€â”€ contentClassifier.js     # Content type classification
â”‚   â”‚   â”œâ”€â”€ browserActionPlanner.js  # Browser action plan builder
â”‚   â”‚   â””â”€â”€ schemas.js               # JSON schema validators
â”‚   â”œâ”€â”€ .env.example
â”‚   â”œâ”€â”€ Dockerfile
â”‚   â””â”€â”€ package.json
â”œâ”€â”€ desktop/
â”‚   â”œâ”€â”€ cursivis-companion/          # WPF companion app (.NET 8)
â”‚   â”œâ”€â”€ browser-action-agent/        # Playwright browser executor
â”‚   â”œâ”€â”€ browser-extension-chromium/  # Chromium extension (MV3)
â”‚   â””â”€â”€ browser-native-host/         # Native messaging bridge
â”œâ”€â”€ plugin/logitech-plugin/          # Logitech MX Creative Console (C#)
â”œâ”€â”€ shared/ipc-protocol/             # JSON schema contracts
â”œâ”€â”€ docs/
â”‚   â”œâ”€â”€ ARCHITECTURE_PLAN.md
â”‚   â”œâ”€â”€ HACKATHON_BUILD_POST.md
â”‚   â”œâ”€â”€ DEMO_SCENARIOS.md
â”‚   â””â”€â”€ AIRIA_INTEGRATION.md
â”œâ”€â”€ scripts/
â”‚   â”œâ”€â”€ run-demo.ps1
â”‚   â””â”€â”€ smoke-test.ps1
â”œâ”€â”€ aria-agent-json.json             # Airia OpenAPI spec (reference)
â”œâ”€â”€ aria-agent-yaml.yaml             # Airia OpenAPI spec (YAML reference)
â””â”€â”€ LICENSE
```

---

## Docs

- [ARCHITECTURE_PLAN.md](docs/ARCHITECTURE_PLAN.md) â€” full system design
- [docs/AIRIA_INTEGRATION.md](docs/AIRIA_INTEGRATION.md) â€” Airia integration details
- [docs/HACKATHON_BUILD_POST.md](docs/HACKATHON_BUILD_POST.md) â€” how it was built
- [docs/DEMO_SCENARIOS.md](docs/DEMO_SCENARIOS.md) â€” demo walkthrough with expected outputs

---

## License

MIT â€” see [LICENSE](LICENSE)
