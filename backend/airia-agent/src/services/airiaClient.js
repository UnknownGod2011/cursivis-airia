/**
 * airiaClient.js
 * Airia API client â€” adapter layer for pipeline execution.
 *
 * All AI calls go through POST /v2/PipelineExecution/{pipelineId}
 * on https://api.airia.ai using the X-API-Key header.
 *
 * Airia response envelope: { "$type": "string", "result": "<content>", "executionId": "..." }
 * The actual AI content is always in .result (string or JSON string).
 *
 * Docs: https://explore.airia.com/building-and-deploying-agents/interface-options/api-deployment
 */

const DEBUG = process.env.CURSIVIS_DEBUG === "true";

// Lazy reads â€” evaluated at call time so dotenv has already loaded
function getBaseUrl() { return process.env.AIRIA_BASE_URL || "https://api.airia.ai"; }
function getPipelineIdEnv() { return process.env.AIRIA_PIPELINE_ID || ""; }
function getApiKey() { return process.env.AIRIA_API_KEY || ""; }

function dbg(tag, ...args) {
  if (!DEBUG) return;
  const ts = new Date().toISOString().slice(11, 23);
  console.log(`[${ts}] [airia:${tag}]`, ...args);
}

export function hasConfiguredCredentials() {
  return Boolean(getApiKey().trim() && getPipelineIdEnv().trim());
}

export function getPipelineId() {
  return getPipelineIdEnv();
}

/**
 * Execute an Airia pipeline (agent) with a user message.
 *
 * Maps to: POST /v2/PipelineExecution/{pipelineId}
 *
 * @param {object} opts
 * @param {string}  opts.userInput        - The user message / prompt to send
 * @param {string}  [opts.conversationId] - Optional conversation GUID for multi-turn context
 * @param {string[]} [opts.images]        - Optional base64 image strings
 * @param {boolean} [opts.asyncOutput]    - Stream via SSE (default: false)
 * @param {string}  [opts.pipelineId]     - Override pipeline ID (default: AIRIA_PIPELINE_ID)
 * @returns {{ result: string, executionId: string, latencyMs: number }}
 */
export async function executePipeline({
  userInput,
  conversationId,
  images,
  asyncOutput = false,
  pipelineId
}) {
  const apiKey = getApiKey();
  const resolvedPipelineId = pipelineId || getPipelineIdEnv();

  if (!apiKey.trim()) {
    throw new Error("AIRIA_API_KEY is not set. Copy .env.example to .env and set your key.");
  }
  if (!resolvedPipelineId.trim()) {
    throw new Error("AIRIA_PIPELINE_ID is not set. Set the Pipeline GUID from your Airia agent's API Interface panel.");
  }

  const url = `${getBaseUrl()}/v2/PipelineExecution/${resolvedPipelineId}`;
  const startedAt = Date.now();

  const body = {
    userInput,
    asyncOutput,
    ...(conversationId ? { conversationId } : {}),
    ...(images?.length ? { images } : {})
  };

  dbg("request", `â†’ ${url}`);
  dbg("input", userInput.slice(0, 200).replace(/\n/g, " "));

  let response;
  try {
    response = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-API-Key": apiKey
      },
      body: JSON.stringify(body)
    });
  } catch (err) {
    throw new Error(`Airia API network error: ${err.message}`);
  }

  const rawText = await response.text().catch(() => "");
  dbg("raw_response", `status=${response.status}`, rawText.slice(0, 300));

  if (!response.ok) {
    const msg = `Airia API error ${response.status}: ${rawText.slice(0, 300)}`;
    throw Object.assign(new Error(msg), { status: response.status });
  }

  // Parse the Airia envelope: { "$type": "string", "result": "...", "executionId": "..." }
  let envelope;
  try {
    envelope = JSON.parse(rawText);
  } catch (err) {
    throw new Error(`Airia API returned non-JSON response: ${err.message}`);
  }

  // Extract result â€” may be a plain string or a JSON string containing the actual content
  const rawResult = envelope.result;
  const resultText = Array.isArray(rawResult)
    ? rawResult.join("\n")
    : (typeof rawResult === "string" ? rawResult : JSON.stringify(rawResult));

  if (!resultText?.trim()) {
    throw new Error("Airia pipeline returned an empty result.");
  }

  dbg("result", resultText.slice(0, 200));

  return {
    result: resultText,
    executionId: envelope.executionId || "",
    latencyMs: Date.now() - startedAt
  };
}

/**
 * Safe JSON parser â€” handles fenced code blocks, Airia envelopes, and partial JSON.
 * Returns null on failure (never throws).
 *
 * @param {string} raw
 * @returns {object|null}
 */
