/**
 * server.js
 * Cursivis Enterprise — HTTP + WebSocket server entry point.
 * Powered by Airia.
 */

// Load .env before anything else
import "dotenv/config";

import http from "node:http";
import { WebSocketServer } from "ws";
import { createApp } from "./app.js";
import { validateAiriaConnection } from "./startupCheck.js";
import { executePipeline, hasConfiguredCredentials } from "./services/airiaClient.js";

const port = Number(process.env.PORT || 8080);
const LIVE_PATH = process.env.CURSIVIS_LIVE_VOICE_PATH || "/live";

// ── Startup validation ────────────────────────────────────────────────────────
await validateAiriaConnection();

// ── Server ────────────────────────────────────────────────────────────────────
const app = createApp();
const server = http.createServer(app);

// ── WebSocket live voice gateway ──────────────────────────────────────────────
const wss = new WebSocketServer({ server, path: LIVE_PATH });

wss.on("connection", (socket) => {
  if (!hasConfiguredCredentials()) {
    safeSend(socket, { type: "error", error: "Airia credentials not configured." });
    socket.close();
    return;
  }

  safeSend(socket, { type: "live_open" });
  const chunks = [];

  socket.on("message", async (raw) => {
    try {
      const msg = JSON.parse(String(raw));

      switch (msg.type) {
        case "audio_chunk":
          if (msg.dataBase64) chunks.push(msg.dataBase64);
          break;

        case "audio_end": {
          const combined = chunks.join("");
          chunks.length = 0;
          try {
            let commandText = "";
            try { commandText = Buffer.from(combined, "base64").toString("utf8").trim(); } catch { /* ignore */ }
            const userInput = commandText
              ? `Clean and return this voice command as plain text:\n\n${commandText}`
              : "Voice command received — please type your command.";
            const { result } = await executePipeline({ userInput });
            safeSend(socket, { type: "model_text", text: result });
            safeSend(socket, { type: "turn_complete" });
          } catch (err) {
            safeSend(socket, { type: "error", error: err.message });
          }
          break;
        }

        case "text_command": {
          if (msg.text) {
            try {
              const { result } = await executePipeline({
                userInput: `Process this voice command: ${msg.text}`
              });
              safeSend(socket, { type: "model_text", text: result });
              safeSend(socket, { type: "turn_complete" });
            } catch (err) {
              safeSend(socket, { type: "error", error: err.message });
            }
          }
          break;
        }

        case "close":
          socket.close();
          break;
      }
    } catch (err) {
      safeSend(socket, { type: "error", error: err.message });
    }
  });

  socket.on("close", () => { chunks.length = 0; });
});

function safeSend(socket, payload) {
  if (socket.readyState !== 1) return;
  socket.send(JSON.stringify(payload));
}

server.listen(port, () => {
  console.log(`[airia-agent] Listening on http://127.0.0.1:${port}`);
  console.log(`[airia-agent] Health: http://127.0.0.1:${port}/health`);
});
