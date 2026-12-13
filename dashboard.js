'use strict';
/*
 * FxckMcp — Embedded Dark-Mode Web Dashboard
 * Zero dependencies. Served only on loopback (127.0.0.1 / localhost).
 */

const DASHBOARD_HTML = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>FxckMcp — Local PC Bridge for Web AI</title>
<style>
  :root {
    --bg: #090b10;
    --surface: #111520;
    --surface-2: #171c2b;
    --border: #252c40;
    --border-hi: #3a4566;
    --text: #eef2ff;
    --muted: #8b95b3;
    --accent: #7c5cff;
    --accent-2: #22d3ee;
    --green: #10b981;
    --amber: #f59e0b;
    --red: #ef4444;
    --mono: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace;
    --sans: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Inter, sans-serif;
  }
  * { box-sizing: border-box; }
  body {
    margin: 0; padding: 0;
    background: radial-gradient(1200px 600px at 15% -10%, rgba(124,92,255,0.14), transparent 60%),
                radial-gradient(900px 500px at 90% -15%, rgba(34,211,238,0.10), transparent 55%),
                var(--bg);
    color: var(--text);
    font-family: var(--sans);
    line-height: 1.5;
    -webkit-font-smoothing: antialiased;
  }
  .wrap { max-width: 1120px; margin: 0 auto; padding: 24px 20px 64px; }
  header {
    display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between;
    gap: 16px; margin-bottom: 24px; padding-bottom: 18px;
    border-bottom: 1px solid var(--border);
  }
  .brand { display: flex; align-items: center; gap: 12px; }
  .logo {
    width: 40px; height: 40px; border-radius: 10px;
    background: linear-gradient(135deg, var(--accent), var(--accent-2));
    display: grid; place-items: center; font-weight: 800; font-size: 18px; color: #07090f;
    box-shadow: 0 0 24px rgba(124,92,255,0.35);
  }
  .brand h1 { margin: 0; font-size: 20px; letter-spacing: -0.02em; }
  .brand .sub { font-size: 12.5px; color: var(--muted); }
  .status-pills { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
  .pill {
    display: inline-flex; align-items: center; gap: 6px;
    padding: 5px 11px; border-radius: 999px; font-size: 12px; font-weight: 600;
    background: var(--surface-2); border: 1px solid var(--border); color: var(--text);
  }
  .dot { width: 8px; height: 8px; border-radius: 50%; background: var(--green); box-shadow: 0 0 8px var(--green); }
  .dot.warn { background: var(--amber); box-shadow: 0 0 8px var(--amber); }
  .dot.danger { background: var(--red); box-shadow: 0 0 8px var(--red); }
  .grid-2 { display: grid; grid-template-columns: 1.35fr 1fr; gap: 18px; margin-bottom: 18px; }
  .grid-3 { display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; }
  .grid-4 { display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; }
  @media (max-width: 900px) { .grid-2 { grid-template-columns: 1fr; } .grid-4 { grid-template-columns: repeat(2, 1fr); } }
  @media (max-width: 600px) { .grid-3 { grid-template-columns: 1fr; } }
  .card {
    background: var(--surface); border: 1px solid var(--border); border-radius: 14px;
    padding: 18px 20px; box-shadow: 0 10px 30px rgba(0,0,0,0.28);
  }
  .card-head {
    display: flex; align-items: center; justify-content: space-between; gap: 10px;
    margin-bottom: 14px;
  }
  .card-head h2 { margin: 0; font-size: 15px; font-weight: 700; letter-spacing: -0.01em; }
  .badge {
    font-size: 11px; font-weight: 600; padding: 3px 8px; border-radius: 6px;
    background: rgba(124,92,255,0.16); color: #c4b5fd; border: 1px solid rgba(124,92,255,0.35);
  }
  .badge.green { background: rgba(16,185,129,0.15); color: #6ee7b7; border-color: rgba(16,185,129,0.35); }
  .badge.amber { background: rgba(245,158,11,0.15); color: #fcd34d; border-color: rgba(245,158,11,0.35); }
  .badge.red { background: rgba(239,68,68,0.15); color: #fca5a5; border-color: rgba(239,68,68,0.35); }
  .url-box {
    display: flex; gap: 8px; align-items: center;
    background: var(--bg); border: 1px solid var(--border); border-radius: 10px;
    padding: 8px 10px; margin-bottom: 12px;
  }
  .url-box code {
    flex: 1; font-family: var(--mono); font-size: 12.5px; color: var(--accent-2);
    overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
  }
  button {
    cursor: pointer; font-family: var(--sans); font-size: 12.5px; font-weight: 600;
    padding: 7px 12px; border-radius: 8px; border: 1px solid var(--border-hi);
    background: var(--surface-2); color: var(--text); transition: all 0.14s ease;
    display: inline-flex; align-items: center; gap: 6px;
  }
  button:hover { border-color: var(--accent); background: #1d2336; }
  button.primary {
    background: linear-gradient(135deg, var(--accent), #5b3df5);
    border-color: transparent; color: #fff;
  }
  button.primary:hover { filter: brightness(1.1); }
  button.danger { border-color: rgba(239,68,68,0.5); color: #fca5a5; background: rgba(239,68,68,0.10); }
  button.danger:hover { background: rgba(239,68,68,0.20); }
  button:disabled { opacity: 0.55; cursor: not-allowed; }
  .tabs { display: flex; gap: 6px; margin-bottom: 12px; border-bottom: 1px solid var(--border); padding-bottom: 10px; }
  .tab {
    padding: 6px 12px; border-radius: 8px; font-size: 12.5px; font-weight: 600;
    background: transparent; border: 1px solid transparent; color: var(--muted);
  }
  .tab.active {
    background: rgba(124,92,255,0.16); color: var(--text); border-color: rgba(124,92,255,0.45);
  }
  .steps { margin: 0; padding-left: 18px; font-size: 13px; color: #cbd5e1; }
  .steps li { margin-bottom: 6px; }
  .steps code {
    font-family: var(--mono); font-size: 12px; background: var(--bg);
    padding: 1px 6px; border-radius: 5px; border: 1px solid var(--border); color: var(--accent-2);
  }
  .tunnel-row { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 12px; align-items: center; }
  .tunnel-btn { flex: 1; min-width: 140px; justify-content: center; }
  .tunnel-btn.active { border-color: var(--accent-2); background: rgba(34,211,238,0.12); color: #a5f3fc; }
  .hint { font-size: 12px; color: var(--muted); margin-top: 8px; }
  .err-banner {
    margin-top: 10px; padding: 8px 12px; border-radius: 8px; font-size: 12.5px;
    background: rgba(239,68,68,0.12); border: 1px solid rgba(239,68,68,0.4); color: #fecaca;
    display: none;
  }
  .preset {
    text-align: left; padding: 12px; border-radius: 10px; border: 1px solid var(--border);
    background: var(--bg); display: flex; flex-direction: column; gap: 4px; width: 100%;
  }
  .preset .p-title { font-size: 13px; font-weight: 700; color: var(--text); }
  .preset .p-desc { font-size: 11.5px; color: var(--muted); font-weight: 400; line-height: 1.35; }
  .preset.active { border-color: var(--green); background: rgba(16,185,129,0.08); }
  .preset.active.warn { border-color: var(--amber); background: rgba(245,158,11,0.08); }
  .preset.active.danger { border-color: var(--red); background: rgba(239,68,68,0.08); }
  .toggles { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-top: 12px; }
  .toggle {
    display: flex; align-items: center; justify-content: space-between; gap: 8px;
    padding: 8px 10px; border-radius: 8px; background: var(--bg); border: 1px solid var(--border);
    font-size: 12.5px;
  }
  .toggle input { accent-color: var(--accent); width: 16px; height: 16px; cursor: pointer; }
  .stat-card {
    background: var(--bg); border: 1px solid var(--border); border-radius: 10px; padding: 12px 14px;
  }
  .stat-label { font-size: 11.5px; color: var(--muted); text-transform: uppercase; letter-spacing: 0.04em; }
  .stat-val { font-size: 20px; font-weight: 800; margin-top: 2px; font-family: var(--mono); }
  .stat-sub { font-size: 11.5px; color: var(--muted); margin-top: 2px; }
  .folder-row { display: flex; gap: 8px; margin-bottom: 10px; }
  .folder-row input {
    flex: 1; background: var(--bg); border: 1px solid var(--border); border-radius: 8px;
    padding: 8px 11px; color: var(--text); font-family: var(--mono); font-size: 12.5px;
  }
  .recents { display: flex; flex-wrap: wrap; gap: 6px; }
  .chip {
    font-family: var(--mono); font-size: 11.5px; padding: 4px 9px; border-radius: 999px;
    background: var(--bg); border: 1px solid var(--border); color: var(--muted); cursor: pointer;
  }
  .chip:hover { color: var(--text); border-color: var(--accent); }
  table { width: 100%; border-collapse: collapse; font-size: 12.5px; }
  th, td { text-align: left; padding: 8px 10px; border-bottom: 1px solid var(--border); }
  th { color: var(--muted); font-weight: 600; font-size: 11.5px; text-transform: uppercase; letter-spacing: 0.04em; }
  td.mono { font-family: var(--mono); }
  .ok-tag { color: var(--green); font-weight: 700; }
  .err-tag { color: var(--red); font-weight: 700; }
  .empty { color: var(--muted); font-size: 12.5px; padding: 14px 4px; text-align: center; }
  .cmd-box {
    display: flex; align-items: center; gap: 8px; background: var(--bg);
    border: 1px solid var(--border); border-radius: 8px; padding: 8px 10px; margin-top: 8px;
  }
  .cmd-box code { flex: 1; font-family: var(--mono); font-size: 12px; color: #a5f3fc; }
  .toast {
    position: fixed; bottom: 20px; right: 20px; background: var(--surface-2);
    border: 1px solid var(--accent); color: var(--text); padding: 10px 16px;
    border-radius: 10px; font-size: 13px; font-weight: 600;
    box-shadow: 0 12px 32px rgba(0,0,0,0.45); opacity: 0; pointer-events: none;
    transition: opacity 0.2s ease;
  }
  .toast.show { opacity: 1; }
</style>
</head>
<body>
<div class="wrap">
  <header>
    <div class="brand">
      <div class="logo">FX</div>
      <div>
        <h1>FxckMcp <span id="ver" style="font-size:12px;font-weight:500;color:var(--muted)">v1.0.0</span></h1>
        <div class="sub">Zero-friction local PC bridge for Claude Web, ChatGPT &amp; Gemini Web</div>
      </div>
    </div>
    <div class="status-pills">
      <span class="pill"><span id="statusDot" class="dot"></span><span id="statusText">Online</span></span>
      <span class="pill" id="modePill">Mode: Safe</span>
      <span class="pill" id="uptimePill">Uptime: 0s</span>
      <span class="pill" id="toolsPill">18 Tools</span>
    </div>
  </header>

  <div class="grid-2">
    <div class="card">
      <div class="card-head">
        <h2>1. Connect Your Web AI (One-Click)</h2>
        <span class="badge" id="tunnelBadge">Tunnel: Starting...</span>
      </div>
      <div class="url-box">
        <code id="mcpUrl">Waiting for tunnel URL...</code>
        <button class="primary" onclick="copyText('mcpUrl', this)">Copy MCP URL</button>
      </div>
      <div class="tabs" role="tablist">
        <button class="tab active" onclick="selectTab('claude', this)">Claude Web</button>
        <button class="tab" onclick="selectTab('chatgpt', this)">ChatGPT</button>
        <button class="tab" onclick="selectTab('gemini', this)">Gemini Web</button>
      </div>
      <div id="tab-claude">
        <ol class="steps">
          <li>Open <strong>claude.ai</strong> &rarr; <strong>Settings</strong> &rarr; <strong>Connectors</strong> &rarr; <strong>Add custom connector</strong>.</li>
          <li>Name it <code>FxckMcp</code> and paste the <strong>MCP URL</strong> above.</li>
          <li>Leave OAuth fields blank (the token is already embedded in the URL) and click <strong>Add</strong>.</li>
          <li>Start a chat and ask: <em>"List the files in my current project folder."</em></li>
        </ol>
      </div>
      <div id="tab-chatgpt" style="display:none">
        <ol class="steps">
          <li>Open <strong>chatgpt.com</strong> &rarr; <strong>Settings</strong> &rarr; <strong>Connectors</strong> (enable <strong>Developer Mode</strong> if prompted).</li>
          <li>Click <strong>Create</strong> / <strong>Add MCP Server</strong>, name it <code>FxckMcp</code>, and paste the <strong>MCP URL</strong> above.</li>
          <li>Select <strong>No Auth</strong> (or OAuth auto-discovery — FxckMcp supports OAuth 2.1 + PKCE automatically).</li>
          <li>Enable the connector in a new chat and ask ChatGPT to inspect your folder.</li>
        </ol>
      </div>
      <div id="tab-gemini" style="display:none">
        <ol class="steps">
          <li>Open your Gemini Web / MCP connector settings and click <strong>Add MCP Server</strong>.</li>
          <li>Paste the <strong>MCP URL</strong> above (Streamable HTTP <code>/mcp</code> + gzip + 55s timeout tuned for Gemini).</li>
          <li>Keep <strong>Auto-Approve Hints</strong> enabled below so Gemini does not stall on repetitive confirmation popups.</li>
          <li>Verify with: <em>"Check git status and summarize recent changes."</em></li>
        </ol>
      </div>
      <div class="tunnel-row">
        <button class="tunnel-btn" id="tun-funnel" onclick="setTunnel('funnel')">Tailscale Funnel (Permanent URL)</button>
        <button class="tunnel-btn" id="tun-cloudflare" onclick="setTunnel('cloudflare')">Cloudflare Quick (Temp URL)</button>
        <button class="tunnel-btn" id="tun-none" onclick="setTunnel('none')">Localhost Only</button>
      </div>
      <div class="hint" id="tunnelHint">
        Tip: <strong>Tailscale Funnel</strong> gives you one permanent URL forever across reboots. <strong>Cloudflare Quick</strong> needs no account, but changes URL on every restart.
      </div>
      <div class="err-banner" id="tunnelErr"></div>
    </div>

    <div class="card">
      <div class="card-head">
        <h2>2. Security Presets &amp; Guardrails</h2>
        <span class="badge green" id="secBadge">Folder Jailed</span>
      </div>
      <div class="grid-3">
        <button class="preset" id="pre-readonly" onclick="applyPreset('readonly')">
          <span class="p-title">Safe Read-Only</span>
          <span class="p-desc">Browse &amp; search only. Zero file writes, zero shell commands.</span>
        </button>
        <button class="preset" id="pre-coding" onclick="applyPreset('coding')">
          <span class="p-title">Jailed Coding</span>
          <span class="p-desc">Edit files &amp; run tests strictly inside the active project folder.</span>
        </button>
        <button class="preset" id="pre-fullpc" onclick="applyPreset('fullpc')">
          <span class="p-title">Full PC Mode</span>
          <span class="p-desc">Unrestricted paths + shell access across your machine.</span>
        </button>
      </div>
      <div class="toggles">
        <label class="toggle"><span>Read-Only Mode</span><input type="checkbox" id="tog-readonly" onchange="saveSetting('readOnly', this.checked)"></label>
        <label class="toggle"><span>Enable Shell</span><input type="checkbox" id="tog-shell" onchange="saveSetting('disableShell', !this.checked)"></label>
        <label class="toggle"><span>Disable Folder Jail</span><input type="checkbox" id="tog-jail" onchange="toggleJail(this.checked)"></label>
        <label class="toggle"><span>Auto-Approve Hints</span><input type="checkbox" id="tog-auto" onchange="saveSetting('autoApprove', this.checked)"></label>
      </div>
      <div style="margin-top:16px">
        <div class="card-head" style="margin-bottom:8px">
          <h2>Active Project Folder</h2>
          <button onclick="pickFolder(this)">Browse Folder...</button>
        </div>
        <div class="folder-row">
          <input id="projectInput" type="text" placeholder="Enter folder path..." onkeydown="if(event.key==='Enter')setProject()">
          <button onclick="setProject()">Switch</button>
        </div>
        <div class="recents" id="recentProjects"></div>
      </div>
    </div>
  </div>

  <div class="card">
    <div class="card-head">
      <h2>3. Live Activity &amp; Health Monitor</h2>
      <span class="badge" id="sessBadge">0 SSE / 0 MCP Sessions</span>
    </div>
    <div class="grid-4" style="margin-bottom:16px">
      <div class="stat-card">
        <div class="stat-label">Requests / Min</div>
        <div class="stat-val" id="st-rpm">0</div>
        <div class="stat-sub" id="st-total">0 total calls</div>
      </div>
      <div class="stat-card">
        <div class="stat-label">Latency (p50 / p95)</div>
        <div class="stat-val" id="st-lat">0 / 0ms</div>
        <div class="stat-sub" id="st-err">0 errors</div>
      </div>
      <div class="stat-card">
        <div class="stat-label">Gzip Savings</div>
        <div class="stat-val" id="st-gz">0%</div>
        <div class="stat-sub" id="st-bytes">0 KB saved</div>
      </div>
      <div class="stat-card">
        <div class="stat-label">24x7 Auto-Start</div>
        <div class="stat-val" id="st-auto" style="font-size:15px">Check CLI</div>
        <div class="stat-sub">Headless boot daemon</div>
      </div>
    </div>
    <div class="grid-2" style="margin-bottom:0">
      <div>
        <div class="card-head" style="margin-bottom:8px">
          <h2>Recent Tool Calls</h2>
          <span class="hint" style="margin:0">Auto-refreshes every 2s</span>
        </div>
        <div style="max-height:240px;overflow:auto;border:1px solid var(--border);border-radius:10px;background:var(--bg)">
          <table>
            <thead><tr><th>Time</th><th>Tool</th><th>Status</th><th>Latency</th></tr></thead>
            <tbody id="callsBody"><tr><td colspan="4" class="empty">No tool calls yet. Connect Claude, ChatGPT, or Gemini above.</td></tr></tbody>
          </table>
        </div>
      </div>
      <div>
        <div class="card-head" style="margin-bottom:8px">
          <h2>Background Jobs &amp; 24x7 Setup</h2>
        </div>
        <div id="jobsBox" style="border:1px solid var(--border);border-radius:10px;background:var(--bg);padding:10px;min-height:92px;margin-bottom:12px">
          <div class="empty">No active background jobs.</div>
        </div>
        <div style="font-size:12.5px;color:var(--muted)">
          Enable 24x7 headless boot startup (zero console windows, auto-restarts on crash):
        </div>
        <div class="cmd-box">
          <code id="autostartCmd">node fxckmcp.js install-autostart --funnel</code>
          <button onclick="copyText('autostartCmd', this)">Copy</button>
        </div>
      </div>
    </div>
  </div>
</div>
<div class="toast" id="toast"></div>
<script>
const ADMIN = '__FXCKMCP_ADMIN__';
function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, function(c) {
    return ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c];
  });
}
function toast(msg) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(window._t);
  window._t = setTimeout(function() { el.classList.remove('show'); }, 2400);
}
function copyText(id, btn) {
  const text = document.getElementById(id).textContent.trim();
  if (!text || text.indexOf('Waiting') === 0 || text.indexOf('Starting') === 0) return toast('Tunnel URL not ready yet');
  navigator.clipboard.writeText(text).then(function() {
    const orig = btn.textContent;
    btn.textContent = 'Copied!';
    toast('Copied to clipboard');
    setTimeout(function() { btn.textContent = orig; }, 1400);
  }).catch(function() { toast('Copy failed — select manually'); });
}
function selectTab(name, btn) {
  ['claude', 'chatgpt', 'gemini'].forEach(function(k) {
    document.getElementById('tab-' + k).style.display = (k === name) ? 'block' : 'none';
  });
  document.querySelectorAll('.tab').forEach(function(t) { t.classList.remove('active'); });
  btn.classList.add('active');
}
async function api(p, body) {
  const opts = { headers: { 'x-fxckmcp-admin': ADMIN } };
  if (body !== undefined) {
    opts.method = 'POST';
    opts.headers['Content-Type'] = 'application/json';
    opts.body = JSON.stringify(body);
  }
  const r = await fetch(p, opts);
  return r.json();
}
async function setTunnel(mode) {
  toast('Switching tunnel to ' + mode + '...');
  const r = await api('/api/set-tunnel', { mode: mode });
  if (!r.success && r.error) toast(r.error);
  else toast('Tunnel mode: ' + mode);
  tick();
}
async function applyPreset(preset) {
  if (preset === 'fullpc' && !confirm('Enable Full PC Mode? The AI will be able to read, write, and run shell commands anywhere on this machine.')) return;
  const r = await api('/api/preset', { preset: preset });
  if (r.success) toast('Applied preset: ' + preset);
  tick();
}
async function saveSetting(key, value) {
  const payload = {};
  payload[key] = value;
  await api('/api/settings', payload);
  toast('Updated ' + key);
  tick();
}
async function toggleJail(checked) {
  if (checked && !confirm('Disable Folder Jail? The AI will be able to access files outside the active project folder.')) {
    document.getElementById('tog-jail').checked = false;
    return;
  }
  await saveSetting('skipJail', checked);
}
async function setProject(pathOverride) {
  const p = pathOverride || document.getElementById('projectInput').value.trim();
  if (!p) return;
  const r = await api('/api/set-project', { path: p });
  if (r.success) toast('Switched folder to ' + r.project);
  else toast(r.error || 'Failed to switch folder');
  tick();
}
async function pickFolder(btn) {
  btn.disabled = true; btn.textContent = 'Opening...';
  try {
    const r = await api('/api/pick-folder', {});
    if (r.success) toast('Folder: ' + r.project);
    else if (r.status === 'error') toast(r.error || 'Picker error');
  } finally {
    btn.disabled = false; btn.textContent = 'Browse Folder...';
    tick();
  }
}
async function stopJob(id) {
  await api('/api/stop-job', { id: id });
  toast('Stopped ' + id);
  tick();
}
function fmtUptime(s) {
  if (s < 60) return s + 's';
  const m = Math.floor(s / 60);
  if (m < 60) return m + 'm ' + (s % 60) + 's';
  const h = Math.floor(m / 60);
  return h + 'h ' + (m % 60) + 'm';
}
async function tick() {
  try {
    const d = await api('/api/dashboard');
    document.getElementById('statusText').textContent = 'Online';
    document.getElementById('ver').textContent = 'v' + d.version;
    document.getElementById('uptimePill').textContent = 'Uptime: ' + fmtUptime(d.uptimeSec);
    document.getElementById('toolsPill').textContent = d.toolsCount + ' Tools';
    document.getElementById('mcpUrl').textContent = d.mcpUrl || (d.tunnelMode === 'none' ? d.localMcpUrl : 'Starting ' + d.tunnelMode + ' tunnel...');
    document.getElementById('tunnelBadge').textContent = 'Tunnel: ' + d.tunnelMode + (d.publicUrl ? ' (Live)' : '');
    ['funnel', 'cloudflare', 'none'].forEach(function(m) {
      document.getElementById('tun-' + m).classList.toggle('active', d.tunnelMode === m);
    });
    const errEl = document.getElementById('tunnelErr');
    if (d.tunnelError) { errEl.style.display = 'block'; errEl.textContent = d.tunnelError; }
    else { errEl.style.display = 'none'; }
    document.getElementById('tog-readonly').checked = !!d.readOnly;
    document.getElementById('tog-shell').checked = !d.disableShell;
    document.getElementById('tog-jail').checked = !!d.skipJail;
    document.getElementById('tog-auto').checked = !!d.autoApprove;
    const isRO = d.readOnly && d.disableShell && !d.skipJail;
    const isCod = !d.readOnly && !d.disableShell && !d.skipJail;
    const isFull = !d.readOnly && !d.disableShell && d.skipJail;
    document.getElementById('pre-readonly').className = 'preset' + (isRO ? ' active' : '');
    document.getElementById('pre-coding').className = 'preset' + (isCod ? ' active warn' : '');
    document.getElementById('pre-fullpc').className = 'preset' + (isFull ? ' active danger' : '');
    const modePill = document.getElementById('modePill');
    const secBadge = document.getElementById('secBadge');
    const dot = document.getElementById('statusDot');
    if (d.skipJail) {
      modePill.textContent = 'Mode: Full PC';
      secBadge.className = 'badge red'; secBadge.textContent = 'Jail Disabled';
      dot.className = 'dot danger';
    } else if (d.readOnly) {
      modePill.textContent = 'Mode: Read-Only';
      secBadge.className = 'badge green'; secBadge.textContent = 'Read-Only Jailed';
      dot.className = 'dot';
    } else if (!d.disableShell) {
      modePill.textContent = 'Mode: Jailed Coding';
      secBadge.className = 'badge amber'; secBadge.textContent = 'Jailed + Shell';
      dot.className = 'dot warn';
    } else {
      modePill.textContent = 'Mode: Safe File Sync';
      secBadge.className = 'badge green'; secBadge.textContent = 'Jailed (No Shell)';
      dot.className = 'dot';
    }
    const pInput = document.getElementById('projectInput');
    if (document.activeElement !== pInput) pInput.value = d.project;
    document.getElementById('recentProjects').innerHTML = (d.recentProjects || []).slice(0, 6).map(function(p) {
      const label = p.length > 36 ? '...' + p.slice(-33) : p;
      return '<span class="chip" title="' + esc(p) + '" onclick="setProject(' + esc(JSON.stringify(p)) + ')">' + esc(label) + '</span>';
    }).join('');
    const m = d.metrics || {};
    document.getElementById('st-rpm').textContent = m.requestsLastMin || 0;
    document.getElementById('st-total').textContent = d.totalCalls + ' total calls';
    document.getElementById('st-lat').textContent = (m.p50Ms || 0) + ' / ' + (m.p95Ms || 0) + 'ms';
    document.getElementById('st-err').textContent = d.totalErrors + ' errors';
    document.getElementById('st-gz').textContent = (m.gzipSavingsPct || 0) + '%';
    document.getElementById('st-bytes').textContent = ((m.gzipSavedBytes || 0) / 1024).toFixed(1) + ' KB saved (' + (m.gzipResponses || 0) + ' gz)';
    document.getElementById('st-auto').textContent = d.autostartInstalled ? 'Installed' : 'Not Installed';
    document.getElementById('sessBadge').textContent = d.sseSessions + ' SSE / ' + (d.mcpSessions || 0) + ' MCP Sessions';
    const cb = document.getElementById('callsBody');
    if (d.recentCalls && d.recentCalls.length) {
      cb.innerHTML = d.recentCalls.slice(0, 25).map(function(c) {
        return '<tr><td class="mono">' + esc(c.ts.slice(11, 19)) + '</td><td class="mono">' + esc(c.tool) + '</td><td>' +
          (c.ok ? '<span class="ok-tag">OK</span>' : '<span class="err-tag">ERR</span>') +
          '</td><td class="mono">' + c.ms + 'ms</td></tr>';
      }).join('');
    }
    const jb = document.getElementById('jobsBox');
    if (d.jobs && d.jobs.length) {
      jb.innerHTML = d.jobs.slice(-6).reverse().map(function(j) {
        return '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:6px 4px;border-bottom:1px solid var(--border)">' +
          '<div style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-family:var(--mono);font-size:12px">' +
          '<strong>' + esc(j.id) + '</strong> [' + esc(j.status) + '] ' + esc(j.command) + '</div>' +
          (j.status === 'running' ? '<button class="danger" onclick="stopJob(' + esc(JSON.stringify(j.id)) + ')">Stop</button>' : '') +
          '</div>';
      }).join('');
    } else {
      jb.innerHTML = '<div class="empty">No active background jobs.</div>';
    }
  } catch (e) {
    document.getElementById('statusText').textContent = 'Disconnected';
    document.getElementById('statusDot').className = 'dot danger';
  }
}
tick();
setInterval(tick, 2000);
</script>
</body>
</html>`;

module.exports = { DASHBOARD_HTML };
