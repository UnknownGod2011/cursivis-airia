/**
 * actionRouter.js
 * Cursivis Enterprise specialist action router.
 *
 * Classifies selected content and routes it to the most appropriate
 * enterprise specialist action. Returns routing metadata visible in
 * the response payload so the UI can show:
 *   "Detected type: contract"
 *   "Selected action: explain_clause"
 *   "Confidence: high"
 *
 * Powered by Airia pipeline execution.
 */

import { executePipeline, hasConfiguredCredentials } from "../services/airiaClient.js";

// ── Enterprise specialist actions ─────────────────────────────────────────────
export const SPECIALIST_ACTIONS = {
  // Email triage
  draft_reply:        { label: "Draft Reply",         contentTypes: ["email"] },
  polish_email:       { label: "Polish Email",         contentTypes: ["email"] },
  summarize_thread:   { label: "Summarize Thread",     contentTypes: ["email"] },
  extract_action_items: { label: "Extract Action Items", contentTypes: ["email", "report"] },

  // Contract / legal / compliance
  explain_clause:     { label: "Explain Clause",       contentTypes: ["contract", "policy"] },
  flag_risks:         { label: "Flag Risks",           contentTypes: ["contract", "policy"] },
  rewrite_plain:      { label: "Rewrite Plain English", contentTypes: ["contract", "policy", "report"] },
  compliance_check:   { label: "Compliance Check",     contentTypes: ["contract", "policy"] },

  // Support / tickets
  summarize_ticket:   { label: "Summarize Ticket",     contentTypes: ["ticket", "support"] },
  draft_response:     { label: "Draft Response",       contentTypes: ["ticket", "support", "email"] },
  escalation_check:   { label: "Escalation Check",     contentTypes: ["ticket", "support"] },

  // General enterprise text
  summarize:          { label: "Summarize",            contentTypes: ["report", "article", "general_text"] },
  rewrite:            { label: "Rewrite",              contentTypes: ["general_text", "email", "report"] },
  bullet_points:      { label: "Bullet Points",        contentTypes: ["report", "general_text", "article"] },
  extract_insights:   { label: "Extract Insights",     contentTypes: ["report", "article", "general_text"] },
  translate:          { label: "Translate",            contentTypes: ["general_text", "report"] },

  // Code
  explain_code:       { label: "Explain Code",         contentTypes: ["code"] },
  debug_code:         { label: "Debug Code",           contentTypes: ["code"] },
  improve_code:       { label: "Improve Code",         contentTypes: ["code"] },

  // Questions
  answer_question:    { label: "Answer Question",      contentTypes: ["question"] },

  // Image
  describe_image:     { label: "Describe Image",       contentTypes: ["image"] },
  extract_key_details: { label: "Extract Details",     contentTypes: ["image", "report"] }
};

// ── High-risk actions requiring approval ──────────────────────────────────────
export const HIGH_RISK_ACTIONS = new Set([
  "compliance_check",
  "flag_risks",
  "escalation_check"
]);

// ── Confidence label ──────────────────────────────────────────────────────────
function confidenceLabel(score) {
  if (score >= 0.85) return "high";
  if (score >= 0.65) return "medium";
  return "low";
}

// ── Heuristic routing by content type ────────────────────────────────────────
export function routeToSpecialist({ text = "", contentType = "general_text", actionHint = "", voiceCommand = "", confidence = 0.75 }) {
  if (actionHint && SPECIALIST_ACTIONS[actionHint]) {
    return {
      action: actionHint,
      label: SPECIALIST_ACTIONS[actionHint].label,
      contentType,
      confidence,
      confidenceLabel: confidenceLabel(confidence),
      reasoning: `User explicitly requested "${actionHint}".`,
      requiresApproval: HIGH_RISK_ACTIONS.has(actionHint)
    };
  }

  const typeRoutes = {
    code:         hasBrokenCode(text) ? "debug_code" : "explain_code",
    email:        looksLikeIncomingEmail(text) ? "draft_reply" : "polish_email",
    contract:     "explain_clause",
    policy:       "explain_clause",
    ticket:       "summarize_ticket",
    support:      "draft_response",
    question:     "answer_question",
    report:       "summarize",
    article:      "summarize",
    image:        "describe_image",
    general_text: "summarize"
  };

  const action = typeRoutes[contentType] ?? "summarize";
  const specialist = SPECIALIST_ACTIONS[action];

  return {
    action,
    label: specialist?.label ?? action,
    contentType,
    confidence,
    confidenceLabel: confidenceLabel(confidence),
    reasoning: `Content classified as "${contentType}" → routed to "${action}".`,
    requiresApproval: HIGH_RISK_ACTIONS.has(action)
  };
}

// ── AI-powered routing via Airia ──────────────────────────────────────────────
export async function routeWithAI({ text, actionHint, voiceCommand }) {
  if (!hasConfiguredCredentials()) {
    return routeToSpecialist({ text, actionHint, voiceCommand });
  }

  try {
    const userInput = [
      "You are the Cursivis Enterprise intent router.",
      "Classify the selected content and choose the best enterprise action.",
      "Return strict JSON only:",
      JSON.stringify({
        contentType: "email|contract|policy|ticket|support|code|report|question|general_text",
        action: "snake_case_action",
        label: "Human-readable label",
        confidence: 0.0,
        reasoning: "one sentence",
        alternatives: ["2-4 alternative actions"]
      }, null, 2),
      actionHint ? `Action hint: ${actionHint}` : null,
      voiceCommand ? `Voice command: ${voiceCommand}` : null,
      "",
      "Selected content:",
      text.slice(0, 8000)
    ].filter(v => v !== null).join("\n");

    const { result } = await executePipeline({ userInput });

    const parsed = parseJsonObject(result);
    if (!parsed?.action) throw new Error("No action in routing response");

    const action = parsed.action;
    const specialist = SPECIALIST_ACTIONS[action];
    const conf = typeof parsed.confidence === "number" ? parsed.confidence : 0.75;

    return {
      action,
      label: parsed.label || specialist?.label || action,
      contentType: parsed.contentType || "general_text",
      confidence: conf,
      confidenceLabel: confidenceLabel(conf),
      reasoning: parsed.reasoning || `Routed to "${action}".`,
      alternatives: Array.isArray(parsed.alternatives) ? parsed.alternatives : [],
      requiresApproval: HIGH_RISK_ACTIONS.has(action)
    };
  } catch {
    return routeToSpecialist({ text, actionHint, voiceCommand });
  }
}

// ── Helpers ───────────────────────────────────────────────────────────────────
function hasBrokenCode(text) {
  return /\b(syntaxerror|typeerror|referenceerror|exception|undefined|unexpected token|compilation failed|traceback)\b/i.test(text);
}

function looksLikeIncomingEmail(text) {
  return /(^|\n)\s*(from|to|cc|bcc|sent|date|subject):/i.test(text) ||
    /\b(on .+ wrote:|forwarded message|original message|re:|fwd:)\b/i.test(text);
}

function parseJsonObject(raw) {
  if (!raw?.trim()) return null;
  const trimmed = raw.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
  const candidate = fenced?.[1]?.trim() || trimmed;
  try { return JSON.parse(candidate); } catch { /* fall through */ }
  const s = candidate.indexOf("{");
  const e = candidate.lastIndexOf("}");
  if (s < 0 || e <= s) return null;
  try { return JSON.parse(candidate.slice(s, e + 1)); } catch { return null; }
}
