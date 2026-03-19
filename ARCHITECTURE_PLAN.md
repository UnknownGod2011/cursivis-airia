# Cursivis Enterprise — Architecture Plan
## Airia Everywhere Hackathon Submission

---

## A. Project Overview

Cursivis Enterprise is a selection-to-action AI agent for enterprise workflows, powered by **Airia** as the orchestration and intelligence backend.

The user selects content → presses a trigger → the companion app captures context and sends it to the Airia Agent Backend → the intent router classifies the selection → a specialist action module generates the result via Airia pipeline execution → the result is displayed in the orb UI and optionally executed in the browser.

---

## B. Competition

**Airia Everywhere Hackathon** — built to demonstrate Airia intelligence embedded directly into the desktop workflow.

---

## C. System Components

| Component | Technology | Role |
|---|---|---|
| Airia Agent Backend | Node.js, native fetch | Core AI reasoning via Airia pipeline execution |
| Companion App | WPF / .NET 8 | Selection capture, orb UI, voice input, result display |
| Browser Action Agent | Playwright / Node.js | Executes browser actions in managed Chromium |
| Browser Extension | Chromium Extension (MV3) | Executes actions in the user's live logged-in tab |
| Native Messaging Host | .NET 8 | Bridge between companion app and browser extension |
| Logitech Plugin | C# / Logitech SDK | Trigger button integration via MX Creative Console |
| Shared IPC Protocol | JSON Schema | Contract between all components |

---

## 1. Airia Agent Backend

The backend is a Node.js Express server that routes all AI work through Airia pipeline execution.

### 1.1 Airia Integration

All AI calls go through a single endpoint:

```
POST https://api.airia.ai/v1/PipelineExecution/{pipelineId}
Headers: X-API-Key: {AIRIA_API_KEY}
Body: { userInput, conversationId?, images?, asyncOutput? }
Response: { result, executionId, $type }
```

The `airiaClient.js` service layer is the only place in the codebase that calls the Airia API. All other modules call `airiaClient.executePipeline()`.

### 1.2 Service Layer

| Service | File | Responsibility |
|---|---|---|
| Airia Client | `services/airiaClient.js` | `executePipeline()`, `buildAiriaPrompt()`, `buildAiriaIntentPrompt()` |
| Airia Agent | `services/airiaAgent.js` | `inferIntent`, `analyzeSelection`, `generateActionPlan`, `generateDynamicOptions` |

### 1.3 API Routes

| Method | Path | Handler | Description |
|---|---|---|---|
| GET | `/health` | inline | Service health check |
| POST | `/agent` | `routes/agent.js` | Main agentic endpoint — routing metadata + Airia result |
| POST | `/analyze` | `app.js` | Analyze text/image selection (companion app route) |
| POST | `/suggest-actions` | `app.js` | Ranked action suggestions for Guided Mode |
| POST | `/voice` | `routes/voice.js` | Voice command processing via Airia |
| POST | `/plan` | `routes/plan.js` | Browser action plan generation via Airia |
| WS | `/live` | `server.js` | Real-time voice WebSocket gateway |

### 1.4 Enterprise Specialist Actions

| Action | Label | Content Types |
|---|---|---|
| `draft_reply` | Draft Reply | email |
| `polish_email` | Polish Email | email |
| `summarize_thread` | Summarize Thread | email |
| `extract_action_items` | Extract Action Items | email, report |
| `explain_clause` | Explain Clause | contract, policy |
| `flag_risks` | Flag Risks | contract, policy |
| `rewrite_plain` | Rewrite Plain English | contract, policy, report |
| `compliance_check` | Compliance Check | contract, policy |
| `summarize_ticket` | Summarize Ticket | ticket, support |
| `draft_response` | Draft Response | ticket, support, email |
| `escalation_check` | Escalation Check | ticket, support |
| `summarize` | Summarize | report, article, general_text |
| `extract_insights` | Extract Insights | report, article |
| `explain_code` | Explain Code | code |
| `debug_code` | Debug Code | code |

### 1.5 Approval Gate

High-risk actions (`compliance_check`, `flag_risks`, `escalation_check`) can be gated behind an approval step when `CURSIVIS_REQUIRE_APPROVAL=true`. The backend returns `status: "approval_required"` instead of executing, allowing the companion app to show a confirmation dialog.

### 1.6 Startup Validation

On boot, `startupCheck.js` sends a minimal test pipeline execution and logs:
- `[startup] ✓ Airia connection OK — pipeline responded in Xms: "..."` on success
- Clear diagnostics on failure: missing key, invalid key, pipeline not found, quota issue, network error

---

## 2. Companion App (WPF / .NET 8)

- Captures text selection via clipboard hook
- Captures screen region via lasso screenshot tool
- Sends payload to Airia Agent Backend (`/agent` or `/analyze`)
- Displays result in floating orb UI
- Supports hold-to-talk voice input (sends to `/voice` or `/live`)
- Supports "Take Action" mode — sends to `/plan` then forwards plan to browser layer

