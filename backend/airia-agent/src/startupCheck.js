/**
 * startupCheck.js
 * Validates Airia API connectivity at startup.
 * Sends a minimal test pipeline execution and logs the result.
 */

import { executePipeline, hasConfiguredCredentials, getPipelineId } from "./services/airiaClient.js";

export async function validateAiriaConnection() {
  console.log("[startup] Validating Airia API connection...");

  const apiKey = process.env.AIRIA_API_KEY;
  const pipelineId = process.env.AIRIA_PIPELINE_ID;
  const baseUrl = process.env.AIRIA_BASE_URL || "https://api.airia.ai";

  if (!apiKey?.trim()) {
    console.error("[startup] ✗ AIRIA_API_KEY is not set.");
    console.error("[startup]   Copy .env.example to .env and set AIRIA_API_KEY.");
    console.error("[startup]   Get your key at: https://app.airia.ai → Settings → API Keys");
    console.error("[startup]   Server will start but all Airia calls will fail.");
    return;
  }

  if (!pipelineId?.trim()) {
    console.error("[startup] ✗ AIRIA_PIPELINE_ID is not set.");
    console.error("[startup]   Set the Pipeline GUID from your Airia agent's API Interface panel.");
    console.error("[startup]   Airia Studio → Agent → Interfaces → API Interface → View API Info");
    console.error("[startup]   Server will start but all Airia calls will fail.");
    return;
  }

  console.log(`[startup] Endpoint  : ${baseUrl}/v2/PipelineExecution/{pipelineId}`);
  console.log(`[startup] Pipeline  : ${pipelineId}`);
  console.log(`[startup] Key       : ***${apiKey.slice(-4)}`);

  try {
    const { result, latencyMs } = await executePipeline({
      userInput: "Reply with the single word: ready"
    });
    const preview = result.trim().slice(0, 80);
    console.log(`[startup] ✓ Airia connection OK — pipeline responded in ${latencyMs}ms: "${preview}"`);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error(`[startup] ✗ Airia connection FAILED: ${msg}`);

    if (/401|unauthorized|api.?key/i.test(msg)) {
      console.error("[startup]   → Invalid AIRIA_API_KEY. Verify your key at https://app.airia.ai → Settings → API Keys");
    } else if (/404|not found/i.test(msg)) {
      console.error(`[startup]   → Pipeline "${pipelineId}" not found.`);
      console.error("[startup]   → Check AIRIA_PIPELINE_ID in your .env file.");
      console.error("[startup]   → Airia Studio → Agent → Interfaces → API Interface → View API Info");
    } else if (/402|payment|quota|limit/i.test(msg)) {
      console.error("[startup]   → Account quota or billing issue. Check your Airia account.");
    } else if (/ENOTFOUND|ECONNREFUSED|network/i.test(msg)) {
      console.error("[startup]   → Network error. Check your internet connection.");
    } else {
      console.error("[startup]   → Check AIRIA_API_KEY, AIRIA_PIPELINE_ID, and network connectivity.");
    }
    console.error("[startup]   Server will start but Airia calls may fail.");
  }
}
