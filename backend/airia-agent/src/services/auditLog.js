/**
 * auditLog.js
 * Lightweight in-memory + optional file audit trail for enterprise demo credibility.
 *
 * Tracks every agent action: who triggered it, what content type was detected,
 * what action was taken, whether approval was required, and the outcome.
 *
 * In production this would write to a SIEM or audit database.
 * For demo purposes, entries are kept in memory and optionally written to a log file.
 */

import fs from "node:fs";
import path from "node:path";

const MAX_ENTRIES = 500;
const entries = [];

const LOG_FILE = process.env.CURSIVIS_AUDIT_LOG_FILE || null;

/**
 * Record an agent action in the audit trail.
 *
 * @param {object} opts
 * @param {string} opts.action          - The action taken (e.g. "draft_reply")
 * @param {string} opts.contentType     - Detected content type (e.g. "email")
 * @param {string} [opts.rolePreset]    - Enterprise role preset used
 * @param {boolean} [opts.requiresApproval] - Whether the action required approval
 * @param {boolean} [opts.approved]     - Whether the action was approved
 * @param {string} [opts.executionId]   - Airia execution ID
 * @param {number} [opts.latencyMs]     - Pipeline latency
 * @param {string} [opts.outcome]       - "success" | "error" | "approval_required"
 * @param {string} [opts.errorMessage]  - Error message if outcome is "error"
 * @param {string} [opts.requestId]     - Client request ID
 */
export function logAction({
  action,
  contentType,
  rolePreset,
  requiresApproval = false,
  approved,
  executionId,
  latencyMs,
  outcome = "success",
  errorMessage,
  requestId
}) {
  const entry = {
    id: `audit-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    timestampUtc: new Date().toISOString(),
    action,
    contentType,
    rolePreset: rolePreset || process.env.CURSIVIS_ROLE_PRESET || "general",
    requiresApproval,
    approved,
    executionId,
    latencyMs,
    outcome,
    errorMessage,
    requestId
  };

  entries.push(entry);
  if (entries.length > MAX_ENTRIES) entries.shift();

  if (LOG_FILE) {
    try {
      fs.appendFileSync(
        path.resolve(LOG_FILE),
        JSON.stringify(entry) + "\n",
        "utf8"
      );
    } catch { /* non-fatal */ }
  }

  return entry;
}

/**
 * Get recent audit entries, newest first.
 * @param {number} [limit=50]
 */
export function getRecentEntries(limit = 50) {
  return [...entries].reverse().slice(0, limit);
}

/**
 * Get a summary of audit activity for the demo dashboard.
 */
export function getAuditSummary() {
  const total = entries.length;
  const byAction = {};
  const byContentType = {};
  let approvalRequired = 0;
  let errors = 0;
  let totalLatency = 0;
  let latencyCount = 0;

  for (const e of entries) {
    byAction[e.action] = (byAction[e.action] || 0) + 1;
    byContentType[e.contentType] = (byContentType[e.contentType] || 0) + 1;
    if (e.requiresApproval) approvalRequired++;
    if (e.outcome === "error") errors++;
    if (typeof e.latencyMs === "number") { totalLatency += e.latencyMs; latencyCount++; }
  }

  return {
    total,
    approvalRequired,
    errors,
    avgLatencyMs: latencyCount > 0 ? Math.round(totalLatency / latencyCount) : null,
    topActions: Object.entries(byAction).sort((a, b) => b[1] - a[1]).slice(0, 5),
    topContentTypes: Object.entries(byContentType).sort((a, b) => b[1] - a[1]).slice(0, 5)
  };
}
