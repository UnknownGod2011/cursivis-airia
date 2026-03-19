# Cursivis Companion App

Windows desktop companion for Cursivis Enterprise, powered by the Airia Agent Backend.

## Features

- Smart + Guided interaction modes with first-run onboarding
- Guided action menu with Airia suggestion and custom voice-command option
- Lasso screenshot mode and pixel HEX fallback on cancel
- Long-press hold-to-talk voice capture with Airia transcription
- Text selection flow can attach a nearby screenshot context (text + image sent together)
- Intent memory persistence for action ranking
- Hybrid output mode (always copy, optional Smart auto-replace for safe high-confidence actions)
- Post-result `Take Action` — turns the last Airia output into a real browser action plan and executes it
- Chromium extension + native messaging host so `Take Action` operates inside the user's real logged-in browser tab
- Take Action preview window + Undo support for browser/app actions

## Prerequisites

- .NET 8 SDK
- Airia Agent Backend running at `http://127.0.0.1:8080`

## Run

1. Start the Airia Agent Backend first:

```powershell
cd backend/airia-agent
npm install
npm start
```

2. (Optional) For `Take Action` in your real logged-in browser, load the unpacked extension from `desktop/browser-extension-chromium/` and register the native host:

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\install-browser-bridge.ps1 -ExtensionId "<EXTENSION_ID>"
```

3. Start the companion:

```powershell
cd desktop/cursivis-companion/src/Cursivis.Companion
dotnet run
```

## Demo Flow

- Select text in any app, press Trigger on the MX Creative Console (or keyboard shortcut)
- Orb overlay (top-right, draggable) shows processing state
- Result is copied to clipboard and shown in the result panel
- Hold `Hold to Talk`, speak, and release to send a voice command
- Switch Smart/Guided mode from the panel dropdown
- Use `More Options` to re-run with a different action
- Use `Take Action` to let Airia plan live browser steps and execute them in your current browser tab
- Use `Undo` to roll back the last app/browser action

## Environment Variables

| Variable | Default | Description |
|---|---|---|
| `CURSIVIS_BACKEND_URL` | `http://127.0.0.1:8080` | Airia Agent Backend URL |
| `CURSIVIS_DEBUG` | `false` | Enable debug logging |
| `CURSIVIS_ENABLE_AUTO_REPLACE` | `true` | Auto-replace selected text in Smart mode |
| `CURSIVIS_AUTO_REPLACE_CONFIDENCE` | `0.9` | Confidence threshold for auto-replace |
