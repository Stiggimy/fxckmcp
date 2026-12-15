/*
 * FxckMcp — Command Approval Tokens & Persistent JSONL Tool History (lib/safety.js)
 *
 * - Blocks catastrophic shell patterns by default even when Shell is ON,
 *   while allowing the local owner to grant a single-use approval token
 *   bound to the exact command SHA-256 via the loopback dashboard.
 * - Maintains an auto-rotating local JSONL audit log (`history.jsonl`)
 *   for cross-chat context recovery via `get_recent_tool_calls`.
 */
'use strict';

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const DANGEROUS_COMMAND_PATTERNS = [
  { id: 'rm-root', re: /\brm\b[^\n;|&]*(?:-[a-zA-Z]*(?:r[a-zA-Z]*f|f[a-zA-Z]*r)[a-zA-Z]*|(?:-[a-zA-Z]*r|--recursive)\b[^\n;|&]*(?:-[a-zA-Z]*f|--force)\b|(?:-[a-zA-Z]*f|--force)\b[^\n;|&]*(?:-[a-zA-Z]*r|--recursive)\b)[^\n;|&]*\s+(?:\/(?:\s|$|\*)|~(?:\s|$|\/)|\$HOME\b|[a-zA-Z]:\\(?:\s|$|\*))/i, reason: 'Recursive force-delete of root or home directory' },
  { id: 'win-del-root', re: /\b(?:(?:rd|rmdir|del)\s+\/[sqf\s]+|(?:remove-item|ri)\b[^\n;|&]*(?:-recurse|-r)\b[^\n;|&]*)(?:["']?[a-zA-Z]:\\(?:\*|\s|$|["']))/i, reason: 'Recursive delete of drive root' },
  { id: 'disk-format', re: /\b(?:mkfs(?:\.[a-z0-9]+)?|format\s+[a-zA-Z]:|diskpart)\b/i, reason: 'Disk formatting / partitioning command' },
  { id: 'raw-dd', re: /\bdd\s+[^\n]*\bof=\/dev\/(?:sd[a-z]|nvme|hd[a-z]|disk\d)/i, reason: 'Raw block-device overwrite via dd' },
  { id: 'power-control', re: /\b(?:shutdown|reboot|poweroff|halt)\b/i, reason: 'System shutdown or reboot command' },
  { id: 'pipe-to-shell', re: /\b(?:(?:curl|wget)\b[^\n|]*\|\s*(?:sudo\s+)?(?:ba|z|da|k|a)?sh\b|(?:iwr|irm|invoke-webrequest|invoke-restmethod)\b[^\n|]*\|\s*(?:iex|invoke-expression)\b)/i, reason: 'Piping remote download directly into a shell' },
  { id: 'fork-bomb', re: /:\(\)\s*\{\s*:\s*\|\s*:\s*&\s*\}\s*;\s*:/, reason: 'Shell fork bomb pattern' }
];

function checkCommandSafety(command) {
  const cmd = String(command || '');
  for (const rule of DANGEROUS_COMMAND_PATTERNS) {
    if (rule.re.test(cmd)) {
      return { blocked: true, ruleId: rule.id, reason: rule.reason };
    }
  }
  return { blocked: false };
}

function sha256(s) {
  return crypto.createHash('sha256').update(String(s)).digest('hex');
}

function createApprovalManager() {
  const pending = new Map(); // id -> { id, command, hash, reason, createdAt, exp, approvedToken }
  const tokens = new Map();  // tokenHash -> { commandHash, exp, id }
  const TTL_MS = 5 * 60 * 1000;

  function prune() {
    const now = Date.now();
    for (const [k, v] of pending) if (v.exp < now) pending.delete(k);
    for (const [k, v] of tokens) if (v.exp < now) tokens.delete(k);
  }

  function requestApproval(command, reason) {
    prune();
    const id = 'apr_' + crypto.randomBytes(8).toString('hex');
    const rec = {
      id,
      command: String(command),
      hash: sha256(command),
      reason,
      createdAt: new Date().toISOString(),
      exp: Date.now() + TTL_MS,
      approvedToken: null
    };
    pending.set(id, rec);
    if (pending.size > 50) {
      const oldest = pending.keys().next().value;
      if (oldest) pending.delete(oldest);
    }
    return rec;
  }

  function approve(id) {
    prune();
    const rec = pending.get(id);
    if (!rec) return null;
    const token = 'fxapr_' + crypto.randomBytes(18).toString('hex');
    rec.approvedToken = token;
    tokens.set(sha256(token), { commandHash: rec.hash, exp: Date.now() + TTL_MS, id });
    return { id, token, command: rec.command, expiresInSec: Math.round(TTL_MS / 1000) };
  }

  function deny(id) {
    return pending.delete(id);
  }

  function consumeToken(command, approvalToken) {
    prune();
    if (!approvalToken) return false;
    const th = sha256(approvalToken);
    const rec = tokens.get(th);
    if (!rec) return false;
    if (rec.commandHash !== sha256(command)) return false;
    tokens.delete(th);
    pending.delete(rec.id);
    return true;
  }

  function listPending() {
    prune();
    return [...pending.values()].map((r) => ({
      id: r.id,
      command: r.command,
      reason: r.reason,
      createdAt: r.createdAt,
      approved: Boolean(r.approvedToken)
    }));
  }

  return { checkCommandSafety, requestApproval, approve, deny, consumeToken, listPending };
}

function createToolHistory(fxckMcpHome) {
  const historyFile = path.join(fxckMcpHome, 'history.jsonl');
  const MAX_BYTES = 2 * 1024 * 1024;

  function append(entry) {
    try {
      fs.mkdirSync(fxckMcpHome, { recursive: true, mode: 0o700 });
      try {
        if (fs.existsSync(historyFile) && fs.statSync(historyFile).size > MAX_BYTES) {
          const prev = historyFile + '.1';
          try { fs.unlinkSync(prev); } catch {}
          fs.renameSync(historyFile, prev);
        }
      } catch {}
      const cleanArgs = {};
      if (entry.args && typeof entry.args === 'object') {
        for (const [k, v] of Object.entries(entry.args)) {
          if (k === 'approval_token' || k === 'token') continue;
          const s = typeof v === 'string' ? v : JSON.stringify(v);
          cleanArgs[k] = s && s.length > 160 ? s.slice(0, 160) + '…' : v;
        }
      }
      const line = JSON.stringify({
        ts: new Date().toISOString(),
        tool: entry.tool,
        ok: Boolean(entry.ok),
        ms: entry.ms,
        project: entry.project,
        args: cleanArgs,
        error: entry.error ? String(entry.error).slice(0, 200) : undefined
      });
      fs.appendFileSync(historyFile, line + '\n', { mode: 0o600 });
    } catch {}
  }

  function query({ limit = 25, tool, only_errors = false } = {}) {
    const cap = Math.max(1, Math.min(Number(limit) || 25, 200));
    let raw = '';
    try { raw = fs.readFileSync(historyFile, 'utf8'); } catch { return []; }
    const lines = raw.trim().split('\n').filter(Boolean);
    const out = [];
    for (let i = lines.length - 1; i >= 0 && out.length < cap; i--) {
      let rec;
      try { rec = JSON.parse(lines[i]); } catch { continue; }
      if (tool && rec.tool !== tool) continue;
      if (only_errors && rec.ok) continue;
      out.push(rec);
    }
    return out;
  }

  return { append, query, historyFile };
}

module.exports = { checkCommandSafety, createApprovalManager, createToolHistory };
