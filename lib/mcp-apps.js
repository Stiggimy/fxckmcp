/*
 * FxckMcp — MCP Apps Inline UI Widgets (lib/mcp-apps.js)
 *
 * Implements MCP Apps (`text/html;profile=mcp-app`) resources so compatible
 * AI clients (Claude, ChatGPT, MCP Apps hosts) can render interactive inline
 * cards directly inside the chat stream.
 */
'use strict';

const MCP_APP_MIME = 'text/html;profile=mcp-app';

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function fmtLocalTimestamp(iso) {
  if (!iso) return '';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return String(iso);
  const pad = (n) => String(n).padStart(2, '0');
  return `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())} ${pad(dt.getHours())}:${pad(dt.getMinutes())}:${pad(dt.getSeconds())}`;
}

const APP_RESOURCES = [
  {
    uri: 'ui://fxckmcp/status-card',
    name: 'FxckMcp Status & Security Card',
    description: 'Interactive inline status, Rust engine telemetry, and security posture card.',
    mimeType: MCP_APP_MIME
  },
  {
    uri: 'ui://fxckmcp/process-monitor',
    name: 'FxckMcp Process & Job Monitor',
    description: 'Compact inline view of active background jobs and OS processes.',
    mimeType: MCP_APP_MIME
  },
  {
    uri: 'ui://fxckmcp/tool-history',
    name: 'FxckMcp Recent Tool Calls',
    description: 'Timeline of recent MCP tool calls for cross-chat context recovery.',
    mimeType: MCP_APP_MIME
  }
];

function renderAppHtml(uri, ctx) {
  const baseStyle = `
    body{margin:0;padding:14px;background:#0d111a;color:#eef2ff;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;font-size:13px}
    .card{background:#141926;border:1px solid #263047;border-radius:12px;padding:14px}
    h2{margin:0 0 10px;font-size:15px;display:flex;align-items:center;justify-content:space-between}
    .badge{font-size:11px;padding:2px 8px;border-radius:999px;background:#1e293b;color:#38bdf8;font-weight:600}
    .badge.ok{background:#052e16;color:#4ade80}.badge.warn{background:#451a03;color:#fbbf24}
    .grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:8px;margin-top:8px}
    .kv{background:#0b0f18;border:1px solid #1f2937;border-radius:8px;padding:8px}
    .k{font-size:11px;color:#94a3b8;text-transform:uppercase}.v{font-size:13px;font-weight:600;margin-top:2px;word-break:break-all}
    table{width:100%;border-collapse:collapse;font-size:12px;margin-top:8px}
    th,td{text-align:left;padding:6px 8px;border-bottom:1px solid #1f2937}
    th{color:#94a3b8;font-size:11px;text-transform:uppercase}
    code{font-family:ui-monospace,monospace;color:#7dd3fc}
  `;

  if (uri === 'ui://fxckmcp/status-card') {
    const rust = ctx.rust || {};
    return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><style>${baseStyle}</style></head><body>
      <div class="card">
        <h2>FxckMcp v${esc(ctx.version)} <span class="badge ok">${rust.available ? 'Rust Core Active' : 'Pure Node Mode'}</span></h2>
        <div class="grid">
          <div class="kv"><div class="k">Project</div><div class="v"><code>${esc(ctx.project)}</code></div></div>
          <div class="kv"><div class="k">Tools</div><div class="v">${esc(ctx.toolsCount)} built-in</div></div>
          <div class="kv"><div class="k">Shell</div><div class="v">${ctx.disableShell ? 'OFF (Safe)' : 'ON'}</div></div>
          <div class="kv"><div class="k">Folder Jail</div><div class="v">${ctx.skipJail ? 'Full PC' : 'Enforced'}</div></div>
          <div class="kv"><div class="k">Calls / Errors</div><div class="v">${esc(ctx.totalCalls)} / ${esc(ctx.totalErrors)}</div></div>
          <div class="kv"><div class="k">Rust Calls</div><div class="v">${esc(rust.callsOk || 0)} ok</div></div>
        </div>
      </div></body></html>`;
  }

  if (uri === 'ui://fxckmcp/process-monitor') {
    const rows = (ctx.jobs || []).map((j) =>
      `<tr><td><code>${esc(j.id)}</code></td><td>${esc(j.status)}</td><td><code>${esc(j.command)}</code></td></tr>`
    ).join('') || '<tr><td colspan="3">No active background jobs.</td></tr>';
    return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><style>${baseStyle}</style></head><body>
      <div class="card">
        <h2>Background Jobs &amp; Processes <span class="badge">${esc((ctx.jobs || []).length)} jobs</span></h2>
        <table><thead><tr><th>ID</th><th>Status</th><th>Command</th></tr></thead><tbody>${rows}</tbody></table>
      </div></body></html>`;
  }

  if (uri === 'ui://fxckmcp/tool-history') {
    const rows = (ctx.history || []).slice(0, 15).map((h) =>
      `<tr><td><code>${esc(h.tool)}</code></td><td><span class="badge ${h.ok ? 'ok' : 'warn'}">${h.ok ? 'OK' : 'ERR'}</span></td><td>${esc(h.ms)}ms</td><td>${esc(fmtLocalTimestamp(h.ts))}</td></tr>`
    ).join('') || '<tr><td colspan="4">No recent tool calls recorded.</td></tr>';
    return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><style>${baseStyle}</style></head><body>
      <div class="card">
        <h2>Recent Tool Calls <span class="badge">${esc((ctx.history || []).length)} shown</span></h2>
        <table><thead><tr><th>Tool</th><th>Result</th><th>Latency</th><th>Timestamp</th></tr></thead><tbody>${rows}</tbody></table>
      </div></body></html>`;
  }

  return null;
}

module.exports = { MCP_APP_MIME, APP_RESOURCES, renderAppHtml };