---

## 3. Full Pipeline

### 3.1 Text / Image Selection Flow

```
User selects text or screen region
        ↓
Companion App captures selection + mode
        ↓
POST /agent  →  Airia Agent Backend
        ↓
airiaAgent.inferIntent()  →  Airia pipeline (intent routing prompt)
        ↓
actionRouter.routeWithAI()  →  Airia pipeline (specialist routing)
        ↓
airiaAgent.analyzeSelection()  →  Airia pipeline (execution prompt)
        ↓
Structured JSON response returned
        ↓
Companion App displays result in orb UI
        ↓
(Optional) POST /plan  →  airiaAgent.generateActionPlan()
        ↓
Browser Action Agent / Extension executes steps
```

### 3.2 Airia Prompt Structure

Each Airia pipeline call packages context as a structured `userInput` string:

```
[Cursivis Enterprise — legal role]
Action: explain clause
Content type: contract
Voice command: (optional)

Selected content:
{selected text}
```

This allows the Airia pipeline to receive full context without requiring custom API parameters.

---

## 4. Data Flow Diagram

```
Logitech MX Trigger / Keyboard Shortcut
        |
Windows Companion App (WPF / .NET 8)
  ├── text selection capture
  ├── lasso screenshot capture
  ├── orb + result UI
  ├── smart / guided modes
  └── voice capture (hold-to-talk)
        |
Airia Agent Backend (Node.js)
  ├── POST /agent          main agentic endpoint
  ├── POST /analyze        companion app route
  ├── POST /suggest-actions guided mode suggestions
  ├── POST /voice          voice command processing
  ├── POST /plan           browser action plan generation
  └── WS   /live           real-time voice WebSocket gateway
        |
Airia API (https://api.airia.ai)
  └── POST /v1/PipelineExecution/{pipelineId}
        |
Browser Execution Layer
  ├── Chromium extension (current logged-in tab)
  └── Local Playwright agent (managed browser fallback)
        |
Output
  ├── Result panel + clipboard copy
  ├── Optional insert / replace in active app
  └── Browser UI actions (fill, click, reply, autofill)
```

---

## 5. Security

- `AIRIA_API_KEY` is never hardcoded in source files
- All credentials are injected via environment variables at runtime
- `.env` is gitignored — only `.env.example` is committed
- No secrets appear in logs or API responses
- High-risk actions can be gated behind an approval step
- `airiaClient.js` is the single point of Airia API access — no scattered API calls

---

## 6. Environment Variables

| Variable | Default | Description |
|---|---|---|
| `AIRIA_API_KEY` | — | Airia API key |
| `AIRIA_PIPELINE_ID` | — | Airia Pipeline GUID |
| `AIRIA_BASE_URL` | `https://api.airia.ai` | Airia API base URL |
| `CURSIVIS_ROLE_PRESET` | `general` | Enterprise role preset |
| `CURSIVIS_REQUIRE_APPROVAL` | `false` | Approval gate for high-risk actions |
| `PORT` | `8080` | Backend HTTP port |

---

## 7. Project Structure

```
cursivis-airia/
 backend/airia-agent/              # Node.js Airia backend
    src/
       services/
          airiaClient.js           # Airia API adapter — single point of API access
          airiaAgent.js            # inferIntent, analyzeSelection, generateActionPlan
       core/
          actionRouter.js          # Enterprise specialist action router
       routes/
          agent.js
          voice.js
          plan.js
       app.js
       server.js
       startupCheck.js
       contentClassifier.js        # Content type classification (shared)
       browserActionPlanner.js     # Browser action plan builder (shared)
       schemas.js                  # JSON schema validators (shared)
    .env.example
    Dockerfile
    package.json
 desktop/
    cursivis-companion/            # WPF companion app (.NET 8)
    browser-action-agent/          # Playwright browser executor
    browser-extension-chromium/    # Chromium extension (MV3)
    browser-native-host/           # Native messaging bridge
 plugin/logitech-plugin/           # Logitech MX Creative Console (C#)
 shared/ipc-protocol/              # JSON schema contracts
 docs/
    ARCHITECTURE_PLAN.md
    AIRIA_INTEGRATION.md
    HACKATHON_BUILD_POST.md
    DEMO_SCENARIOS.md
 scripts/
    run-demo.ps1
    smoke-test.ps1
 aria-agent-json.json              # Airia OpenAPI spec (reference)
 aria-agent-yaml.yaml              # Airia OpenAPI spec (YAML reference)
```

---

## 8. Why Airia Everywhere

- Single pipeline ID — no model selection, no prompt engineering in the client
- Enterprise teams can update the Airia pipeline to change behavior without touching application code
- Airia's execution model maps naturally to Cursivis's selection-to-action loop
- `airiaClient.js` adapter layer means swapping pipelines or adding new ones requires zero changes to routes or business logic
- Airia handles model selection, context management, and enterprise guardrails at the platform level
