/**
 * airiaAgent.js
 * Cursivis Enterprise agentic layer.
 *
 * Wraps Airia pipeline execution for:
 *   - Intent inference (content classification + action routing)
 *   - Selection analysis (the actual AI result)
 *   - Browser action planning
 *   - Dynamic option generation
 *
 * All AI calls go through the Airia pipeline via airiaClient.js.
 * The pipeline ID is configured via AIRIA_PIPELINE_ID in .env.
 */

import {
  executePipeline,
  buildAiriaPrompt,
  buildAiriaIntentPrompt,
  hasConfiguredCredentials
} from "./airiaClient.js";
import {
  inferUsefulCodeAction,
  inferFallbackType,
  normalizeActionHint,
  normalizeIntentDecision
} from "../contentClassifier.js";

// ── Cache ─────────────────────────────────────────────────────────────────────
const CACHE_TTL_MS = 10 * 60 * 1000;
const CACHE_LIMIT = 200;

function readCache(cache, key) {
  const entry = cache.get(key);
  if (!entry) return null;
  if (Date.now() - entry.createdAt > CACHE_TTL_MS) { cache.delete(key); return null; }
  return entry.value;
}

function writeCache(cache, key, value) {
  cache.set(key, { createdAt: Date.now(), value });
  if (cache.size > CACHE_LIMIT) {
    const oldest = cache.keys().next().value;
    if (oldest) cache.delete(oldest);
  }
}

// ── JSON parser ───────────────────────────────────────────────────────────────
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

function parseActionListFromJson(raw) {
  const arr = Array.isArray(raw)
    ? raw
    : Array.isArray(raw?.extraActions) ? raw.extraActions
    : Array.isArray(raw?.actions) ? raw.actions
    : Array.isArray(raw?.alternatives) ? raw.alternatives
    : [];
  return arr
    .map(v => normalizeActionHint(String(v)))
    .filter(Boolean)
    .filter((v, i, a) => a.indexOf(v) === i);
}

// ── Fallback intent (no Airia credentials) ────────────────────────────────────
function fallbackIntentDecision({ selectionKind, text }) {
  if (selectionKind === "image") {
    return {
      contentType: "image",
      bestAction: "describe_image",
      confidence: 0.7,
      alternatives: ["describe_image", "extract_key_details", "identify_objects"]
    };
  }
  const contentType = inferFallbackType(text || "");
  const bestAction = contentType === "code" ? inferUsefulCodeAction(text || "") : null;
  return normalizeIntentDecision({ contentType, bestAction, confidence: 0.7, alternatives: [] }, text || "");
}

// ── Intent inference ──────────────────────────────────────────────────────────
const intentCache = new Map();

export async function inferIntent({
  selectionKind = "text",
  text = "",
  imageBase64 = "",
  mode = "smart",
  actionHint = "",
  voiceCommand = ""
}) {
  if (!hasConfiguredCredentials()) {
    return fallbackIntentDecision({ selectionKind, text });
  }

  const startedAt = Date.now();
  const cacheKey = selectionKind === "text" && text.trim()
    ? `intent:${mode}:${actionHint}:${voiceCommand}:${text.trim().slice(0, 9000)}`
    : null;
  const cached = cacheKey ? readCache(intentCache, cacheKey) : null;
  if (cached) return { ...cached, latencyMs: Math.max(1, Date.now() - startedAt), cached: true };

  try {
    const userInput = buildAiriaIntentPrompt({ text, mode, actionHint, voiceCommand });
    const { result, latencyMs } = await executePipeline({ userInput });

    const parsed = parseJsonObject(result);
    const decision = {
      ...normalizeIntentDecision(parsed, text),
      latencyMs,
      executionId: undefined
    };

    if (cacheKey) writeCache(intentCache, cacheKey, decision);
    return decision;
  } catch {
    return { ...fallbackIntentDecision({ selectionKind, text }), latencyMs: Date.now() - startedAt };
  }
}

