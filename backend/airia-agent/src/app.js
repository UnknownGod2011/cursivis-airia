/**
 * app.js
 * Cursivis Enterprise â€” Express application factory.
 * Powered by Airia pipeline execution.
 */

import express from "express";
import cors from "cors";
import agentRouter from "./routes/agent.js";
import voiceRouter from "./routes/voice.js";
import planRouter from "./routes/plan.js";
import executeRouter from "./routes/execute.js";
import {
  alternativesForType,
  extendedAlternativesForType,
  fallbackActionForType,
  normalizeActionHint
} from "./contentClassifier.js";
import { createBrowserActionPlanner } from "./browserActionPlanner.js";
import { inferIntent, analyzeSelection } from "./services/airiaAgent.js";
import { hasConfiguredCredentials } from "./services/airiaClient.js";

const TEXT_SELECTION_KINDS = new Set(["text", "text_image"]);
const USEFUL_TRANSFORM_ACTIONS = new Set([
  "polish_email", "draft_reply", "draft_response", "rewrite", "rewrite_plain",
  "translate", "bullet_points", "summarize", "summarize_thread", "summarize_ticket",
  "explain", "extract_insights", "extract_action_items", "explain_clause"
]);

function withTimeout(promise, timeoutMs, fallbackValue) {
  let timer = null;
  const timeoutPromise = new Promise((resolve) => {
    timer = setTimeout(() => resolve(fallbackValue), timeoutMs);
  });
  return Promise.race([promise, timeoutPromise]).finally(() => {
    if (timer) clearTimeout(timer);
  });
}

function getErrorMessage(error) {
  return error instanceof Error ? error.message : String(error);
}

