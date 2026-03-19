/**
 * routes/voice.js
 * POST /voice — process a voice command via Airia
 */

import { Router } from "express";
import { executePipeline, hasConfiguredCredentials } from "../services/airiaClient.js";

const router = Router();

const TRANSCRIPTION_PROMPT_PREFIX =
  "You are a voice command processor for Cursivis Enterprise. " +
  "The user has spoken a command about their current screen selection. " +
  "Clean and return the command as plain text only — no commentary.\n\nCommand:";

router.post("/", async (req, res) => {
  const { audioBase64, mimeType, textCommand } = req.body ?? {};

  if (!audioBase64 && !textCommand) {
    return res.status(400).json({ error: "audioBase64 or textCommand is required." });
  }

  if (!hasConfiguredCredentials()) {
    return res.status(503).json({ error: "Airia credentials not configured." });
  }

  try {
    // Airia pipeline receives text — decode base64 audio as text command
    // or use textCommand directly
    let commandText = textCommand || "";
    if (!commandText && audioBase64) {
      try {
        commandText = Buffer.from(audioBase64, "base64").toString("utf8").trim();
      } catch {
        commandText = "";
      }
    }

    const userInput = commandText
      ? `${TRANSCRIPTION_PROMPT_PREFIX} ${commandText}`
      : "The user sent an audio command. Return: 'Voice command received — please type your command.'";

    const { result, latencyMs } = await executePipeline({ userInput });

    return res.json({
      text: result,
      latencyMs,
      timestampUtc: new Date().toISOString()
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    const status = /429|rate limit|quota/i.test(msg) ? 429 : 500;
    return res.status(status).json({ error: "Voice processing failed.", details: msg });
  }
});

export default router;