export function safeParseJson(raw) {
  if (!raw?.trim()) return null;
  const trimmed = raw.trim();

  // Direct parse
  try { return JSON.parse(trimmed); } catch { /* fall through */ }

  // Strip markdown fences
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
  if (fenced?.[1]) {
    try { return JSON.parse(fenced[1].trim()); } catch { /* fall through */ }
  }

  // Extract first {...} block
  const s = trimmed.indexOf("{");
  const e = trimmed.lastIndexOf("}");
  if (s >= 0 && e > s) {
    try { return JSON.parse(trimmed.slice(s, e + 1)); } catch { /* fall through */ }
  }

  return null;
}

/**
 * Unwrap the Airia response envelope and normalize to { intent, actions[] }.
 *
 * Airia always returns: { "$type": "string", "result": "<JSON string>" }
 * The inner .result is a JSON string with { intent, actions[] } from our agent.
 *
 * @param {string} resultText  - The .result string from executePipeline
 * @returns {{ intent: string, actions: Array<{label,description,output}> }}
 */
export function unwrapAiriaResult(resultText) {
  const FALLBACK = {
    intent: "unknown",
    actions: [{ label: "Try Again", description: "Retry processing", output: "Something went wrong. Please try again." }]
  };

  if (!resultText?.trim()) {
    dbg("unwrap", "empty result â†’ fallback");
    return FALLBACK;
  }

  // The result is a JSON string â€” parse it
  const parsed = safeParseJson(resultText);
  dbg("unwrap", `parsed=${parsed ? "ok" : "null"} actions=${Array.isArray(parsed?.actions) ? parsed.actions.length : "n/a"} resultText.slice=${resultText.trim().slice(0, 60)}`);

  if (!parsed) {
    // Plain text response â€” wrap it
    dbg("unwrap", "plain text response â€” wrapping as output");
    return {
      intent: "general_text",
      actions: [{ label: "Result", description: "AI response", output: resultText.trim() }]
    };
  }

  // Normalize intent
  const intent = typeof parsed.intent === "string" && parsed.intent
    ? parsed.intent
    : typeof parsed.contentType === "string" ? parsed.contentType
    : typeof parsed.bestAction === "string" ? parsed.bestAction
    : "general_text";

  // Normalize actions array
  let actions = [];

  if (Array.isArray(parsed.actions) && parsed.actions.length > 0) {
    actions = parsed.actions;
  } else if (typeof parsed.bestAction === "string") {
    // Intent routing response â€” convert to action objects
    const all = [parsed.bestAction, ...(Array.isArray(parsed.alternatives) ? parsed.alternatives : [])];
    actions = all.filter(Boolean).map(a => ({
      label: String(a).replaceAll("_", " "),
      description: `Run: ${a}`,
      output: ""
    }));
  } else if (typeof parsed.output === "string") {
    actions = [{ label: "Result", description: "AI response", output: parsed.output }];
  } else if (typeof parsed.result === "string") {
    actions = [{ label: "Result", description: "AI response", output: parsed.result }];
  }

  // Validate and sanitize each action â€” be maximally permissive
  actions = actions
    .filter(a => a && typeof a === "object")
    .map(a => {
      // Coerce output to string from any type
      let output = "";
      if (typeof a.output === "string") output = a.output;
      else if (a.output != null) output = String(a.output);

      const sanitized = {
        label: typeof a.label === "string" && a.label.trim() ? a.label.trim() : "Action",
        description: typeof a.description === "string" ? a.description.trim() : "",
        output
      };
      // Preserve execution metadata if present
      if (a.execution && typeof a.execution === "object") {
        sanitized.execution = {
          type: typeof a.execution.type === "string" ? a.execution.type : "clipboard",
          requiresApproval: a.execution.requiresApproval !== false,
          confidence: typeof a.execution.confidence === "number" ? a.execution.confidence : 0.8,
          targetHints: a.execution.targetHints && typeof a.execution.targetHints === "object"
            ? a.execution.targetHints : {},
          payload: a.execution.payload && typeof a.execution.payload === "object"
            ? a.execution.payload : {}
        };
      }
      dbg("unwrap:action", `label="${sanitized.label}" output.len=${sanitized.output.length}`);
      return sanitized;
    });

  if (!actions.length) {
    dbg("unwrap", "no actions found â†’ fallback actions");
    return { intent, actions: FALLBACK.actions };
  }

  const result = { intent, actions };
  dbg("unwrap", `intent="${intent}" actions=${actions.length}`);
  return result;
}

/**
 * Build a structured prompt for Airia that packages selection context,
 * detected content type, chosen action, and role preset into a single
 * userInput string.
 *
 * For email, MCQ, and rewrite content types, execution hints are added
 * so the agent can return execution-oriented action outputs.
 */