function isQuotaOrRateLimitError(message) {
  return /quota exceeded|rate limit|429|402/i.test(message);
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function estimateConfidence({ routedConfidence, guardrailApplied, resolvedAction, selectionType }) {
  let score = Number.isFinite(routedConfidence) ? routedConfidence : 0.76;
  if (guardrailApplied) score -= 0.08;
  if (resolvedAction === "answer_question" && selectionType === "question") score += 0.05;
  if (resolvedAction === "improve_code" && selectionType === "code") score += 0.04;
  return clamp(score, 0.5, 0.99);
}

export function createApp() {
  const app = express();

  app.use(cors());
  app.use(express.json({ limit: "10mb" }));

  const planBrowserAction = createBrowserActionPlanner({
    generateText: async ({ prompt }) => {
      const { analyzeSelection: analyze } = await import("./services/airiaAgent.js");
      const result = await analyze({ text: prompt, action: "plan_browser_action", contentType: "general_text" });
      return { text: result.text };
    }
  });

  // â”€â”€ Health â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  app.get("/health", (_req, res) => {
    res.json({
      ok: true,
      service: "airia-agent",
      provider: "Airia",
      pipelineId: process.env.AIRIA_PIPELINE_ID || "(not set)",
      credentialsConfigured: hasConfiguredCredentials(),
      ts: new Date().toISOString()
    });
  });

  // â”€â”€ Modular routes â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  app.use("/agent", agentRouter);
  app.use("/voice", voiceRouter);
  app.use("/plan", planRouter);
  app.use("/execute-action", executeRouter);

  // â”€â”€ /analyze â€” companion app route â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  app.post("/analyze", async (req, res) => {
    const body = req.body ?? {};
    const {
      requestId,
      mode = "smart",
      selection = {},
      context = {}
    } = body;

    const { kind = "text", text = "", imageBase64, imageMimeType } = selection;
    const { voiceCommand, rolePreset } = context;

    try {
      const intentResult = await withTimeout(
        inferIntent({ selectionKind: kind, text, imageBase64, mode, actionHint: "", voiceCommand }),
        10000,
        { contentType: "general_text", bestAction: "summarize", confidence: 0.7, alternatives: [] }
      );

      const resolvedAction = intentResult.bestAction || fallbackActionForType(intentResult.contentType);
      const guardrailApplied = !USEFUL_TRANSFORM_ACTIONS.has(resolvedAction) && TEXT_SELECTION_KINDS.has(kind);

      const analysisResult = await withTimeout(
        analyzeSelection({
          text,
          imageBase64,
          imageMimeType,
          action: resolvedAction,
          contentType: intentResult.contentType,
          voiceCommand,
          rolePreset: rolePreset || process.env.CURSIVIS_ROLE_PRESET
        }),
        15000,
        null
      );

      if (!analysisResult) {
        return res.status(504).json({ error: "Airia pipeline timed out. Try again." });
      }

      const confidence = estimateConfidence({
        routedConfidence: intentResult.confidence,
        guardrailApplied,
        resolvedAction,
        selectionType: intentResult.contentType
      });

      const alternatives = intentResult.alternatives?.length
        ? intentResult.alternatives
        : alternativesForType(intentResult.contentType);

      const primaryResult = analysisResult.text;
      const structuredPayload = analysisResult.structured ?? null;

      // Debug: log what we're sending so we can confirm the result field is clean
      console.log(`[/analyze] result.len=${primaryResult?.length} result.preview=${JSON.stringify(primaryResult?.slice(0, 80))} structured.actions=${structuredPayload?.actions?.length ?? 0}`);

      return res.json({
        protocolVersion: "1.0.0",
        requestId,
        action: resolvedAction,
        intent: intentResult.bestAction,
        result: primaryResult,
        confidence,
        alternatives,
        contentType: intentResult.contentType,
        latencyMs: analysisResult.latencyMs,
        executionId: analysisResult.executionId,
        structured: structuredPayload,
        provider: "Airia",
        timestampUtc: new Date().toISOString()
      });
    } catch (err) {
      const msg = getErrorMessage(err);
      const status = isQuotaOrRateLimitError(msg) ? 429 : 500;
      return res.status(status).json({ error: "Analysis failed.", details: msg });
    }
  });

  // â”€â”€ /suggest-actions â€” guided mode â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  app.post("/suggest-actions", async (req, res) => {
    const body = req.body ?? {};
    const { requestId, mode = "guided", selection = {}, context = {} } = body;
    const { kind = "text", text = "", imageBase64 } = selection;
    const { voiceCommand } = context;

    try {
      const intentResult = await withTimeout(
        inferIntent({ selectionKind: kind, text, imageBase64, mode, actionHint: "", voiceCommand }),
        10000,
        { contentType: "general_text", bestAction: "summarize", confidence: 0.7, alternatives: [] }
      );

      const primaryAction = intentResult.bestAction || fallbackActionForType(intentResult.contentType);
      const baseAlternatives = intentResult.alternatives?.length
        ? intentResult.alternatives
        : alternativesForType(intentResult.contentType);

      const extendedAlternatives = extendedAlternativesForType(intentResult.contentType);
      const allOptions = [primaryAction, ...baseAlternatives, ...extendedAlternatives]
        .map(a => normalizeActionHint(a))
        .filter(Boolean)
        .filter((v, i, arr) => arr.indexOf(v) === i)
        .slice(0, 8);

      return res.json({
        protocolVersion: "1.0.0",
        requestId,
        contentType: intentResult.contentType,
        suggestedActions: allOptions,
        primaryAction,
        confidence: intentResult.confidence,
        provider: "Airia",
        timestampUtc: new Date().toISOString()
      });
    } catch (err) {
      const msg = getErrorMessage(err);
      return res.status(500).json({ error: "Suggest actions failed.", details: msg });
    }
  });

  // â”€â”€ /transcribe â€” voice transcription (inline, no router delegation) â”€â”€â”€â”€â”€â”€â”€â”€
  app.post("/transcribe", async (req, res) => {
    const { audioBase64, textCommand } = req.body ?? {};
    if (!audioBase64 && !textCommand) {
      return res.status(400).json({ error: "audioBase64 or textCommand is required." });
    }
    if (!hasConfiguredCredentials()) {
      return res.status(503).json({ error: "Airia credentials not configured." });
    }
    try {
      const { executePipeline } = await import("./services/airiaClient.js");
      let commandText = textCommand || "";
      if (!commandText && audioBase64) {
        try { commandText = Buffer.from(audioBase64, "base64").toString("utf8").trim(); } catch { /* ignore */ }
      }
      const userInput = commandText
        ? `You are a voice command processor for Cursivis Enterprise. Clean and return this command as plain text only:\n\n${commandText}`
        : "Voice command received â€” please type your command.";
      const { result, latencyMs } = await executePipeline({ userInput });
      return res.json({ text: result, latencyMs, timestampUtc: new Date().toISOString() });
    } catch (err) {
      const msg = getErrorMessage(err);
      const status = isQuotaOrRateLimitError(msg) ? 429 : 500;
      return res.status(status).json({ error: "Transcription failed.", details: msg });
    }
  });

  // â”€â”€ /plan-browser-action â€” legacy compat â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  app.post("/plan-browser-action", async (req, res) => {
    const { text, originalText, resultText, action, contentType, browserContext, voiceCommand } = req.body ?? {};
    if (!browserContext) {
      return res.status(400).json({ error: "browserContext is required." });
    }
    try {
      const plan = await planBrowserAction({
        originalText: originalText || text || "",
        resultText: resultText || text || "",
        action: action || "",
        contentType: contentType || "general_text",
        browserContext,
        voiceCommand: voiceCommand || ""
      });
      return res.json({ ...plan, timestampUtc: new Date().toISOString() });
    } catch (err) {
      return res.status(500).json({ error: "Browser action planning failed.", details: getErrorMessage(err) });
    }
  });

  return app;
}
