<#
.SYNOPSIS
    Launch the full Cursivis Enterprise demo stack.
    Starts: Airia backend, browser action agent, extension bridge, companion app.

.PARAMETER AiriaApiKey
    Airia API key. Falls back to $env:AIRIA_API_KEY if not provided.

.PARAMETER AiriaPipelineId
    Airia Pipeline GUID. Falls back to $env:AIRIA_PIPELINE_ID if not provided.

.PARAMETER BackendUrl
    Backend URL for the companion app. Defaults to http://127.0.0.1:8080

.PARAMETER WithBridge
    Also launch the Logitech bridge plugin.

.PARAMETER SkipNpmInstall
    Skip npm install (use if already installed).

.PARAMETER SkipCleanup
    Skip pre-launch cleanup of existing processes.

.PARAMETER NoHealthCheck
    Skip health check polling after launch.

.EXAMPLE
    powershell -ExecutionPolicy Bypass -File .\scripts\run-demo.ps1 -AiriaApiKey "..." -AiriaPipelineId "..."
#>
param(
    [string]$AiriaApiKey,
    [string]$AiriaPipelineId,
    [string]$BackendUrl = "http://127.0.0.1:8080",
    [switch]$WithBridge,
    [switch]$SkipNpmInstall,
    [switch]$SkipCleanup,
    [switch]$NoHealthCheck
)

$ErrorActionPreference = "Stop"

$root               = Split-Path -Parent $PSScriptRoot
$backendDir         = Join-Path $root "backend\airia-agent"
$browserAgentDir    = Join-Path $root "desktop\browser-action-agent"
$extensionBridgeDir = Join-Path $root "desktop\browser-native-host"
$companionProject   = Join-Path $root "desktop\cursivis-companion\src\Cursivis.Companion\Cursivis.Companion.csproj"
$bridgeProject      = Join-Path $root "plugin\logitech-plugin\src\Cursivis.Logitech.Bridge\Cursivis.Logitech.Bridge.csproj"

Write-Host "Starting Cursivis Enterprise (Airia) demo stack..."
Write-Host "Backend dir  : $backendDir"
Write-Host ""

if (-not $SkipCleanup) {
    try {
        Write-Host "Running pre-launch cleanup..."
        Get-Process -Name "node" -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
    } catch { Write-Warning "Cleanup step failed: $($_.Exception.Message)" }
}

# Resolve credentials
if ($AiriaApiKey)     { $resolvedKey        = $AiriaApiKey }
else                  { $resolvedKey        = $env:AIRIA_API_KEY }
if ($AiriaPipelineId) { $resolvedPipelineId = $AiriaPipelineId }
else                  { $resolvedPipelineId = $env:AIRIA_PIPELINE_ID }

if (-not $resolvedKey) {
    Write-Warning "AIRIA_API_KEY not set. Airia calls will fail."
    Write-Warning "Get your key at: https://app.airia.ai → Settings → API Keys"
}
if (-not $resolvedPipelineId) {
    Write-Warning "AIRIA_PIPELINE_ID not set. Airia calls will fail."
    Write-Warning "Get your Pipeline ID from: Airia Studio → Agent → Interfaces → API Interface → View API Info"
}

$keyEscaped        = if ($resolvedKey)        { $resolvedKey.Replace("'", "''") }        else { "" }
$pipelineIdEscaped = if ($resolvedPipelineId) { $resolvedPipelineId.Replace("'", "''") } else { "" }

# ── Launch backend ────────────────────────────────────────────────────────────
$backendCmdParts = @(
    "`$env:AIRIA_API_KEY='$keyEscaped'",
    "`$env:AIRIA_PIPELINE_ID='$pipelineIdEscaped'",
    "Set-Location -LiteralPath '$backendDir'"
)
if (-not $SkipNpmInstall) { $backendCmdParts += "npm install" }
$backendCmdParts += "npm start"
$backendCmd = $backendCmdParts -join "; "
$backendProcess = Start-Process powershell -ArgumentList "-NoExit", "-Command", $backendCmd -PassThru

# ── Launch browser action agent ───────────────────────────────────────────────
$browserAgentCmdParts = @(
    "`$env:CURSIVIS_BROWSER_CHANNEL='chrome'",
    "Set-Location -LiteralPath '$browserAgentDir'"
)
if (-not $SkipNpmInstall) { $browserAgentCmdParts += "npm install" }
$browserAgentCmdParts += "npm start"
$browserAgentCmd = $browserAgentCmdParts -join "; "
$browserAgentProcess = Start-Process powershell -ArgumentList "-NoExit", "-Command", $browserAgentCmd -PassThru

# ── Launch extension bridge ───────────────────────────────────────────────────
$extensionBridgeCmd = "Set-Location -LiteralPath '$extensionBridgeDir'; .\launch.cmd"
$extensionBridgeProcess = Start-Process powershell -ArgumentList "-NoExit", "-Command", $extensionBridgeCmd -PassThru

Start-Sleep -Seconds 2

# ── Launch companion app ──────────────────────────────────────────────────────
$escapedBackendUrl = $BackendUrl.Replace("'", "''")
$companionCmdParts = @(
    "`$env:CURSIVIS_BACKEND_URL='$escapedBackendUrl'",
    "dotnet run --project '$companionProject'"
)
$companionCmd = $companionCmdParts -join "; "
$companionProcess = Start-Process powershell -ArgumentList "-NoExit", "-Command", $companionCmd -PassThru

# ── Optionally launch Logitech bridge ─────────────────────────────────────────
if ($WithBridge) {
    Start-Sleep -Seconds 1
    $bridgeProcess = Start-Process powershell -ArgumentList "-NoExit", "-Command", "dotnet run --project '$bridgeProject'" -PassThru
    Write-Host "Bridge PID   : $($bridgeProcess.Id)"
}

# ── Health check polling ──────────────────────────────────────────────────────
if (-not $NoHealthCheck) {
    $healthOk = $false
    $deadline = (Get-Date).AddSeconds(45)
    while ((Get-Date) -lt $deadline) {
        try {
            $health = Invoke-WebRequest -UseBasicParsing "http://127.0.0.1:8080/health" -TimeoutSec 4
            if ($health.StatusCode -eq 200) { $healthOk = $true; Write-Host "Backend health: OK"; break }
        } catch { Start-Sleep -Milliseconds 700 }
    }
    if (-not $healthOk) { Write-Warning "Backend health check did not return 200 yet. Check backend terminal output." }
}

Write-Host ""
Write-Host "Backend PID      : $($backendProcess.Id)"
Write-Host "Browser agent PID: $($browserAgentProcess.Id)"
Write-Host "Extension PID    : $($extensionBridgeProcess.Id)"
Write-Host "Companion PID    : $($companionProcess.Id)"
Write-Host ""
Write-Host "Tip: run scripts\smoke-test.ps1 to verify the backend is working."
Write-Host "Tip: close the spawned PowerShell windows to stop each component."