// ── Content analysis ──────────────────────────────────────────────────────────
export async function analyzeSelection({
  text,
  imageBase64,
  imageMimeType,
  action,
  contentType,
  voiceCommand,
  rolePreset
}) {
  const userInput = buildAiriaPrompt({
    text: text || "",
    action: action || "summarize",
    contentType: contentType || "general_text",
    voiceCommand,
    rolePreset
  });

  const images = imageBase64 ? [imageBase64] : undefined;

  const { result, executionId, latencyMs } = await executePipeline({ userInput, images });

  // Unwrap and normalize the Airia response into { intent, actions[] }
  let structured = unwrapAiriaResult(result);

  // If unwrap produced no usable actions, try a direct JSON.parse as fallback
  if (!structured.actions?.length) {
    console.warn("[analyzeSelection] unwrapAiriaResult returned 0 actions — trying direct parse");
    try {
      const direct = JSON.parse(result.trim());
      if (Array.isArray(direct?.actions) && direct.actions.length > 0) {
        structured = {
          intent: String(direct.intent || "general_text"),
          actions: direct.actions.map(a => ({
            label: String(a.label || "Action"),
            description: String(a.description || ""),
            output: String(a.output ?? ""),
            ...(a.execution ? { execution: a.execution } : {})
          }))
        };
        console.log(`[analyzeSelection] direct parse recovered ${structured.actions.length} actions`);
      }
    } catch { /* not JSON, leave structured as-is */ }
  }

  // Primary text: best action output — never show raw JSON to the user
  const firstOutput = structured.actions?.[0]?.output?.trim() || "";
  const isRawJson = firstOutput.startsWith("{") || firstOutput.startsWith("[");
  let primaryText;
  if (firstOutput && !isRawJson) {
    primaryText = firstOutput;
  console.log(`[analyzeSelection] actions=${structured.actions.length} preview=${JSON.stringify(primaryText.slice(0,80))}`);
    // Actions exist but output is empty/JSON — use a summary placeholder
    primaryText = "Result processed. See action cards below.";
  } else {
    // No structured data at all — show raw result only if it's not JSON
    const rawIsJson = result.trim().startsWith("{") || result.trim().startsWith("[");
    primaryText = rawIsJson ? "Result processed. See action cards below." : (result || "");
  }

  console.log(`[analyzeSelection] primaryText.len=${primaryText.length} structured.actions=${structured.actions?.length ?? 0} preview=${JSON.stringify(primaryText.slice(0, 80))}`);

  return { text: primaryText, structured, executionId, latencyMs };
}


// ── Browser action planning ───────────────────────────────────────────────────
export async function generateActionPlan(task, {
  originalText = "",
  resultText = "",
  action = "",
  voiceCommand = "",
  contentType = "general_text",
  browserContext = {}
}) {
  const userInput = [
    "You are a browser automation planner for Cursivis Enterprise.",
    "Given the AI result and browser context, return a JSON action plan.",
    "Return strict JSON only:",
    JSON.stringify({
      steps: [{ action: "click|type|select|scroll|copy|paste|navigate", target: "CSS selector or description", value: "optional" }],
      summary: "one sentence plan summary",
      confidence: 0.0
    }, null, 2),
    `Task: ${task}`,
    `Action: ${action}`,
    `Content type: ${contentType}`,
    voiceCommand ? `Voice command: ${voiceCommand}` : "",
    `Browser context: ${JSON.stringify(browserContext).slice(0, 2000)}`,
    resultText ? `AI result to apply:\n${resultText.slice(0, 1000)}` : "",
    originalText ? `Original selection:\n${originalText.slice(0, 500)}` : ""
  ].filter(Boolean).join("\n\n");

  const { result } = await executePipeline({ userInput });
  const parsed = parseJsonObject(result);
  return parsed ?? { steps: [], summary: result, confidence: 0.5 };
}

// ── Response builder ──────────────────────────────────────────────────────────
export function generateResponse(resultType, {
  content,
  intent,
  action,
  alternatives = [],
  browserPlan = null,
  mode = "smart",
  executionId
}) {
  return {
    protocolVersion: "1.0.0",
    resultType,
    action,
    intent,
    result: content,
    alternatives,
    browserPlan,
    mode,
    executionId,
    provider: "Airia"
  };
}

// ── Dynamic option generator ──────────────────────────────────────────────────
const optionsCache = new Map();

export async function generateDynamicOptions({
  selectionKind = "text",
  text = "",
  contentType = "general_text",
  currentOptions = []
}) {
  if (!hasConfiguredCredentials()) return [];

  const normalizedCurrent = currentOptions.map(v => normalizeActionHint(String(v))).filter(Boolean);
  const cacheKey = selectionKind === "text" && text.trim()
    ? `options:${contentType}:${normalizedCurrent.join(",")}:${text.trim().slice(0, 6000)}`
    : null;
  const cached = cacheKey ? readCache(optionsCache, cacheKey) : null;
  if (cached) return cached;

  try {
    const userInput = [
      "You generate additional executable action options for a contextual enterprise AI menu.",
      "Return strict JSON only:",
      JSON.stringify({ extraActions: ["3-8 new snake_case action names, different from current options"] }, null, 2),
      `Content type: ${contentType}`,
      `Current options: ${normalizedCurrent.join(", ") || "none"}`,
      "Rules: Do not repeat existing options. Keep actions concise and enterprise-appropriate.",
      `Selection text:\n${text.trim().slice(0, 7000)}`
    ].filter(Boolean).join("\n\n");

    const { result } = await executePipeline({ userInput });
    const parsed = parseJsonObject(result);
    const generated = parseActionListFromJson(parsed)
      .filter(a => !normalizedCurrent.includes(a))
      .slice(0, 10);

    if (cacheKey) writeCache(optionsCache, cacheKey, generated);
    return generated;
  } catch {
    return [];
  }
}
