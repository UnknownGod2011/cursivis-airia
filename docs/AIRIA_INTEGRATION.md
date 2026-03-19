# Airia Integration Details

This document explains how Cursivis Enterprise integrates with Airia.

---

## Core API Call

Every AI operation in Cursivis Enterprise goes through a single Airia endpoint:

```
POST https://api.airia.ai/v1/PipelineExecution/{pipelineId}
```

**Headers:**
```
Content-Type: application/json
X-API-Key: {AIRIA_API_KEY}
```

**Request body:**
```json
{
  "userInput": "string — the structured prompt",
  "conversationId": "optional GUID for multi-turn context",
  "images": ["optional base64 image strings"],
  "asyncOutput": false
}
```

**Response:**
```json
{
  "$type": "string",
  "result": "the pipeline output text",
  "executionId": "GUID — unique execution identifier for audit trail",
  "files": [],
  "images": []
}
```

---

## Adapter Layer

All Airia API calls are isolated in `src/services/airiaClient.js`. No other file in the codebase calls the Airia API directly.

```
airiaClient.js
  ├── executePipeline()       — core pipeline execution call
  ├── buildAiriaPrompt()      — packages selection context for execution calls
  ├── buildAiriaIntentPrompt()— packages selection context for intent routing calls
  ├── hasConfiguredCredentials() — validates env vars at runtime
  └── getPipelineId()         — returns configured pipeline ID
```

This means:
- Swapping pipelines requires only an env var change
- Adding a second pipeline (e.g. a dedicated intent router) requires only a new `executePipeline()` call with a different `pipelineId`
- All error handling for Airia API failures is centralized

---

## Prompt Structure

Cursivis packages selection context as a structured `userInput` string. This allows the Airia pipeline to receive full enterprise context without requiring custom API parameters.

**Execution prompt (for content analysis):**
```
[Cursivis Enterprise — legal role]
Action: explain clause
Content type: contract
Voice command: (optional)

Selected content:
{selected text}
```

**Intent routing prompt (for content classification):**
```
You are the Cursivis Enterprise intent router.
Analyze the selected content and return strict JSON only:
{
  "contentType": "email|contract|policy|ticket|support|code|report|question|general_text",
  "bestAction": "snake_case_action",
  "confidence": 0.0,
  "alternatives": ["2-4 alternative actions"]
}

Mode: smart
Action hint: (optional)
Voice command: (optional)

Selected content:
{selected text}
```

---

## Role Presets

The `CURSIVIS_ROLE_PRESET` environment variable injects an enterprise role context into every Airia prompt. This allows the same pipeline to behave differently for different teams:

| Role | Context injected |
|---|---|
| `legal` | Legal team context — contract review, compliance, risk flagging |
| `support` | Support team context — ticket triage, response drafting, escalation |
| `sales` | Sales team context — email triage, proposal review, follow-up drafting |
| `operations` | Operations context — report analysis, process documentation |
| `general` | General enterprise context (default) |

---

## Execution ID Audit Trail

Every Airia pipeline execution returns an `executionId` GUID. Cursivis passes this through to the API response:

```json
{
  "executionId": "3fa85f64-5717-4562-b3fc-2c963f66afa6"
}
```

This enables:
- Audit trail for enterprise compliance
- Debugging and tracing in the Airia dashboard
- Correlation between Cursivis actions and Airia execution logs

---

## Approval Gate

High-risk enterprise actions can be gated behind an approval step:

```
CURSIVIS_REQUIRE_APPROVAL=true
```

When enabled, actions in the `HIGH_RISK_ACTIONS` set (`compliance_check`, `flag_risks`, `escalation_check`) return an `approval_required` status instead of executing:

```json
{
  "status": "approval_required",
  "selectedAction": "compliance_check",
  "actionLabel": "Compliance Check",
  "requiresApproval": true,
  "message": "Action \"Compliance Check\" requires approval before execution."
}
```

The companion app shows a confirmation dialog before proceeding.

---

## Multi-Turn Conversations

For workflows that benefit from context continuity (e.g. iterative contract review), pass a `conversationId` in the request body. Airia maintains conversation context across executions with the same ID.

```json
{
  "text": "Now explain the indemnification clause on page 3.",
  "conversationId": "existing-conversation-guid"
}
```

---

## Error Handling

`airiaClient.js` maps Airia API errors to clear messages:

| HTTP Status | Meaning | User message |
|---|---|---|
| 401 | Invalid API key | Check AIRIA_API_KEY |
| 402 | Quota / billing | Check Airia account |
| 404 | Pipeline not found | Check AIRIA_PIPELINE_ID |
| 429 | Rate limit | Try again shortly |
| 5xx | Airia server error | Check Airia status |

The backend returns structured error responses with a `hint` field:

```json
{
  "error": "Agent request failed.",
  "details": "Airia API error 401: ...",
  "hint": "Check AIRIA_API_KEY in your .env file."
}
```

---

## Getting Your Credentials

**API Key:**
1. Go to [https://app.airia.ai](https://app.airia.ai)
2. Settings → API Keys → New API Key
3. Set scope to your project
4. Copy the key → set as `AIRIA_API_KEY`

**Pipeline ID:**
1. Open your agent in Airia Studio
2. Settings → Interfaces → View API Info (next to API interface)
3. Copy the Pipeline GUID → set as `AIRIA_PIPELINE_ID`

**Reference:** [Airia API Interface Configuration](https://explore.airia.com/building-and-deploying-agents/interface-options/api-deployment)
