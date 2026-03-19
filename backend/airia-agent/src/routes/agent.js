/**
 * routes/agent.js
 * POST /agent — main agentic endpoint for Cursivis Enterprise
 *
 * Returns a structured response including:
 *   - detectedType: classified content type
 *   - selectedAction: the specialist action chosen
 *   - routingConfidence: "high" | "medium" | "low"
 *   - routingReasoning: one-sentence explanation
 *   - requiresApproval: true for high-risk enterprise actions
 *   - result: the AI-generated output
 *
 * Powered by Airia pipeline execution.
 */

import { Router } from "express";
import { inferIntent, analyzeSelection, generateActionPlan, generateResponse } from "../services/airiaAgent.js";
import { routeWithAI, routeToSpecialist } from "../core/actionRouter.js";
import { logAction } from "../services/auditLog.js";

const router = Router();

const REQUIRE_APPROVAL = process.env.CURSIVIS_REQUIRE_APPROVAL === "true";

router.post("/", async (req, res) => {
  const {
    text,
    imageBase64,
    imageMimeType,
    audioBase64,
    action,
    mode = "smart",
    voiceCommand,
    browserContext,
    rolePreset,
    metadata
  } = req.body ?? {};

  if (!text && !imageBase64 && !audioBase64) {
    return res.status(400).json({ error: "At least one of text, imageBase64, or audioBase64 is required." });
  }

  try {
    // 1. Infer intent via Airia
    const intentResult = await inferIntent({
      selectionKind: imageBase64 ? "image" : "text",
      text,
      imageBase64,
      mode,
      actionHint: action,
      voiceCommand
    });

    // 2. Route to specialist action
    let routing;
    if (text && !action) {
      routing = await routeWithAI({ text, actionHint: action, voiceCommand });
    } else {
      routing = routeToSpecialist({
        text: text || "",
        contentType: intentResult.contentType,
        actionHint: action || intentResult.bestAction,
        voiceCommand,
        confidence: intentResult.confidence
      });
    }

    const resolvedAction = routing.action;

    // 3. Approval gate for high-risk actions
    if (REQUIRE_APPROVAL && routing.requiresApproval) {
      logAction({
        action: resolvedAction,
        contentType: routing.contentType,
        rolePreset: rolePreset || process.env.CURSIVIS_ROLE_PRESET,
        requiresApproval: true,
        outcome: "approval_required"
      });
      return res.json({
        protocolVersion: "1.0.0",
        status: "approval_required",
        detectedType: routing.contentType,
        selectedAction: resolvedAction,
        actionLabel: routing.label,
        routingConfidence: routing.confidenceLabel,
        routingReasoning: routing.reasoning,
        requiresApproval: true,
        message: `Action "${routing.label}" requires approval before execution.`,
        timestampUtc: new Date().toISOString()
      });
    }

    // 4. Analyze selection with the resolved action via Airia
    const analysisResult = await analyzeSelection({
      text,
      imageBase64,
      imageMimeType,
      action: resolvedAction,
      contentType: routing.contentType,
      voiceCommand,
      rolePreset: rolePreset || process.env.CURSIVIS_ROLE_PRESET
    });

    // 5. Optionally generate browser action plan
    let browserPlan = null;
    if (browserContext && typeof browserContext === "object") {
      browserPlan = await generateActionPlan(resolvedAction, {
        originalText: text,
        resultText: analysisResult.text,
        action: resolvedAction,
        voiceCommand,
        contentType: routing.contentType,
        browserContext
      });
    }

    // 6. Build structured response
    const resultType = mapActionToResultType(resolvedAction);
    const response = generateResponse(resultType, {
      content: analysisResult.text,
      intent: intentResult.bestAction,
      action: resolvedAction,
      alternatives: intentResult.alternatives,
      browserPlan,
      mode,
      executionId: analysisResult.executionId,
      structured: analysisResult.structured
    });

    logAction({
      action: resolvedAction,
      contentType: routing.contentType,
      rolePreset: rolePreset || process.env.CURSIVIS_ROLE_PRESET,
      requiresApproval: routing.requiresApproval,
      executionId: analysisResult.executionId,
      latencyMs: analysisResult.latencyMs,
      outcome: "success"
    });

    return res.json({
      ...response,
      // Routing metadata — visible in UI and demo
      detectedType: routing.contentType,
      selectedAction: resolvedAction,
      actionLabel: routing.label,
      routingConfidence: routing.confidenceLabel,
      routingReasoning: routing.reasoning,
      requiresApproval: routing.requiresApproval,
      // Performance metadata
      latencyMs: analysisResult.latencyMs,
      provider: "Airia",
      timestampUtc: new Date().toISOString()
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    const status = /429|rate limit|quota|402/i.test(msg) ? 429
      : /401|unauthorized/i.test(msg) ? 401
      : 500;
    logAction({
      action: action || "unknown",
      contentType: "unknown",
      outcome: "error",
      errorMessage: msg
    });
    return res.status(status).json({
      error: "Agent request failed.",
      details: msg,
      hint: status === 401
        ? "Check AIRIA_API_KEY in your .env file."
        : status === 429
        ? "Airia quota or rate limit reached. Try again shortly."
        : "Check server logs for details."
    });
  }
});

function mapActionToResultType(action) {
  const map = {
    summarize:          "summary",
    summarize_thread:   "summary",
    summarize_ticket:   "summary",
    rewrite:            "rewrite",
    rewrite_plain:      "rewrite",
    answer_question:    "answer",
    debug_code:         "debug",
    explain:            "explain",
    explain_code:       "explain",
    explain_clause:     "explain",
    improve_code:       "code",
    draft_reply:        "draft",
    draft_response:     "draft",
    polish_email:       "draft",
    translate:          "translation",
    bullet_points:      "bullets",
    extract_insights:   "insights",
    extract_action_items: "insights",
    flag_risks:         "insights",
    compliance_check:   "insights",
    escalation_check:   "insights",
    describe_image:     "description",
    extract_key_details: "description"
  };
  return map[action] ?? "summary";
}

export default router;
