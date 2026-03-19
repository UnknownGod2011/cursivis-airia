/**
 * routes/execute.js
 * POST /execute-action — safe, user-triggered enterprise action execution.
 *
 * This endpoint is the "Take Action" step — it comes AFTER the AI has produced
 * a result and the user explicitly chooses to act on it.
 *
 * Every execution is:
 *   - User-triggered (never automatic)
 *   - Explicit (user selects a workflow)
 *   - Reviewable (returns a structured payload for review before acting)
 *   - Safe (no side effects — prepares content, does not send/submit anything)
 *
 * Also exposes:
 *   GET /execute-action/workflows?action=&contentType= — list available workflows
 *   GET /execute-action/audit                          — recent audit trail
 *   GET /execute-action/audit/summary                 — audit summary stats
 */

import { Router } from "express";
import { getAvailableWorkflows, executeWorkflow } from "../services/workflowRouter.js";
import { logAction, getRecentEntries, getAuditSummary } from "../services/auditLog.js";

const router = Router();

// ── List available workflows for a given action ───────────────────────────────
router.get("/workflows", (req, res) => {
  const { action = "", contentType = "general_text" } = req.query;
  const workflows = getAvailableWorkflows(action, contentType);
  return res.json({ workflows, action, contentType });
});

// ── Audit trail ───────────────────────────────────────────────────────────────
router.get("/audit", (req, res) => {
  const limit = Math.min(Number(req.query.limit) || 50, 200);
  return res.json({ entries: getRecentEntries(limit) });
});

router.get("/audit/summary", (_req, res) => {
  return res.json(getAuditSummary());
});

// ── Execute a workflow ────────────────────────────────────────────────────────
router.post("/", async (req, res) => {
  const {
    workflowId,
    aiResult,
    originalText,
    action,
    contentType = "general_text",
    rolePreset,
    requestId
  } = req.body ?? {};

  if (!workflowId) {
    return res.status(400).json({ error: "workflowId is required." });
  }
  if (!aiResult) {
    return res.status(400).json({ error: "aiResult is required — pass the AI-generated result to execute against." });
  }

  try {
    const result = await executeWorkflow({
      workflowId,
      aiResult,
      originalText: originalText || "",
      action: action || "summarize",
      contentType,
      rolePreset
    });

    logAction({
      action: action || "summarize",
      contentType,
      rolePreset,
      requiresApproval: result.requiresApproval,
      outcome: "success",
      requestId
    });

    return res.json({ ...result, requestId });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    const status = /unknown workflow/i.test(msg) ? 400
      : /429|rate limit|quota/i.test(msg) ? 429
      : 500;

    logAction({
      action: action || "summarize",
      contentType,
      rolePreset,
      outcome: "error",
      errorMessage: msg,
      requestId
    });

    return res.status(status).json({ error: "Workflow execution failed.", details: msg });
  }
});

export default router;
