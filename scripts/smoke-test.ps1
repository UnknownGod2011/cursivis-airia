<#
.SYNOPSIS
    Cursivis Enterprise — Airia backend smoke test.
    Tests /health, /agent (routing metadata), and /analyze against Airia.

.PARAMETER AiriaApiKey
    Airia API key. Falls back to $env:AIRIA_API_KEY if not provided.

.PARAMETER AiriaPipelineId
    Airia Pipeline GUID. Falls back to $env:AIRIA_PIPELINE_ID if not provided.

.PARAMETER BackendUrl
    Backend URL. Defaults to http://127.0.0.1:8080

.PARAMETER Text
    Text to send in the analyze and agent requests.

.EXAMPLE
    powershell -ExecutionPolicy Bypass -File .\scripts\smoke-test.ps1 -AiriaApiKey "..." -AiriaPipelineId "..."
#>
param(
    [string]$AiriaApiKey,
    [string]$AiriaPipelineId,
    [string]$BackendUrl = "http://127.0.0.1:8080",
    [string]$Text = "Please review the attached contract clause regarding liability limitations and provide a plain-English explanation."
)

$ErrorActionPreference = "Stop"

if ($AiriaApiKey)      { $env:AIRIA_API_KEY      = $AiriaApiKey }
if ($AiriaPipelineId)  { $env:AIRIA_PIPELINE_ID  = $AiriaPipelineId }

Write-Host "Cursivis Enterprise — Airia backend smoke test"
Write-Host "Backend URL  : $BackendUrl"
Write-Host "API key      : $(if ($env:AIRIA_API_KEY) { '***' + $env:AIRIA_API_KEY.Substring([Math]::Max(0, $env:AIRIA_API_KEY.Length - 4)) } else { '(not set)' })"
Write-Host "Pipeline ID  : $(if ($env:AIRIA_PIPELINE_ID) { $env:AIRIA_PIPELINE_ID } else { '(not set)' })"
Write-Host ""

$passed = 0
$failed = 0

function Invoke-SmokeRequest {
    param([string]$Label, [scriptblock]$Block)
    try {
        & $Block
        Write-Host "$Label : PASS"
        $script:passed += 1
    } catch {
        Write-Warning "$Label : FAIL — $($_.Exception.Message)"
        $script:failed += 1
    }
}

# ── 1. Health check ───────────────────────────────────────────────────────────
Invoke-SmokeRequest "Health /health" {
    $health = Invoke-RestMethod -Method Get -Uri "$BackendUrl/health" -TimeoutSec 10
    if (-not $health.ok) { throw "ok != true" }
    Write-Host "  service    : $($health.service)"
    Write-Host "  provider   : $($health.provider)"
    Write-Host "  pipelineId : $($health.pipelineId)"
    Write-Host "  creds      : $($health.credentialsConfigured)"
}

# ── 2. /agent — main agentic endpoint with routing metadata ───────────────────
Invoke-SmokeRequest "Agent  /agent" {
    $body = @{ text = $Text; mode = "smart" } | ConvertTo-Json -Depth 4
    $r = Invoke-RestMethod -Method Post -Uri "$BackendUrl/agent" `
        -ContentType "application/json" -Body $body -TimeoutSec 60
    if (-not $r.result) { throw "no result" }
    $sample = [string]$r.result
    if ($sample.Length -gt 200) { $sample = $sample.Substring(0, 200) + "..." }
    Write-Host "  detectedType     : $($r.detectedType)"
    Write-Host "  selectedAction   : $($r.selectedAction)"
    Write-Host "  actionLabel      : $($r.actionLabel)"
    Write-Host "  routingConfidence: $($r.routingConfidence)"
    Write-Host "  routingReasoning : $($r.routingReasoning)"
    Write-Host "  requiresApproval : $($r.requiresApproval)"
    Write-Host "  executionId      : $($r.executionId)"
    Write-Host "  latencyMs        : $($r.latencyMs)"
    Write-Host "  result           : $sample"
}

# ── 3. /analyze — legacy companion route ─────────────────────────────────────
Invoke-SmokeRequest "Analyze /analyze" {
    $body = @{
        protocolVersion = "1.0.0"
        requestId       = [Guid]::NewGuid().ToString()
        mode            = "smart"
        selection       = @{ kind = "text"; text = $Text }
        context         = @{ activeApp = "smoke-test"; cursorX = 100; cursorY = 100 }
        timestampUtc    = (Get-Date).ToUniversalTime().ToString("o")
    } | ConvertTo-Json -Depth 8
    $r = Invoke-RestMethod -Method Post -Uri "$BackendUrl/analyze" `
        -ContentType "application/json" -Body $body -TimeoutSec 60
    if (-not $r.result) { throw "no result" }
    $sample = [string]$r.result
    if ($sample.Length -gt 200) { $sample = $sample.Substring(0, 200) + "..." }
    Write-Host "  action      : $($r.action)"
    Write-Host "  confidence  : $($r.confidence)"
    Write-Host "  executionId : $($r.executionId)"
    Write-Host "  latencyMs   : $($r.latencyMs)"
    Write-Host "  result      : $sample"
}

# ── 4. /suggest-actions — guided mode ────────────────────────────────────────
Invoke-SmokeRequest "Suggest /suggest-actions" {
    $body = @{
        protocolVersion = "1.0.0"
        requestId       = [Guid]::NewGuid().ToString()
        mode            = "guided"
        selection       = @{ kind = "text"; text = $Text }
        context         = @{ activeApp = "smoke-test"; cursorX = 0; cursorY = 0 }
        timestampUtc    = (Get-Date).ToUniversalTime().ToString("o")
    } | ConvertTo-Json -Depth 8
    $r = Invoke-RestMethod -Method Post -Uri "$BackendUrl/suggest-actions" `
        -ContentType "application/json" -Body $body -TimeoutSec 30
    if (-not $r.suggestedActions) { throw "no suggestedActions" }
    Write-Host "  contentType     : $($r.contentType)"
    Write-Host "  primaryAction   : $($r.primaryAction)"
    Write-Host "  suggestedActions: $($r.suggestedActions -join ', ')"
}

# ── Summary ───────────────────────────────────────────────────────────────────
Write-Host ""
Write-Host "Results: $passed passed, $failed failed."
if ($failed -gt 0) {
    Write-Warning "Some tests failed. Check backend logs."
    exit 1
}
Write-Host "Smoke test PASSED."
exit 0
