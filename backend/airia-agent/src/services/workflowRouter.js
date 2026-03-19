/**
 * workflowRouter.js
 * Maps enterprise actions to safe, user-triggered execution workflows.
 *
 * These are "Take Action" flows — the next step after the AI has produced a result.
 * Every execution is: user-triggered, explicit, reviewable, and safe.
 * Nothing executes automatically.
 *
 * Supported workflows:
 *   - email_send_prep    → package a draft reply for the user to review and send
 *   - form_fill_prep     → extract structured fields for the user to paste into a form
 *   - ticket_update_prep → format a ticket response for the user to submit
 *   - clipboard_copy     → prepare content for clipboard insertion
 *   - document_insert    → prepare content for document insertion
 */

import { executePipeline } from "./airiaClient.js";

// ── Workflow definitions ──────────────────────────────────────────────────────

const WORKFLOWS = {
  email_send_prep: {
    label: "Prepare Email to Send",
    description: "Packages the AI-drafted reply into a ready-to-send email format.",
    requiresApproval: true,
    applicableActions: ["draft_reply", "polish_email", "draft_response"]
  },
  form_fill_prep: {
    label: "Prepare Form Fill",
    description: "Extracts structured fields from the AI result for pasting into a form.",
    requiresApproval: false,
    applicableActions: ["summarize_ticket", "extract_action_items", "compliance_check"]
  },
  ticket_update_prep: {
    label: "Prepare Ticket Update",
    description: "Formats the AI response as a ticket comment or status update.",
    requiresApproval: true,
    applicableActions: ["draft_response", "summarize_ticket", "escalation_check"]
  },
  clipboard_copy: {
    label: "Copy to Clipboard",
    description: "Prepares the result for clipboard insertion.",
    requiresApproval: false,
    applicableActions: ["*"]
  },
  document_insert: {
    label: "Insert into Document",
    description: "Formats the result for insertion at the current cursor position.",
    requiresApproval: false,
    applicableActions: ["rewrite", "rewrite_plain", "bullet_points", "summarize", "translate"]
  }
};

/**
 * Get available execution workflows for a given action and content type.
 *
 * @param {string} action       - The action that was just executed
 * @param {string} contentType  - The detected content type
 * @returns {Array<{workflowId: string, label: string, description: string, requiresApproval: boolean}>}
 */
export function getAvailableWorkflows(action, contentType) {
  return Object.entries(WORKFLOWS)
    .filter(([, def]) =>
      def.applicableActions.includes("*") ||
      def.applicableActions.includes(action)
    )
    .map(([workflowId, def]) => ({
      workflowId,
      label: def.label,
      description: def.description,
      requiresApproval: def.requiresApproval
    }));
}

/**
 * Execute a workflow — prepares the AI result for a specific enterprise action.
 * Always returns a structured payload for the user to review before acting.
 *
 * @param {object} opts
 * @param {string} opts.workflowId    - The workflow to execute
 * @param {string} opts.aiResult      - The AI-generated result text
 * @param {string} opts.originalText  - The original selected text
 * @param {string} opts.action        - The action that produced the result
 * @param {string} opts.contentType   - The detected content type
 * @param {string} [opts.rolePreset]  - Enterprise role preset
 * @returns {{ workflowId, label, payload, requiresApproval, instructions, timestampUtc }}
 */
export async function executeWorkflow({
  workflowId,
  aiResult,
  originalText,
  action,
  contentType,
  rolePreset
}) {
  const workflow = WORKFLOWS[workflowId];
  if (!workflow) {
    throw new Error(`Unknown workflow: "${workflowId}". Available: ${Object.keys(WORKFLOWS).join(", ")}`);
  }

  const role = rolePreset || process.env.CURSIVIS_ROLE_PRESET || "general";

  // Build a workflow-specific prompt to structure the AI result
  const userInput = buildWorkflowPrompt({ workflowId, aiResult, originalText, action, contentType, role });

  let structuredPayload;
  try {
    const { result } = await executePipeline({ userInput });
    structuredPayload = parseWorkflowResult(workflowId, result);
  } catch {
    // Fallback: return the raw AI result as the payload
    structuredPayload = { content: aiResult, raw: true };
  }

  return {
    workflowId,
    label: workflow.label,
    payload: structuredPayload,
    requiresApproval: workflow.requiresApproval,
    instructions: getWorkflowInstructions(workflowId),
    timestampUtc: new Date().toISOString()
  };
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function buildWorkflowPrompt({ workflowId, aiResult, originalText, action, contentType, role }) {
  const prompts = {
    email_send_prep: [
      `[Cursivis Enterprise — ${role} role]`,
      "Format the following AI-drafted email reply as a ready-to-send email.",
      "Return strict JSON only:",
      JSON.stringify({ subject: "string", to: "string or empty", body: "string", tone: "string" }, null, 2),
      `Original content type: ${contentType}`,
      `Action: ${action}`,
      `AI draft:\n${aiResult}`
    ].join("\n"),

    form_fill_prep: [
      `[Cursivis Enterprise — ${role} role]`,
      "Extract structured fields from the following AI result for form filling.",
      "Return strict JSON only with field names as keys and extracted values as strings.",
      `Content type: ${contentType}`,
      `AI result:\n${aiResult}`
    ].join("\n"),

    ticket_update_prep: [
      `[Cursivis Enterprise — ${role} role]`,
      "Format the following AI result as a ticket comment or status update.",
      "Return strict JSON only:",
      JSON.stringify({ comment: "string", status: "string or empty", priority: "string or empty", tags: [] }, null, 2),
      `AI result:\n${aiResult}`
    ].join("\n"),

    clipboard_copy: null, // No AI call needed — use raw result
    document_insert: null  // No AI call needed — use raw result
  };

  return prompts[workflowId] || `Format this content for ${workflowId}:\n\n${aiResult}`;
}

function parseWorkflowResult(workflowId, raw) {
  if (!raw?.trim()) return { content: raw };
  const trimmed = raw.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
  const candidate = fenced?.[1]?.trim() || trimmed;
  try { return JSON.parse(candidate); } catch { /* fall through */ }
  const s = candidate.indexOf("{");
  const e = candidate.lastIndexOf("}");
  if (s >= 0 && e > s) {
    try { return JSON.parse(candidate.slice(s, e + 1)); } catch { /* fall through */ }
  }
  return { content: raw };
}

function getWorkflowInstructions(workflowId) {
  const instructions = {
    email_send_prep: "Review the prepared email below. When ready, copy the body and send from your email client.",
    form_fill_prep: "Review the extracted fields below. Copy each value into the corresponding form field.",
    ticket_update_prep: "Review the ticket update below. When ready, paste it into your ticketing system.",
    clipboard_copy: "The result has been prepared for clipboard. Click Copy to copy it.",
    document_insert: "The result is ready to insert. Click Insert to place it at your cursor position."
  };
  return instructions[workflowId] || "Review the prepared content and take action when ready.";
}
