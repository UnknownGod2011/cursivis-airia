# Cursivis Enterprise — Demo Scenarios

Demo walkthrough for judges. Each scenario shows the selection, expected routing, and expected output.

---

## Setup

1. Start the backend: `cd backend/airia-agent && npm start`
2. Verify health: `curl http://localhost:8080/health`
3. Launch full stack: `powershell -ExecutionPolicy Bypass -File .\scripts\run-demo.ps1 -AiriaApiKey "..." -AiriaPipelineId "..."`

---

## Scenario 1: Email Triage — Draft Reply

**Selection:**
```
From: Sarah Chen <sarah@acme.com>
Subject: Q3 Budget Review — Action Required

Hi team,

I need everyone to review the attached Q3 budget report and send me your department's variance explanations by Friday EOD. Please flag any items over $50K that weren't in the original forecast.

Thanks,
Sarah
```

**Trigger:** `Ctrl+Alt+Space`

**Expected routing:**
```json
{
  "detectedType": "email",
  "selectedAction": "draft_reply",
  "actionLabel": "Draft Reply",
  "routingConfidence": "high"
}
```

**Expected result:** A professional reply draft acknowledging the request, confirming the Friday deadline, and noting the $50K threshold.

**Take Action:** Inserts the draft into the active Gmail or Outlook composer.

---

## Scenario 2: Contract Review — Explain Clause

**Selection:**
```
8.3 Limitation of Liability. In no event shall either party be liable to the other for any indirect, incidental, special, exemplary, or consequential damages, including but not limited to loss of revenue, loss of profits, loss of business, or loss of data, arising out of or in connection with this Agreement, even if such party has been advised of the possibility of such damages. Each party's total cumulative liability arising out of or related to this Agreement shall not exceed the total fees paid or payable by Customer in the twelve (12) months preceding the claim.
```

**Trigger:** `Ctrl+Alt+Space`

**Expected routing:**
```json
{
  "detectedType": "contract",
  "selectedAction": "explain_clause",
  "actionLabel": "Explain Clause",
  "routingConfidence": "high"
}
```

**Expected result:** Plain-English explanation: this clause caps the vendor's liability at 12 months of fees and excludes indirect damages like lost profits.

**Guided Mode alternatives:** `flag_risks`, `rewrite_plain`, `compliance_check`

---

## Scenario 3: Support Ticket — Summarize and Draft Response

**Selection:**
```
Ticket #48291 — Priority: High
Customer: Globex Corp
Submitted: 2026-03-19 09:14 UTC

We've been experiencing intermittent login failures for approximately 30% of our users since yesterday's deployment. The error message shown is "Session token validation failed." Our IT team has confirmed this is not a network issue on our end. This is blocking our sales team from accessing the CRM during peak hours. We need an urgent resolution.
```

**Trigger:** `Ctrl+Alt+Space`

**Expected routing:**
```json
{
  "detectedType": "ticket",
  "selectedAction": "summarize_ticket",
  "actionLabel": "Summarize Ticket",
  "routingConfidence": "high"
}
```

**Expected result:** Concise summary: High-priority login failure affecting 30% of Globex Corp users since yesterday's deployment. Session token validation error. Blocking sales team CRM access during peak hours.

**Guided Mode:** Switch to `draft_response` for a professional support reply, or `escalation_check` to assess if this needs escalation.

---

## Scenario 4: Code Review — Debug

**Selection:**
```python
def calculate_discount(price, discount_percent):
    discount = price * discount_percent
    final_price = price - discount
    return final_price

result = calculate_discount(100, 20)
print(f"Final price: {result}")
```

**Trigger:** `Ctrl+Alt+Space`

**Expected routing:**
```json
{
  "detectedType": "code",
  "selectedAction": "explain_code",
  "actionLabel": "Explain Code",
  "routingConfidence": "high"
}
```

**Expected result:** Explanation of the function, noting the bug: `discount_percent` should be divided by 100 (e.g. `0.20` not `20`) for correct percentage calculation.

---

## Scenario 5: Report Analysis — Extract Insights

**Selection:**
```
Q3 2026 Performance Summary

Revenue came in at $4.2M, up 12% YoY but 8% below forecast. The shortfall was driven primarily by EMEA underperformance (-23% vs target) due to delayed enterprise deals. APAC exceeded targets by 15%, driven by strong SMB growth. North America was flat at +2% YoY. Customer acquisition cost increased 18% due to higher paid media spend. Net revenue retention held at 108%. Headcount grew from 142 to 167 (+18%).
```

**Trigger:** `Ctrl+Alt+Space`

**Expected routing:**
```json
{
  "detectedType": "report",
  "selectedAction": "summarize",
  "actionLabel": "Summarize",
  "routingConfidence": "high"
}
```

**Guided Mode alternatives:** `extract_insights`, `bullet_points`, `extract_action_items`

**Expected result (extract_insights):** Key insights: EMEA missed by 23%, APAC exceeded by 15%, CAC up 18%, NRR healthy at 108%, headcount grew 18%.

---

## Scenario 6: Voice Command

**Hold trigger:** `Ctrl+Alt+V`

**Spoken command:** "Translate this to French"

**Selection:** Any English text

**Expected result:** French translation of the selected text.

---

## Scenario 7: Approval Gate (High-Risk Action)

**Selection:** A compliance-sensitive policy document

**Guided Mode:** Select `compliance_check`

**With `CURSIVIS_REQUIRE_APPROVAL=true`:**

**Expected response:**
```json
{
  "status": "approval_required",
  "selectedAction": "compliance_check",
  "actionLabel": "Compliance Check",
  "requiresApproval": true,
  "message": "Action \"Compliance Check\" requires approval before execution."
}
```

**Companion app:** Shows confirmation dialog before proceeding.

---

## Hotkeys

| Action | Shortcut |
|---|---|
| Trigger | `Ctrl+Alt+Space` |
| Take Action | `Ctrl+Alt+A` |
| Voice | `Ctrl+Alt+V` |
