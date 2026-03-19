# How I Built Cursivis Enterprise: An Airia-Powered Selection-to-Action Agent

Built for the **Airia Everywhere Hackathon**.

---

## Introduction

Most enterprise AI tools still start with the same workflow: open a chat window, explain context, paste content, wait for an answer, then manually apply that answer somewhere else.

I wanted to build something different.

That idea became **Cursivis Enterprise**:

> **Selection = Context · Trigger = Intent · Airia = Intelligence**

Instead of moving work into a prompt box, Cursivis brings Airia intelligence directly to what the user is already looking at. The user selects text — an email, a contract clause, a support ticket — presses a trigger, and Airia classifies the content, routes it to the right enterprise specialist action, and returns the most useful result.

---

## Why Airia Everywhere

The "Airia Everywhere" track is exactly what Cursivis is built for. The goal isn't to build another chat interface — it's to embed Airia intelligence into the places where enterprise workers already spend their time.

Cursivis puts Airia:
- Inside the email client (draft replies, summarize threads)
- Inside the contract review workflow (explain clauses, flag risks)
- Inside the support queue (summarize tickets, draft responses)
- Inside any document or report (extract insights, rewrite plain English)

The user never leaves their current context. Airia comes to them.

---

## Core Product Idea

The main interaction loop is simple:

1. The user selects something on screen
2. The user presses a trigger
3. Airia classifies the content and routes it to a specialist action
4. Cursivis returns the most useful enterprise result
5. The user can optionally press **Take Action** to execute it in the browser

The same trigger behaves differently depending on what is selected:

- an email thread → summarized or replied to
- a contract clause → explained in plain English
- a support ticket → summarized with escalation check
- broken code → debugged
- a report → key insights extracted

---

## How I Built It

### Architecture

Cursivis is a multi-part system:

- a **Windows companion app** in WPF and .NET 8
- an **Airia Agent Backend** in Node.js using the Airia Pipeline Execution API
- a **specialist action router** that classifies content and routes to the right enterprise handler
- a **Chromium browser extension** for real current-tab actions
- a **local browser bridge** for DOM-aware execution
- integration with the **Logitech MX Creative Console** interaction model

### Airia Integration

The key architectural decision was to use a single adapter layer — `airiaClient.js` — as the only point of contact with the Airia API. Every AI call in the system goes through:

```
POST https://api.airia.ai/v1/PipelineExecution/{pipelineId}
```

This means:
- The pipeline ID is the only configuration needed — no model selection, no prompt engineering in the client
- Enterprise teams can update the Airia pipeline to change behavior without touching application code
- All error handling, retry logic, and audit trail (via `executionId`) is centralized

### Prompt Design

Each Airia pipeline call packages selection context as a structured `userInput` string:

```
[Cursivis Enterprise — legal role]
Action: explain clause
Content type: contract

Selected content:
{selected text}
```

This gives the Airia pipeline full enterprise context without requiring custom API parameters. The role preset (`legal`, `support`, `sales`, `operations`) is injected at the prompt level, allowing the same pipeline to serve different enterprise teams.

### Enterprise Specialist Actions

The `actionRouter.js` module maps content types to enterprise-appropriate actions:

- `email` → `draft_reply`, `polish_email`, `summarize_thread`, `extract_action_items`
- `contract` / `policy` → `explain_clause`, `flag_risks`, `rewrite_plain`, `compliance_check`
- `ticket` / `support` → `summarize_ticket`, `draft_response`, `escalation_check`
- `report` → `summarize`, `extract_insights`, `bullet_points`

High-risk actions (`compliance_check`, `flag_risks`, `escalation_check`) can be gated behind an approval step — the backend returns `status: "approval_required"` and the companion app shows a confirmation dialog.

### Routing Metadata

Every response includes visible routing metadata:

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

This makes the AI decision-making visible and demoable. Judges can see exactly what Airia decided and why.

---

## Demo Scenarios

See [DEMO_SCENARIOS.md](DEMO_SCENARIOS.md) for full demo walkthrough with expected outputs.

---

## What Makes This Different

Cursivis is not a chatbot. The interaction model is fundamentally different:

| Generic AI assistant | Cursivis Enterprise |
|---|---|
| User opens chat window | User selects content in context |
| User explains context | Context is captured automatically |
| User pastes content | Content is captured automatically |
| User waits for response | Response appears in orb UI |
| User manually applies result | Result can be executed in browser |

The AI comes to the user. The user never leaves their workflow.

---

## Roadmap

- Confidence-based action suggestions with visual confidence indicators
- Activity history and audit trail panel
- Stronger empty/error/loading states in the orb UI
- Copy / replace / insert actions from result panel
- Demo-friendly sample workflows for each enterprise use case
- Multi-pipeline support (dedicated intent router + execution pipeline)
- Streaming output via Airia SSE (`asyncOutput: true`)