export function buildAiriaPrompt({ text, action, contentType, voiceCommand, rolePreset }) {
  const role = rolePreset || process.env.CURSIVIS_ROLE_PRESET || "general";
  const actionLabel = action.replaceAll("_", " ");
  const isMcq = contentType === "mcq" || contentType === "question" ||
    /answer_question|mcq/i.test(action);
  const isEmail = contentType === "email" || /draft_reply|polish_email|draft_response/i.test(action);

  // Build content-type-specific action schema and instructions
  let actionSchema, systemInstructions;

  if (isMcq) {
    // Count actual numbered questions â€” lines starting with a digit followed by . or )
    const questionMatches = text.match(/^\s*(\d+)[\.\)]\s+\S/gm) || [];
    const questionCount = questionMatches.length;
    const multiQuestion = questionCount > 1;
    console.log(`[buildAiriaPrompt] isMcq=true questionCount=${questionCount} multiQuestion=${multiQuestion} contentType=${contentType}`);

    if (multiQuestion) {
      const questionNumbers = questionMatches.map(m => m.trim().match(/^(\d+)/)?.[1]).filter(Boolean);

      systemInstructions = [
        `CRITICAL: There are exactly ${questionCount} questions (numbered: ${questionNumbers.join(", ")}).`,
        `You MUST return exactly ${questionCount} actions in the actions array â€” one per question, in order.`,
        `Do NOT skip any question. Do NOT merge questions. Answer ALL ${questionCount} questions.`
      ].join(" ");

      // Schema: one entry per question â€” only label/output/description (matches Airia output schema)
      const exampleActions = questionNumbers.map(n => ({
        label: `Q${n}`,
        description: `Correct answer for question ${n}`,
        output: `<answer key + text for Q${n}, e.g. "b. Minerals">`
      }));

      actionSchema = exampleActions;
    } else {
      systemInstructions = "Identify the single correct answer for the visible question. Return exactly one action.";
      actionSchema = {
        label: "Q1",
        description: "Correct answer for the question",
        output: `<answer key + text, e.g. "b. Minerals">`
      };
    }
  } else if (isEmail) {
    systemInstructions = "Produce a complete, ready-to-send email reply. The output must be directly insertable into a reply field.";
    actionSchema = {
      label: "Draft Reply",
      description: "Insert this reply into the email reply compose field",
      output: "<complete email reply body â€” ready to insert, no meta-commentary>"
    };
  } else {
    systemInstructions = "Produce clear, actionable output. Each action's output must be directly usable â€” no meta-commentary.";
    actionSchema = {
      label: "<action label>",
      description: "<one sentence describing what this does>",
      output: "<the actual content â€” text, rewrite, summary, etc.>"
    };
  }

  const isMultiMcq = isMcq && Array.isArray(actionSchema);
  const responseSchema = {
    intent: "<one-word intent: summarize|rewrite|answer|draft|explain|etc>",
    actions: isMultiMcq
      ? actionSchema
      : [actionSchema, "...up to 3 total actions, most useful first"]
  };

  const parts = [
    `[Cursivis Enterprise â€” ${role} role]`,
    `Action: ${actionLabel}`,
    `Content type: ${contentType}`,
    systemInstructions,
    voiceCommand ? `Voice command: ${voiceCommand}` : null,
    "",
    "Return STRICT JSON only â€” no markdown, no explanation, no extra text:",
    JSON.stringify(responseSchema, null, 2),
    "",
    "RULES:",
    "- output field must contain the actual usable content, never meta-commentary",
    "- never put raw JSON in the output field",
    isMultiMcq ? `- actions array MUST have exactly ${actionSchema.length} entries â€” one per question, in order` : null,
    isMcq ? "- ANSWER EVERY QUESTION â€” do not skip any" : null,
    isMcq ? `- label must be Q<number> (e.g. Q1, Q2, Q3...)` : null,
    isMcq ? `- output must be the exact answer key and text e.g. "b. Minerals"` : null,
    isEmail ? "- output must be the complete reply body, ready to insert â€” no subject line prefix" : null,
    "",
    "Selected content:",
    text.slice(0, 8000)
  ].filter(v => v !== null);

  return parts.join("\n");
}

/**
 * Build a structured prompt for intent routing via Airia.
 * Asks the agent to classify content and suggest actions.
 */
export function buildAiriaIntentPrompt({ text, mode = "smart", actionHint, voiceCommand }) {
  return [
    "You are the Cursivis intent router for enterprise workflows.",
    "Analyze the selected content and return strict JSON only:",
    JSON.stringify({
      contentType: "email|code|contract|ticket|report|general_text",
      bestAction: "snake_case_action",
      confidence: 0.0,
      alternatives: ["3-5 alternative actions"]
    }, null, 2),
    "",
    `Mode: ${mode}`,
    actionHint ? `Action hint: ${actionHint}` : null,
    voiceCommand ? `Voice command: ${voiceCommand}` : null,
    "",
    "Selected content:",
    text.slice(0, 8000)
  ].filter(v => v !== null).join("\n");
}
