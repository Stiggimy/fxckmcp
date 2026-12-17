'use strict';
/*
 * FxckMcp — Embedded Dark-Mode Web Dashboard
 * Zero dependencies. Served only on loopback (127.0.0.1 / localhost).
 * Strict nonce-based CSP, zero inline event handlers, masked bearer token, ARIA accessible.
 */

const DASHBOARD_HTML = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>FxckMcp — Local PC Bridge for Web AI</title>
<style nonce="__FXCKMCP_NONCE__">
  :root {
    --bg: #080b12;
    --surface: #101522;
    --surface-2: #161d2f;
    --surface-3: #1c243a;
    --border: #242e47;
    --border-hi: #39476b;
    --text: #f1f5ff;
    --text-2: #cbd5e1;
    --muted: #8b98b8;
    --accent: #7c5cff;
    --accent-2: #22d3ee;
    --green: #10b981;
    --amber: #f59e0b;
    --red: #ef4444;
    --mono: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace;
    --sans: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Inter, sans-serif;
  }
  * { box-sizing: border-box; }
  html { scroll-behavior: smooth; }
  body {
    margin: 0; padding: 0;
    background:
      radial-gradient(1200px 620px at 12% -10%, rgba(124,92,255,0.16), transparent 60%),
      radial-gradient(960px 520px at 92% -12%, rgba(34,211,238,0.11), transparent 55%),
      var(--bg);
    color: var(--text);
    font-family: var(--sans);
    line-height: 1.5;
    -webkit-font-smoothing: antialiased;
  }
  .wrap { max-width: 1180px; margin: 0 auto; padding: 20px 20px 72px; }

  /* Header */
  header {
    display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between;
    gap: 16px; margin-bottom: 16px; padding-bottom: 16px;
    border-bottom: 1px solid var(--border);
  }
  .brand { display: flex; align-items: center; gap: 13px; }
  .logo {
    width: 42px; height: 42px; border-radius: 11px; flex-shrink: 0;
    background: linear-gradient(135deg, var(--accent), var(--accent-2));
    display: grid; place-items: center; font-weight: 900; font-size: 18px; color: #060912;
    box-shadow: 0 0 26px rgba(124,92,255,0.38);
  }
  .brand h1 { margin: 0; font-size: 20px; letter-spacing: -0.02em; display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
  .brand .ver {
    font-size: 11.5px; font-weight: 700; font-family: var(--mono);
    padding: 2px 7px; border-radius: 999px;
    background: rgba(16,185,129,0.14); color: #6ee7b7; border: 1px solid rgba(16,185,129,0.35);
  }
  .brand .sub { font-size: 12.5px; color: var(--muted); margin-top: 2px; }
  .status-pills { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
  .pill {
    display: inline-flex; align-items: center; gap: 6px;
    padding: 5px 11px; border-radius: 999px; font-size: 12px; font-weight: 600;
    background: var(--surface-2); border: 1px solid var(--border); color: var(--text);
    white-space: nowrap;
  }
  .dot { width: 8px; height: 8px; border-radius: 50%; background: var(--green); box-shadow: 0 0 8px var(--green); flex-shrink: 0; }
  .dot.warn { background: var(--amber); box-shadow: 0 0 8px var(--amber); }
  .dot.danger { background: var(--red); box-shadow: 0 0 8px var(--red); }

  /* Quick section nav */
  .quick-nav {
    display: flex; flex-wrap: wrap; gap: 8px; align-items: center; justify-content: space-between;
    margin-bottom: 18px;
  }
  .nav-links { display: flex; flex-wrap: wrap; gap: 6px; }
  .nav-link {
    text-decoration: none; font-size: 12px; font-weight: 600; color: var(--muted);
    padding: 6px 11px; border-radius: 8px; background: var(--surface); border: 1px solid var(--border);
    transition: all 0.14s ease;
  }
  .nav-link:hover { color: var(--text); border-color: var(--accent); background: var(--surface-2); }
  .nav-meta { font-size: 11.5px; color: var(--muted); font-family: var(--mono); }

  /* 3-Step Beginner Progress Strip */
  .stepper {
    display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; margin-bottom: 18px;
  }
  .step-card {
    display: flex; align-items: flex-start; gap: 11px;
    padding: 12px 14px; border-radius: 12px;
    background: var(--surface); border: 1px solid var(--border);
  }
  .step-card.done { border-color: rgba(16,185,129,0.45); background: linear-gradient(180deg, rgba(16,185,129,0.08), var(--surface)); }
  .step-card.pending { border-color: rgba(245,158,11,0.45); background: linear-gradient(180deg, rgba(245,158,11,0.07), var(--surface)); }
  .step-num {
    width: 24px; height: 24px; border-radius: 50%; flex-shrink: 0;
    display: grid; place-items: center; font-size: 12px; font-weight: 800; font-family: var(--mono);
    background: var(--surface-2); border: 1px solid var(--border-hi); color: var(--text);
  }
  .step-card.done .step-num { background: rgba(16,185,129,0.2); border-color: var(--green); color: #6ee7b7; }
  .step-card.pending .step-num { background: rgba(245,158,11,0.2); border-color: var(--amber); color: #fde68a; }
  .step-title { font-size: 13px; font-weight: 700; color: var(--text); }
  .step-desc { font-size: 11.5px; color: var(--muted); margin-top: 2px; line-height: 1.35; }

  /* Layout Grids */
  .grid-2 { display: grid; grid-template-columns: 1.35fr 1fr; gap: 18px; margin-bottom: 18px; }
  .grid-2 > *, .grid-3 > *, .grid-4 > *, .stepper > * { min-width: 0; }
  .grid-2.equal { grid-template-columns: 1fr 1fr; }
  .grid-2.mb-0 { margin-bottom: 0; }
  .grid-3 { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; }
  .grid-4 { display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; margin-bottom: 16px; }
  .stack-gap { margin-bottom: 18px; }

  /* Cards */
  .card {
    background: var(--surface); border: 1px solid var(--border); border-radius: 14px;
    padding: 18px 20px; box-shadow: 0 12px 32px rgba(0,0,0,0.32); min-width: 0;
  }
  .card-head {
    display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px;
    margin-bottom: 14px;
  }
  .card-head.compact { margin-bottom: 8px; }
  .card-head h2 { margin: 0; font-size: 15.5px; font-weight: 700; letter-spacing: -0.01em; }
  .card-sub { font-size: 12.5px; color: var(--muted); margin: -8px 0 14px; }
  .badge {
    font-size: 11px; font-weight: 700; padding: 3px 9px; border-radius: 6px;
    background: rgba(124,92,255,0.16); color: #c4b5fd; border: 1px solid rgba(124,92,255,0.35);
    white-space: nowrap;
  }
  .badge.green { background: rgba(16,185,129,0.15); color: #6ee7b7; border-color: rgba(16,185,129,0.35); }
  .badge.amber { background: rgba(245,158,11,0.15); color: #fcd34d; border-color: rgba(245,158,11,0.35); }
  .badge.red { background: rgba(239,68,68,0.15); color: #fca5a5; border-color: rgba(239,68,68,0.35); }
  .badge.cyan { background: rgba(34,211,238,0.14); color: #67e8f9; border-color: rgba(34,211,238,0.35); }

  /* URL & Copy Boxes */
  .url-label-row {
    display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px;
    margin-bottom: 6px; font-size: 12px; color: var(--muted); font-weight: 600;
  }
  .url-box {
    display: flex; gap: 8px; align-items: center;
    background: var(--bg); border: 1px solid var(--border-hi); border-radius: 10px;
    padding: 9px 11px; margin-bottom: 10px;
  }
  .url-box code {
    flex: 1; min-width: 0; font-family: var(--mono); font-size: 12.5px; color: var(--accent-2);
    overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
  }
  .alt-urls {
    display: grid; grid-template-columns: 1fr; gap: 7px;
    margin: 0 0 14px; padding: 10px 12px; border-radius: 10px;
    background: rgba(8,11,18,0.75); border: 1px solid var(--border);
  }
  .alt-urls[hidden] { display: none; }
  .alt-row {
    display: flex; align-items: center; gap: 8px; flex-wrap: wrap;
  }
  .alt-tag {
    font-size: 10.5px; font-weight: 700; font-family: var(--mono); text-transform: uppercase;
    min-width: 96px; color: var(--muted);
  }
  .alt-row code {
    flex: 1; min-width: 140px; font-family: var(--mono); font-size: 11.5px; color: var(--text-2);
    overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
  }

  /* Buttons */
  button {
    cursor: pointer; font-family: var(--sans); font-size: 12.5px; font-weight: 600;
    padding: 7px 12px; border-radius: 8px; border: 1px solid var(--border-hi);
    background: var(--surface-2); color: var(--text); transition: all 0.14s ease;
    display: inline-flex; align-items: center; justify-content: center; gap: 6px;
    white-space: nowrap;
  }
  button:hover { border-color: var(--accent); background: var(--surface-3); }
  button:focus-visible, input:focus-visible, a:focus-visible { outline: 2px solid var(--accent-2); outline-offset: 2px; }
  button.primary {
    background: linear-gradient(135deg, var(--accent), #5b3df5);
    border-color: transparent; color: #fff;
  }
  button.primary:hover { filter: brightness(1.1); }
  button.sm { padding: 4px 9px; font-size: 11.5px; border-radius: 6px; }
  button.ghost { background: transparent; border-color: var(--border); color: var(--muted); }
  button.ghost:hover { color: var(--text); border-color: var(--border-hi); background: var(--surface-2); }
  button.danger { border-color: rgba(239,68,68,0.5); color: #fca5a5; background: rgba(239,68,68,0.10); }
  button.danger:hover { background: rgba(239,68,68,0.20); }
  button:disabled { opacity: 0.55; cursor: not-allowed; }

  /* Tabs & Connector Guides */
  .tabs {
    display: flex; flex-wrap: wrap; gap: 6px;
    margin-bottom: 12px; border-bottom: 1px solid var(--border); padding-bottom: 10px;
  }
  .tab {
    padding: 6px 12px; border-radius: 8px; font-size: 12.5px; font-weight: 600;
    background: transparent; border: 1px solid transparent; color: var(--muted);
  }
  .tab.active {
    background: rgba(124,92,255,0.18); color: var(--text); border-color: rgba(124,92,255,0.5);
  }
  .tab-dot { width: 7px; height: 7px; border-radius: 50%; display: inline-block; }
  .tab-dot.claude { background: #fb923c; }
  .tab-dot.chatgpt { background: #10b981; }
  .tab-dot.gemini { background: #38bdf8; }
  .tab-dot.funnel { background: #a78bfa; }
  .tab-panel[hidden] { display: none; }
  .guide-note {
    font-size: 12px; color: var(--muted); margin: 0 0 10px;
    padding: 8px 11px; border-radius: 8px; background: var(--bg); border: 1px solid var(--border);
  }
  .steps { margin: 0; padding-left: 20px; font-size: 13px; color: var(--text-2); }
  .steps li { margin-bottom: 7px; }
  .steps code {
    font-family: var(--mono); font-size: 11.5px; background: var(--bg);
    padding: 1px 6px; border-radius: 5px; border: 1px solid var(--border); color: var(--accent-2);
  }
  .steps-mt { margin-top: 8px; }
  .snippet-box {
    margin-top: 10px; background: var(--bg); border: 1px solid var(--border);
    border-radius: 9px; padding: 10px 12px;
  }
  .snippet-head {
    display: flex; align-items: center; justify-content: space-between; gap: 8px;
    margin-bottom: 6px; font-size: 11.5px; color: var(--muted); font-weight: 600;
  }
  .snippet-box pre {
    margin: 0; font-family: var(--mono); font-size: 11.5px; color: #a5f3fc;
    overflow-x: auto; white-space: pre-wrap; word-break: break-all;
  }
  .prompt-try {
    margin-top: 12px; display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap;
    padding: 9px 12px; border-radius: 9px;
    background: rgba(34,211,238,0.06); border: 1px dashed rgba(34,211,238,0.35);
    font-size: 12px; color: var(--text-2);
  }
  .prompt-try strong { color: #67e8f9; }
  .warn-banner {
    margin-bottom: 10px; padding: 9px 12px; border-radius: 8px; font-size: 12.5px;
    background: rgba(245,158,11,0.12); border: 1px solid rgba(245,158,11,0.45); color: #fde68a;
  }
  .warn-banner[hidden] { display: none; }
  .err-banner {
    margin-top: 10px; padding: 9px 12px; border-radius: 8px; font-size: 12.5px;
    background: rgba(239,68,68,0.12); border: 1px solid rgba(239,68,68,0.4); color: #fecaca;
  }
  .err-banner[hidden] { display: none; }

  /* Tunnel Switcher */
  .tunnel-section { margin-top: 14px; padding-top: 14px; border-top: 1px solid var(--border); }
  .tunnel-row { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; margin-top: 8px; }
  .tunnel-btn {
    flex-direction: column; align-items: flex-start; text-align: left;
    padding: 10px 11px; gap: 3px; white-space: normal; width: 100%;
  }
  .tunnel-btn .t-title { font-size: 12.5px; font-weight: 700; color: var(--text); }
  .tunnel-btn .t-sub { font-size: 11px; font-weight: 400; color: var(--muted); line-height: 1.3; }
  .tunnel-btn.active { border-color: var(--accent-2); background: rgba(34,211,238,0.11); }
  .tunnel-btn.active .t-title { color: #a5f3fc; }
  .hint { font-size: 12px; color: var(--muted); margin-top: 8px; }
  .hint.m0 { margin: 0; }

  /* Security Presets & Toggles */
  .preset {
    text-align: left; padding: 11px 12px; border-radius: 10px; border: 1px solid var(--border);
    background: var(--bg); display: flex; flex-direction: column; align-items: flex-start; gap: 4px;
    width: 100%; white-space: normal;
  }
  .preset .p-title { font-size: 13px; font-weight: 700; color: var(--text); }
  .preset .p-desc { font-size: 11.5px; color: var(--muted); font-weight: 400; line-height: 1.35; }
  .preset.active { border-color: var(--green); background: rgba(16,185,129,0.09); }
  .preset.active.warn { border-color: var(--amber); background: rgba(245,158,11,0.09); }
  .preset.active.danger { border-color: var(--red); background: rgba(239,68,68,0.09); }
  .toggles { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-top: 12px; }
  .toggle {
    display: flex; align-items: center; justify-content: space-between; gap: 10px;
    padding: 9px 11px; border-radius: 9px; background: var(--bg); border: 1px solid var(--border);
    cursor: pointer;
  }
  .toggle-txt { display: flex; flex-direction: column; gap: 1px; }
  .toggle-name { font-size: 12.5px; font-weight: 600; color: var(--text); }
  .toggle-help { font-size: 11px; color: var(--muted); line-height: 1.25; }
  .toggle input { accent-color: var(--accent); width: 17px; height: 17px; cursor: pointer; flex-shrink: 0; }

  /* Folder Picker */
  .folder-section { margin-top: 16px; padding-top: 14px; border-top: 1px solid var(--border); }
  .field-label { display: block; font-size: 11.5px; color: var(--muted); margin-bottom: 4px; font-weight: 600; }
  .folder-row { display: flex; gap: 8px; margin-bottom: 10px; }
  .folder-row input {
    flex: 1; min-width: 0; background: var(--bg); border: 1px solid var(--border); border-radius: 8px;
    padding: 8px 11px; color: var(--text); font-family: var(--mono); font-size: 12.5px;
  }
  .recents { display: flex; flex-wrap: wrap; gap: 6px; }
  .chip {
    font-family: var(--mono); font-size: 11.5px; padding: 4px 9px; border-radius: 999px;
    background: var(--bg); border: 1px solid var(--border); color: var(--muted); cursor: pointer;
    font-weight: 500;
  }
  .chip:hover { color: var(--text); border-color: var(--accent); }

  /* Stats & Tables */
  .stat-card {
    background: var(--bg); border: 1px solid var(--border); border-radius: 10px; padding: 12px 14px;
  }
  .stat-label { font-size: 11px; color: var(--muted); text-transform: uppercase; letter-spacing: 0.05em; font-weight: 600; }
  .stat-val { font-size: 20px; font-weight: 800; margin-top: 3px; font-family: var(--mono); }
  .stat-val.sm { font-size: 15px; }
  .stat-sub { font-size: 11.5px; color: var(--muted); margin-top: 2px; }
  .table-box {
    max-height: 245px; overflow: auto; border: 1px solid var(--border);
    border-radius: 10px; background: var(--bg);
  }
  table { width: 100%; border-collapse: collapse; font-size: 12.5px; }
  th, td { text-align: left; padding: 8px 10px; border-bottom: 1px solid var(--border); }
  th { color: var(--muted); font-weight: 600; font-size: 11px; text-transform: uppercase; letter-spacing: 0.04em; position: sticky; top: 0; background: var(--surface); }
  td.mono { font-family: var(--mono); }
  .ok-tag { color: var(--green); font-weight: 700; }
  .err-tag { color: var(--red); font-weight: 700; }
  .empty { color: var(--muted); font-size: 12.5px; padding: 14px 6px; text-align: center; }
  .jobs-box {
    border: 1px solid var(--border); border-radius: 10px; background: var(--bg);
    padding: 10px; min-height: 92px; margin-bottom: 12px;
  }
  .job-row {
    display: flex; align-items: center; justify-content: space-between;
    gap: 8px; padding: 6px 4px; border-bottom: 1px solid var(--border);
  }
  .job-row:last-child { border-bottom: none; }
  .job-meta {
    overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
    font-family: var(--mono); font-size: 12px;
  }
  .sub-note { font-size: 12.5px; color: var(--muted); }
  .cmd-box {
    display: flex; align-items: center; gap: 8px; background: var(--bg);
    border: 1px solid var(--border); border-radius: 8px; padding: 8px 10px; margin-top: 8px;
  }
  .cmd-box code { flex: 1; min-width: 0; font-family: var(--mono); font-size: 12px; color: #a5f3fc; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

  /* Tools Catalog */
  .tools-controls { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 12px; align-items: center; }
  .tools-controls input {
    flex: 1; min-width: 220px; background: var(--bg); border: 1px solid var(--border); border-radius: 8px;
    padding: 8px 11px; color: var(--text); font-size: 12.5px;
  }
  .filter-pills { display: flex; flex-wrap: wrap; gap: 5px; }
  .filter-pill {
    padding: 5px 10px; border-radius: 999px; font-size: 11.5px; font-weight: 600;
    background: var(--bg); border: 1px solid var(--border); color: var(--muted);
  }
  .filter-pill.active { background: rgba(124,92,255,0.18); color: var(--text); border-color: rgba(124,92,255,0.5); }
  .tools-grid {
    display: grid; grid-template-columns: repeat(auto-fill, minmax(min(255px, 100%), 1fr));
    gap: 8px; max-height: 300px; overflow: auto;
  }
  .tool-item {
    background: var(--bg); border: 1px solid var(--border); border-radius: 9px;
    padding: 10px 12px; display: flex; flex-direction: column; gap: 4px; min-width: 0;
  }
  .tool-item.blocked { opacity: 0.56; }
  .tool-head { display: flex; align-items: center; justify-content: space-between; gap: 6px; }
  .tool-name { font-family: var(--mono); font-size: 12px; font-weight: 700; color: var(--text); }
  .tool-desc { font-size: 11.5px; color: var(--muted); line-height: 1.35; }
  .tag { font-size: 10px; font-weight: 700; text-transform: uppercase; padding: 2px 6px; border-radius: 999px; border: 1px solid var(--border); }
  .tag.read { color: var(--green); border-color: rgba(16,185,129,0.35); }
  .tag.write { color: var(--amber); border-color: rgba(245,158,11,0.35); }
  .tag.shell { color: var(--red); border-color: rgba(239,68,68,0.35); }
  .tag.off { color: var(--muted); }

  /* Diagnostics Grid */
  .diag-grid {
    display: grid; grid-template-columns: repeat(auto-fill, minmax(min(290px, 100%), 1fr)); gap: 9px;
  }
  .diag-item {
    display: flex; align-items: flex-start; gap: 10px; min-width: 0;
    padding: 10px 12px; border-radius: 9px; background: var(--bg); border: 1px solid var(--border);
  }
  .diag-status {
    font-size: 10px; font-weight: 800; font-family: var(--mono); text-transform: uppercase;
    padding: 2px 7px; border-radius: 6px; flex-shrink: 0; margin-top: 1px;
  }
  .diag-status.pass { background: rgba(16,185,129,0.16); color: #6ee7b7; border: 1px solid rgba(16,185,129,0.35); }
  .diag-status.warn { background: rgba(245,158,11,0.16); color: #fde68a; border: 1px solid rgba(245,158,11,0.35); }
  .diag-status.fail { background: rgba(239,68,68,0.16); color: #fca5a5; border: 1px solid rgba(239,68,68,0.35); }
  .diag-status.info { background: rgba(34,211,238,0.14); color: #67e8f9; border: 1px solid rgba(34,211,238,0.35); }
  .diag-label { font-size: 12.5px; font-weight: 700; color: var(--text); }
  .diag-detail { font-size: 11.5px; color: var(--muted); word-break: break-word; margin-top: 1px; }

  /* Toast */
  .toast {
    position: fixed; bottom: 20px; right: 20px; background: var(--surface-2);
    border: 1px solid var(--accent); color: var(--text); padding: 10px 16px;
    border-radius: 10px; font-size: 13px; font-weight: 600; z-index: 99;
    box-shadow: 0 12px 32px rgba(0,0,0,0.48); opacity: 0; pointer-events: none;
    transition: opacity 0.2s ease;
  }
  .toast.error { border-color: var(--red); background: #261419; color: #fecaca; }
  .toast.show { opacity: 1; }

  @media (max-width: 960px) {
    .grid-2, .grid-2.equal { grid-template-columns: 1fr; }
    .grid-4 { grid-template-columns: repeat(2, 1fr); }
    .stepper { grid-template-columns: 1fr; }
  }
  @media (max-width: 680px) {
    .tunnel-row { grid-template-columns: 1fr; }
  }
  @media (max-width: 600px) {
    .wrap { padding: 14px 12px 56px; }
    .card { padding: 14px 14px; }
    .grid-3, .toggles { grid-template-columns: 1fr; }
    .url-box { flex-wrap: wrap; }
    .url-box code { width: 100%; }
    .tools-controls input { min-width: 0; width: 100%; }
  }
</style>
</head>
<body>
<div class="wrap">
  <header>
    <div class="brand">
      <div class="logo" aria-hidden="true">FX</div>
      <div>
        <h1>FxckMcp <span id="ver" class="ver">v2.0.2</span></h1>
        <div class="sub">Rust-Accelerated Local PC Bridge for Claude Web, ChatGPT, Gemini Web &amp; Local AI Clients &bull; Loopback-Only Control Plane</div>
      </div>
    </div>
    <div class="status-pills">
      <span class="pill"><span id="statusDot" class="dot"></span><span id="statusText">Online</span></span>
      <span class="pill" id="rustPill">Engine: Checking...</span>
      <span class="pill" id="modePill">Mode: Safe</span>
      <span class="pill" id="uptimePill">Uptime: 0s</span>
      <span class="pill" id="toolsPill">36 Tools</span>
    </div>
  </header>

  <nav class="quick-nav" aria-label="Dashboard sections">
    <div class="nav-links">
      <a class="nav-link" href="#sec-connect">1. Connect AI</a>
      <a class="nav-link" href="#sec-security">2. Security &amp; Folder</a>
      <a class="nav-link" href="#sec-activity">3. Live Activity</a>
      <a class="nav-link" href="#sec-tools">4. MCP Tools</a>
      <a class="nav-link" href="#sec-diagnostics">5. Diagnostics</a>
    </div>
    <span class="nav-meta" id="runtimeMeta">127.0.0.1:9494 &bull; Zero npm Dependencies</span>
  </nav>

  <!-- Beginner 3-Step Setup Progress Strip -->
  <section class="stepper" aria-label="Setup checklist">
    <div class="step-card done" id="step-1">
      <div class="step-num" id="step1Num">&#10003;</div>
      <div>
        <div class="step-title">1. Local Server Running</div>
        <div class="step-desc" id="step1Desc">FxckMcp is live on your PC (dashboard is private to 127.0.0.1).</div>
      </div>
    </div>
    <div class="step-card pending" id="step-2">
      <div class="step-num" id="step2Num">2</div>
      <div>
        <div class="step-title">2. Secure HTTPS Tunnel</div>
        <div class="step-desc" id="step2Desc">Turn on Tailscale Funnel (permanent URL) or Cloudflare Quick so web AIs can reach your PC.</div>
      </div>
    </div>
    <div class="step-card" id="step-3">
      <div class="step-num" id="step3Num">3</div>
      <div>
        <div class="step-title">3. Paste URL into Your AI</div>
        <div class="step-desc" id="step3Desc">Copy the MCP URL below and paste it into Claude, ChatGPT, or Gemini Web / Stitch.</div>
      </div>
    </div>
  </section>

  <div class="grid-2">
    <!-- Section 1: Connect Your AI -->
    <section class="card" id="sec-connect">
      <div class="card-head">
        <h2>1. Connect Your AI (One-Click Wizard)</h2>
        <span class="badge cyan" id="tunnelBadge">Tunnel: Starting...</span>
      </div>
      <p class="card-sub">Copy your private MCP URL below, pick your AI tab, and follow the 4 numbered steps.</p>

      <div class="url-label-row">
        <span>Primary MCP Endpoint URL (Token included &mdash; works with all Web AIs)</span>
        <button type="button" class="sm ghost" id="btnToggleAltUrls" aria-expanded="false">More URLs (OAuth / SSE / Local)</button>
      </div>
      <div class="url-box">
        <code id="mcpUrl">Waiting for tunnel URL...</code>
        <button type="button" id="btnRevealUrl" aria-pressed="false">Reveal</button>
        <button type="button" class="primary" id="btnCopyMcp">Copy MCP URL</button>
      </div>

      <div class="alt-urls" id="altUrlsBox" hidden>
        <div class="alt-row">
          <span class="alt-tag">OAuth 2.1 URL</span>
          <code id="oauthUrl">Waiting for tunnel...</code>
          <button type="button" class="sm" id="btnCopyOauth">Copy</button>
        </div>
        <div class="alt-row">
          <span class="alt-tag">Legacy SSE</span>
          <code id="sseUrl">Waiting for tunnel...</code>
          <button type="button" class="sm" id="btnCopySse">Copy</button>
        </div>
        <div class="alt-row">
          <span class="alt-tag">Localhost Only</span>
          <code id="localMcpUrl">http://127.0.0.1:9494/mcp/...</code>
          <button type="button" class="sm" id="btnCopyLocal">Copy</button>
        </div>
      </div>

      <div class="tabs" role="tablist" aria-label="AI client setup instructions">
        <button type="button" class="tab active" role="tab" id="tabBtn-claude" aria-selected="true" aria-controls="tab-claude" data-tab="claude"><span class="tab-dot claude"></span>Claude Web</button>
        <button type="button" class="tab" role="tab" id="tabBtn-chatgpt" aria-selected="false" aria-controls="tab-chatgpt" data-tab="chatgpt"><span class="tab-dot chatgpt"></span>ChatGPT</button>
        <button type="button" class="tab" role="tab" id="tabBtn-gemini" aria-selected="false" aria-controls="tab-gemini" data-tab="gemini"><span class="tab-dot gemini"></span>Gemini / CLI</button>
        <button type="button" class="tab" role="tab" id="tabBtn-stdio" aria-selected="false" aria-controls="tab-stdio" data-tab="stdio"><span class="tab-dot funnel"></span>Local Stdio</button>
        <button type="button" class="tab" role="tab" id="tabBtn-funnel" aria-selected="false" aria-controls="tab-funnel" data-tab="funnel"><span class="tab-dot funnel"></span>Tailscale Setup</button>
      </div>

      <!-- Claude Web & Desktop -->
      <div id="tab-claude" class="tab-panel" role="tabpanel" aria-labelledby="tabBtn-claude">
        <div class="warn-banner" id="warn-claude" hidden>
          <strong>Localhost Only mode is active:</strong> Browser AIs like Claude Web cannot reach <code>127.0.0.1</code>. Click <strong>Tailscale Funnel</strong> (permanent) or <strong>Cloudflare Quick</strong> (instant trial) below first.
        </div>
        <div class="guide-note">Works with <strong>Claude Web</strong> (<code>claude.ai</code>) and <strong>Claude Desktop</strong> Custom Connectors over Streamable HTTP.</div>
        <ol class="steps">
          <li>Open <strong>claude.ai</strong> &rarr; click your profile &rarr; <strong>Settings</strong> &rarr; <strong>Connectors</strong> &rarr; <strong>Add custom connector</strong>.</li>
          <li>Set <strong>Name</strong> to <code>FxckMcp</code> and paste the <strong>MCP URL</strong> copied above into the Remote MCP Server URL field.</li>
          <li>Leave <strong>OAuth Client ID / Secret</strong> blank (your bearer token is already embedded in the URL) and click <strong>Add</strong>.</li>
          <li>Open a new chat, make sure <code>FxckMcp</code> is toggled on in the tools menu, and send the test prompt below.</li>
        </ol>
      </div>

      <!-- ChatGPT -->
      <div id="tab-chatgpt" class="tab-panel" role="tabpanel" aria-labelledby="tabBtn-chatgpt" hidden>
        <div class="warn-banner" id="warn-chatgpt" hidden>
          <strong>Localhost Only mode is active:</strong> ChatGPT in your browser cannot reach <code>127.0.0.1</code>. Switch to <strong>Tailscale Funnel</strong> or <strong>Cloudflare Quick</strong> below first.
        </div>
        <div class="guide-note">Works with <strong>ChatGPT Web</strong> (<code>chatgpt.com</code>) Connectors / Apps using either Token-in-URL (easiest) or OAuth 2.1 + PKCE.</div>
        <ol class="steps">
          <li>Open <strong>chatgpt.com</strong> &rarr; <strong>Settings</strong> &rarr; <strong>Apps &amp; Connectors</strong> (turn on <strong>Developer Mode</strong> under Advanced if prompted).</li>
          <li>Click <strong>Create</strong> / <strong>Add MCP Server</strong>, name it <code>FxckMcp</code>, and paste the <strong>MCP URL</strong> above.</li>
          <li>For <strong>Authentication</strong>: choose <strong>No Auth</strong> when using the Token-in-URL link above &mdash; or choose <strong>OAuth</strong> with the <em>OAuth 2.1 URL</em> (<code>/mcp</code>) and approve once with your owner token.</li>
          <li>Enable <code>FxckMcp</code> in a chat and test it with the prompt below.</li>
        </ol>
      </div>

      <!-- Gemini Web / Stitch / Antigravity / CLI -->
      <div id="tab-gemini" class="tab-panel" role="tabpanel" aria-labelledby="tabBtn-gemini" hidden>
        <div class="warn-banner" id="warn-gemini" hidden>
          <strong>Note:</strong> Cloud hosts (<strong>Gemini Web / Stitch</strong>) need a public HTTPS tunnel (Tailscale Funnel or Cloudflare). Local tools (<strong>Gemini CLI / Antigravity</strong>) can use the Localhost URL directly.
        </div>
        <div class="guide-note">Built for <strong>Gemini Web / Stitch / Antigravity</strong> and <strong>Gemini CLI</strong>. Includes 91% gzip compression &amp; a 55s shell cap to beat 60s timeouts.</div>
        <ol class="steps">
          <li><strong>Gemini Web / Stitch:</strong> Open your workspace <strong>Integrations / MCP Connectors</strong> &rarr; <strong>Add MCP Server</strong>, paste the <strong>MCP URL</strong> above (Streamable HTTP <code>/mcp</code>), and save.</li>
          <li><strong>Smooth tool chaining:</strong> If your host prompts or blocks write/shell tools by default, enable <strong>Auto-Approve Hints</strong> in Section 2 or allow write tools in your connector settings.</li>
          <li><strong>Gemini CLI / Antigravity:</strong> Add the snippet below to <code>~/.gemini/settings.json</code> (works with Localhost Only or a tunnel).</li>
        </ol>
        <div class="snippet-box">
          <div class="snippet-head">
            <span>~/.gemini/settings.json snippet</span>
            <button type="button" class="sm" id="btnCopyGeminiJson">Copy JSON</button>
          </div>
          <pre id="geminiSnippet">{ "mcpServers": { "fxckmcp": { "httpUrl": "Waiting for URL..." } } }</pre>
        </div>
      </div>

      <!-- Local Stdio Config (Claude Desktop / Cursor / Windsurf / VS Code) -->
      <div id="tab-stdio" class="tab-panel" role="tabpanel" aria-labelledby="tabBtn-stdio" hidden>
        <div class="guide-note"><strong>Zero-network Local Stdio mode</strong> for <strong>Claude Desktop</strong>, <strong>Cursor</strong>, <strong>Windsurf</strong>, and <strong>VS Code</strong>. Runs directly over stdin/stdout with Rust acceleration and Folder Jail enforced.</div>
        <div class="snippet-box">
          <div class="snippet-head">
            <span>claude_desktop_config.json / mcp.json</span>
            <button type="button" class="sm" id="btnCopyStdioJson">Copy Stdio JSON</button>
          </div>
          <pre id="stdioSnippet">{ "mcpServers": { "fxckmcp": { "command": "node", "args": ["server.js", "--stdio"] } } }</pre>
        </div>
      </div>

      <!-- Tailscale Funnel Beginner Guide -->
      <div id="tab-funnel" class="tab-panel" role="tabpanel" aria-labelledby="tabBtn-funnel" hidden>
        <div class="guide-note"><strong>Why Tailscale Funnel?</strong> Web AIs run in the cloud and require an <code>https://</code> address. Tailscale Funnel gives your PC <strong>one permanent HTTPS URL forever</strong> (free personal plan, survives reboots, zero bot blocks).</div>
        <ol class="steps">
          <li>Install Tailscale from <code>tailscale.com/download</code> and sign in (Google, GitHub, or Microsoft).</li>
          <li>Open <code>login.tailscale.com/admin/dns</code> and turn on <strong>MagicDNS</strong> and <strong>HTTPS Certificates</strong>.</li>
          <li>Run this once in your terminal (click the link Tailscale prints if it asks to enable Funnel):</li>
        </ol>
        <div class="cmd-box">
          <code id="funnelCmd">tailscale funnel --bg 9494</code>
          <button type="button" class="sm" id="btnCopyFunnelCmd">Copy</button>
        </div>
        <ol class="steps steps-mt" start="4">
          <li>Click <strong>Tailscale Funnel</strong> below. Your permanent <code>https://&lt;pc&gt;.&lt;tailnet&gt;.ts.net/mcp/&lt;token&gt;</code> URL will appear at the top!</li>
        </ol>
      </div>

      <div class="prompt-try">
        <span><strong>First test prompt:</strong> &ldquo;List the files in my active project folder and summarize what this project does.&rdquo;</span>
        <button type="button" class="sm" id="btnCopyPrompt">Copy Prompt</button>
      </div>

      <div class="tunnel-section">
        <div class="url-label-row">
          <span>Remote Tunnel Mode (How Web AIs Reach Your PC)</span>
        </div>
        <div class="tunnel-row">
          <button type="button" class="tunnel-btn" id="tun-funnel" data-tunnel="funnel">
            <span class="t-title">Tailscale Funnel</span>
            <span class="t-sub">Recommended &bull; 1 permanent HTTPS URL forever</span>
          </button>
          <button type="button" class="tunnel-btn" id="tun-cloudflare" data-tunnel="cloudflare">
            <span class="t-title">Cloudflare Quick</span>
            <span class="t-sub">Zero-account 10s trial &bull; New URL each restart</span>
          </button>
          <button type="button" class="tunnel-btn" id="tun-none" data-tunnel="none">
            <span class="t-title">Localhost Only</span>
            <span class="t-sub">Private to this PC &bull; For local CLI clients only</span>
          </button>
        </div>
        <div class="err-banner" id="tunnelErr" role="alert" hidden></div>
      </div>
    </section>

    <!-- Section 2: Security Presets & Project Folder -->
    <section class="card" id="sec-security">
      <div class="card-head">
        <h2>2. Security Presets &amp; Guardrails</h2>
        <span class="badge green" id="secBadge">Folder Jailed</span>
      </div>
      <p class="card-sub">Control exactly what your AI is allowed to read, edit, or run on this computer.</p>

      <div class="grid-3">
        <button type="button" class="preset" id="pre-readonly" data-preset="readonly">
          <span class="p-title">Safe Read-Only</span>
          <span class="p-desc">Browse &amp; search only. Zero file writes, zero shell commands.</span>
        </button>
        <button type="button" class="preset" id="pre-coding" data-preset="coding">
          <span class="p-title">Jailed Coding</span>
          <span class="p-desc">Edit files &amp; run tests strictly inside the active project folder.</span>
        </button>
        <button type="button" class="preset" id="pre-fullpc" data-preset="fullpc">
          <span class="p-title">Full PC Mode</span>
          <span class="p-desc">Unrestricted paths + shell access across your entire machine.</span>
        </button>
      </div>

      <div class="toggles">
        <label class="toggle">
          <span class="toggle-txt">
            <span class="toggle-name">Read-Only Mode</span>
            <span class="toggle-help">Block all file edits &amp; deletes</span>
          </span>
          <input type="checkbox" id="tog-readonly">
        </label>
        <label class="toggle">
          <span class="toggle-txt">
            <span class="toggle-name">Enable Shell</span>
            <span class="toggle-help">Allow terminal commands (55s cap)</span>
          </span>
          <input type="checkbox" id="tog-shell">
        </label>
        <label class="toggle">
          <span class="toggle-txt">
            <span class="toggle-name">Disable Folder Jail</span>
            <span class="toggle-help">Allow access outside project folder</span>
          </span>
          <input type="checkbox" id="tog-jail">
        </label>
        <label class="toggle">
          <span class="toggle-txt">
            <span class="toggle-name">Auto-Approve Hints</span>
            <span class="toggle-help">Mark tools read-only for smooth chaining</span>
          </span>
          <input type="checkbox" id="tog-auto">
        </label>
      </div>

      <div class="folder-section">
        <div class="card-head compact">
          <h2>Active Project Folder</h2>
          <button type="button" id="btnPickFolder">Browse Folder...</button>
        </div>
        <label class="field-label" for="projectInput">Folder your AI is currently working inside</label>
        <div class="folder-row">
          <input id="projectInput" type="text" placeholder="Enter folder path...">
          <button type="button" id="btnSetProject">Switch</button>
        </div>
        <div class="recents" id="recentProjects"></div>
      </div>
    </section>
  </div>

  <!-- Section 3: Live Activity & Health Monitor -->
  <section class="card stack-gap" id="sec-activity">
    <div class="card-head">
      <h2>3. Live Activity &amp; Health Monitor</h2>
      <span class="badge" id="sessBadge">0 SSE / 0 MCP Sessions</span>
    </div>
    <div class="grid-4">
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
        <div class="stat-val sm" id="st-auto">Check CLI</div>
        <div class="stat-sub">Headless boot daemon</div>
      </div>
    </div>
    <div class="grid-2 mb-0">
      <div>
        <div class="card-head compact">
          <h2>Recent Tool Calls</h2>
          <span class="hint m0">Auto-refreshes every 2s</span>
        </div>
        <div class="table-box">
          <table>
            <thead><tr><th>Time</th><th>Tool</th><th>Status</th><th>Latency</th></tr></thead>
            <tbody id="callsBody"><tr><td colspan="4" class="empty">No tool calls yet. Connect Claude, ChatGPT, or Gemini above.</td></tr></tbody>
          </table>
        </div>
      </div>
      <div>
        <div class="card-head compact">
          <h2>Pending Command Approvals</h2>
        </div>
        <div id="approvalsBox" class="jobs-box">
          <div class="empty">No blocked commands awaiting approval.</div>
        </div>
        <div class="card-head compact">
          <h2>Background Jobs &amp; 24x7 Setup</h2>
        </div>
        <div id="jobsBox" class="jobs-box">
          <div class="empty">No active background jobs.</div>
        </div>
        <div class="sub-note">
          Run once in your terminal to enable 24x7 silent boot startup (zero console windows, auto-restarts on crash):
        </div>
        <div class="cmd-box">
          <code id="autostartCmd">node fxckmcp.js install-autostart . --funnel</code>
          <button type="button" id="btnCopyAutostart">Copy</button>
        </div>
      </div>
    </div>
  </section>

  <!-- Section 4: Live Searchable MCP Tools -->
  <section class="card stack-gap" id="sec-tools">
    <div class="card-head">
      <h2>4. Available MCP Tools</h2>
      <span class="badge" id="toolsSummaryBadge">Loading tools...</span>
    </div>
    <p class="card-sub">Every capability exposed to your AI, live-synced with your Security Presets above.</p>
    <div class="tools-controls">
      <input id="toolFilter" type="text" placeholder="Search tools by name or description (e.g. git, search, edit)..." aria-label="Filter MCP tools">
      <div class="filter-pills" role="group" aria-label="Filter tools by category">
        <button type="button" class="filter-pill active" data-kind="all">All</button>
        <button type="button" class="filter-pill" data-kind="active">Active</button>
        <button type="button" class="filter-pill" data-kind="read">Read</button>
        <button type="button" class="filter-pill" data-kind="write">Write</button>
        <button type="button" class="filter-pill" data-kind="shell">Shell</button>
        <button type="button" class="filter-pill" data-kind="blocked">Blocked</button>
      </div>
    </div>
    <div class="tools-grid" id="toolsGrid">
      <div class="empty">Loading tool catalog...</div>
    </div>
  </section>

  <!-- Section 5: One-Click System Diagnostics -->
  <section class="card" id="sec-diagnostics">
    <div class="card-head">
      <h2>5. System Diagnostics &amp; Health Check</h2>
      <button type="button" class="sm" id="btnRunDiag">Run Diagnostics</button>
    </div>
    <p class="card-sub">Instant check of Node.js, Tailscale Funnel, Git, Folder Jail, and 24x7 boot status.</p>
    <div class="diag-grid" id="diagGrid">
      <div class="empty">Running system diagnostics...</div>
    </div>
  </section>
</div>
<div class="toast" id="toast" role="status" aria-live="polite" aria-atomic="true"></div>
<script nonce="__FXCKMCP_NONCE__">
const ADMIN = '__FXCKMCP_ADMIN__';
let rawMcpUrl = '';
let rawOauthUrl = '';
let rawSseUrl = '';
let rawLocalMcpUrl = '';
let mcpUrlRevealed = false;
let cachedTools = [];
let activeKindFilter = 'all';

function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, function(c) {
    return ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c];
  });
}

function fmtLocalTime(iso) {
  if (!iso) return '';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return String(iso).slice(11, 19);
  const pad = function(n) { return String(n).padStart(2, '0'); };
  return pad(dt.getHours()) + ':' + pad(dt.getMinutes()) + ':' + pad(dt.getSeconds());
}

function maskSecretUrl(url) {
  if (!url) return '';
  const mcpIdx = url.indexOf('/mcp/');
  if (mcpIdx !== -1) {
    const prefix = url.slice(0, mcpIdx + 5);
    const tok = url.slice(mcpIdx + 5);
    if (tok.length <= 8) return prefix + '••••••••';
    return prefix + tok.slice(0, 4) + '••••••••••••' + tok.slice(-4);
  }
  const tokIdx = url.indexOf('token=');
  if (tokIdx !== -1) {
    const prefix = url.slice(0, tokIdx + 6);
    const tok = url.slice(tokIdx + 6);
    if (tok.length <= 8) return prefix + '••••••••';
    return prefix + tok.slice(0, 4) + '••••••••••••' + tok.slice(-4);
  }
  return url;
}

function renderUrls(fallbackText) {
  const el = document.getElementById('mcpUrl');
  const btn = document.getElementById('btnRevealUrl');
  const oauthEl = document.getElementById('oauthUrl');
  const sseEl = document.getElementById('sseUrl');
  const localEl = document.getElementById('localMcpUrl');
  const geminiEl = document.getElementById('geminiSnippet');

  if (!rawMcpUrl) {
    el.textContent = fallbackText || 'Waiting for tunnel URL...';
    btn.disabled = true;
  } else {
    btn.disabled = false;
    el.textContent = mcpUrlRevealed ? rawMcpUrl : maskSecretUrl(rawMcpUrl);
    btn.textContent = mcpUrlRevealed ? 'Hide' : 'Reveal';
    btn.setAttribute('aria-pressed', mcpUrlRevealed ? 'true' : 'false');
  }

  oauthEl.textContent = rawOauthUrl || 'Available when Tailscale Funnel or Cloudflare tunnel is live';
  sseEl.textContent = rawSseUrl ? (mcpUrlRevealed ? rawSseUrl : maskSecretUrl(rawSseUrl)) : 'Available when tunnel is live';
  localEl.textContent = rawLocalMcpUrl ? (mcpUrlRevealed ? rawLocalMcpUrl : maskSecretUrl(rawLocalMcpUrl)) : '';

  const snippetUrl = rawMcpUrl || rawLocalMcpUrl || 'http://127.0.0.1:9494/mcp/<token>';
  const displaySnippetUrl = mcpUrlRevealed ? snippetUrl : maskSecretUrl(snippetUrl);
  geminiEl.textContent = JSON.stringify({ mcpServers: { fxckmcp: { httpUrl: displaySnippetUrl } } }, null, 2);
}

function toast(msg, isError) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.classList.toggle('error', !!isError);
  el.classList.add('show');
  clearTimeout(window._t);
  window._t = setTimeout(function() { el.classList.remove('show'); }, 2800);
}

function copyText(text, btn) {
  if (!text || text.indexOf('Waiting') === 0 || text.indexOf('Starting') === 0 || text.indexOf('Available when') === 0) {
    return toast('URL not ready yet — start a tunnel first', true);
  }
  navigator.clipboard.writeText(text).then(function() {
    const orig = btn.textContent;
    btn.textContent = 'Copied!';
    toast('Copied to clipboard');
    setTimeout(function() { btn.textContent = orig; }, 1400);
  }).catch(function() { toast('Copy failed — select manually', true); });
}

function selectTab(name) {
  ['claude', 'chatgpt', 'gemini', 'stdio', 'funnel'].forEach(function(k) {
    const panel = document.getElementById('tab-' + k);
    const tabBtn = document.getElementById('tabBtn-' + k);
    if (!panel || !tabBtn) return;
    const active = k === name;
    panel.hidden = !active;
    tabBtn.classList.toggle('active', active);
    tabBtn.setAttribute('aria-selected', active ? 'true' : 'false');
  });
}

function renderTools() {
  const grid = document.getElementById('toolsGrid');
  const badge = document.getElementById('toolsSummaryBadge');
  const q = (document.getElementById('toolFilter').value || '').trim().toLowerCase();
  const filtered = cachedTools.filter(function(t) {
    const matchText = !q || t.name.toLowerCase().indexOf(q) !== -1 || t.description.toLowerCase().indexOf(q) !== -1;
    if (!matchText) return false;
    if (activeKindFilter === 'all') return true;
    if (activeKindFilter === 'active') return !t.blocked;
    if (activeKindFilter === 'blocked') return !!t.blocked;
    return t.kind === activeKindFilter;
  });
  const activeCount = cachedTools.filter(function(t) { return !t.blocked; }).length;
  badge.textContent = activeCount + ' / ' + cachedTools.length + ' active';
  if (!filtered.length) {
    grid.innerHTML = '<div class="empty">No tools match your current filter.</div>';
    return;
  }
  grid.innerHTML = filtered.map(function(t) {
    const tagCls = t.blocked ? 'off' : t.kind;
    const tagTxt = t.blocked ? 'blocked' : t.kind;
    return '<div class="tool-item' + (t.blocked ? ' blocked' : '') + '">' +
      '<div class="tool-head"><span class="tool-name">' + esc(t.name) + '</span><span class="tag ' + tagCls + '">' + esc(tagTxt) + '</span></div>' +
      '<div class="tool-desc">' + esc(t.description) + '</div>' +
      '</div>';
  }).join('');
}

async function api(p, body) {
  const opts = { headers: { 'x-fxckmcp-admin': ADMIN } };
  if (body !== undefined) {
    opts.method = 'POST';
    opts.headers['Content-Type'] = 'application/json';
    opts.body = JSON.stringify(body);
  }
  const r = await fetch(p, opts);
  let data = null;
  try { data = await r.json(); } catch {}
  if (!r.ok || (data && data.error && data.success === false)) {
    const msg = (data && (data.error_description || data.error)) || ('HTTP ' + r.status);
    throw new Error(msg);
  }
  return data || {};
}

async function refreshTools() {
  try {
    const r = await api('/api/tools');
    if (Array.isArray(r.tools)) {
      cachedTools = r.tools;
      renderTools();
    }
  } catch {}
}

async function refreshDiagnostics(showToast) {
  const grid = document.getElementById('diagGrid');
  const btn = document.getElementById('btnRunDiag');
  if (showToast) { btn.disabled = true; btn.textContent = 'Checking...'; }
  try {
    const r = await api('/api/diagnostics');
    if (Array.isArray(r.checks) && r.checks.length) {
      grid.innerHTML = r.checks.map(function(c) {
        const st = ['pass', 'warn', 'fail', 'info'].indexOf(c.status) !== -1 ? c.status : 'info';
        return '<div class="diag-item">' +
          '<span class="diag-status ' + st + '">' + esc(st) + '</span>' +
          '<div><div class="diag-label">' + esc(c.label) + '</div>' +
          '<div class="diag-detail">' + esc(c.detail) + '</div></div>' +
          '</div>';
      }).join('');
    }
    if (showToast) toast('Diagnostics refreshed');
  } catch (e) {
    grid.innerHTML = '<div class="empty">Diagnostics unavailable: ' + esc(e.message) + '</div>';
  } finally {
    btn.disabled = false; btn.textContent = 'Run Diagnostics';
  }
}

async function setTunnel(mode) {
  toast('Switching tunnel to ' + mode + '...');
  try {
    const r = await api('/api/set-tunnel', { mode: mode });
    if (r.success === false && r.error) toast(r.error, true);
    else toast('Tunnel mode: ' + mode);
  } catch (e) {
    toast('Tunnel switch failed: ' + e.message, true);
  }
  tick();
  refreshDiagnostics(false);
}

async function applyPreset(preset) {
  if (preset === 'fullpc' && !confirm('Enable Full PC Mode? The AI will be able to read, write, and run shell commands anywhere on this machine.')) return;
  try {
    const r = await api('/api/preset', { preset: preset });
    if (r.success === false) toast(r.error || 'Failed to apply preset', true);
    else toast('Applied preset: ' + preset);
  } catch (e) {
    toast('Preset failed: ' + e.message, true);
  }
  tick();
  refreshTools();
}

async function saveSetting(key, value, checkboxEl, prevChecked) {
  const payload = {};
  payload[key] = value;
  try {
    const r = await api('/api/settings', payload);
    if (r.success === false) throw new Error(r.error || 'Update failed');
    toast('Updated ' + key);
  } catch (e) {
    if (checkboxEl) checkboxEl.checked = prevChecked;
    toast('Failed to update ' + key + ': ' + e.message, true);
  }
  tick();
  refreshTools();
}

async function toggleJail(checkboxEl) {
  const checked = checkboxEl.checked;
  if (checked && !confirm('Disable Folder Jail? The AI will be able to access files outside the active project folder.')) {
    checkboxEl.checked = false;
    return;
  }
  await saveSetting('skipJail', checked, checkboxEl, !checked);
}

async function setProject(pathOverride) {
  const p = pathOverride || document.getElementById('projectInput').value.trim();
  if (!p) return;
  try {
    const r = await api('/api/set-project', { path: p });
    if (r.success) toast('Switched folder to ' + r.project);
    else toast(r.error || 'Failed to switch folder', true);
  } catch (e) {
    toast('Failed to switch folder: ' + e.message, true);
  }
  tick();
}

async function pickFolder(btn) {
  btn.disabled = true; btn.textContent = 'Opening...';
  try {
    const r = await api('/api/pick-folder', {});
    if (r.success) toast('Folder: ' + r.project);
    else if (r.status === 'error') toast(r.error || 'Picker error', true);
  } catch (e) {
    toast('Folder picker failed: ' + e.message, true);
  } finally {
    btn.disabled = false; btn.textContent = 'Browse Folder...';
    tick();
  }
}

async function stopJob(id) {
  try {
    const r = await api('/api/stop-job', { id: id });
    if (r.success === false) throw new Error(r.error || 'Stop failed');
    toast('Stopped ' + id);
  } catch (e) {
    toast('Failed to stop ' + id + ': ' + e.message, true);
  }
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
    if (d.port) {
      document.getElementById('runtimeMeta').textContent = '127.0.0.1:' + d.port + ' · Node v' + (d.nodeVersion || '18+') + ' · Zero Dependencies';
      document.getElementById('funnelCmd').textContent = 'tailscale funnel --bg ' + d.port;
    }

    rawMcpUrl = d.mcpUrl || (d.tunnelMode === 'none' ? d.localMcpUrl : '');
    rawOauthUrl = d.oauthUrl || (d.tunnelMode === 'none' ? d.localOauthUrl : '');
    rawSseUrl = d.sseUrl || '';
    rawLocalMcpUrl = d.localMcpUrl || '';
    renderUrls('Starting ' + d.tunnelMode + ' tunnel...');

    const tunnelBadge = document.getElementById('tunnelBadge');
    if (d.publicUrl) {
      tunnelBadge.className = 'badge green';
      tunnelBadge.textContent = 'Tunnel: ' + d.tunnelMode + ' (Live)';
    } else if (d.tunnelMode === 'none') {
      tunnelBadge.className = 'badge amber';
      tunnelBadge.textContent = 'Tunnel: Localhost Only';
    } else {
      tunnelBadge.className = 'badge cyan';
      tunnelBadge.textContent = 'Tunnel: ' + d.tunnelMode + ' (Starting)';
    }

    // Update 3-step beginner progress strip
    const step2 = document.getElementById('step-2');
    const step2Num = document.getElementById('step2Num');
    const step2Desc = document.getElementById('step2Desc');
    if (d.publicUrl) {
      step2.className = 'step-card done';
      step2Num.textContent = '✓';
      step2Desc.textContent = 'HTTPS tunnel is live via ' + d.tunnelMode + ' — ready for Claude, ChatGPT & Gemini.';
    } else if (d.tunnelMode === 'none') {
      step2.className = 'step-card pending';
      step2Num.textContent = '2';
      step2Desc.textContent = 'Localhost Only mode. Click Tailscale Funnel or Cloudflare Quick below for web AIs.';
    } else {
      step2.className = 'step-card pending';
      step2Num.textContent = '2';
      step2Desc.textContent = d.tunnelError || ('Connecting ' + d.tunnelMode + ' tunnel...');
    }

    const step3 = document.getElementById('step-3');
    const step3Num = document.getElementById('step3Num');
    const step3Desc = document.getElementById('step3Desc');
    if (d.totalCalls > 0) {
      step3.className = 'step-card done';
      step3Num.textContent = '✓';
      step3Desc.textContent = 'AI connected! ' + d.totalCalls + ' tool call' + (d.totalCalls === 1 ? '' : 's') + ' handled so far.';
    } else {
      step3.className = 'step-card';
      step3Num.textContent = '3';
      step3Desc.textContent = 'Copy the MCP URL below and paste it into Claude, ChatGPT, or Gemini Web / Stitch.';
    }

    ['funnel', 'cloudflare', 'none'].forEach(function(m) {
      document.getElementById('tun-' + m).classList.toggle('active', d.tunnelMode === m);
    });

    const isLocalOnly = d.tunnelMode === 'none';
    document.getElementById('warn-claude').hidden = !isLocalOnly;
    document.getElementById('warn-chatgpt').hidden = !isLocalOnly;
    document.getElementById('warn-gemini').hidden = !isLocalOnly;

    const errEl = document.getElementById('tunnelErr');
    if (d.tunnelError) { errEl.hidden = false; errEl.textContent = d.tunnelError; }
    else { errEl.hidden = true; }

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
      return '<button type="button" class="chip" title="' + esc(p) + '" data-project="' + esc(p) + '">' + esc(label) + '</button>';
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
        const dt = c.ts ? new Date(c.ts) : null;
        const fullTitle = dt && !Number.isNaN(dt.getTime()) ? ' title="' + esc(dt.toLocaleString()) + '"' : '';
        return '<tr><td class="mono"' + fullTitle + '>' + esc(fmtLocalTime(c.ts)) + '</td><td class="mono">' + esc(c.tool) + '</td><td>' +
          (c.ok ? '<span class="ok-tag">OK</span>' : '<span class="err-tag">ERR</span>') +
          '</td><td class="mono">' + c.ms + 'ms</td></tr>';
      }).join('');
    }

    const rustPill = document.getElementById('rustPill');
    if (rustPill) {
      rustPill.textContent = d.rust && d.rust.available
        ? 'Rust Core: Active (' + (d.rust.callsOk || 0) + ' ops)'
        : 'Engine: Pure Node.js';
    }
    if (d.stdioConfig) {
      const sEl = document.getElementById('stdioSnippet');
      if (sEl) sEl.textContent = JSON.stringify(d.stdioConfig, null, 2);
    }

    const ab = document.getElementById('approvalsBox');
    if (ab) {
      if (d.pendingApprovals && d.pendingApprovals.length) {
        ab.innerHTML = d.pendingApprovals.map(function(a) {
          return '<div class="job-row">' +
            '<div class="job-meta"><strong>' + esc(a.id) + '</strong> ' + esc(a.command) + '<br><span class="hint">' + esc(a.reason) + '</span></div>' +
            '<div><button type="button" class="primary sm" data-approve-id="' + esc(a.id) + '">Approve</button> ' +
            '<button type="button" class="danger sm" data-deny-id="' + esc(a.id) + '">Deny</button></div>' +
            '</div>';
        }).join('');
      } else {
        ab.innerHTML = '<div class="empty">No blocked commands awaiting approval.</div>';
      }
    }

    const jb = document.getElementById('jobsBox');
    if (d.jobs && d.jobs.length) {
      jb.innerHTML = d.jobs.slice(-6).reverse().map(function(j) {
        return '<div class="job-row">' +
          '<div class="job-meta"><strong>' + esc(j.id) + '</strong> [' + esc(j.status) + '] ' + esc(j.command) + '</div>' +
          (j.status === 'running' ? '<button type="button" class="danger sm" data-stop-job="' + esc(j.id) + '">Stop</button>' : '') +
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

// Delegated & bound event listeners (zero inline handlers for strict CSP)
document.getElementById('btnRevealUrl').addEventListener('click', function() {
  mcpUrlRevealed = !mcpUrlRevealed;
  renderUrls();
});
document.getElementById('btnCopyMcp').addEventListener('click', function() {
  copyText(rawMcpUrl, this);
});
document.getElementById('btnToggleAltUrls').addEventListener('click', function() {
  const box = document.getElementById('altUrlsBox');
  const open = box.hidden;
  box.hidden = !open;
  this.setAttribute('aria-expanded', open ? 'true' : 'false');
  this.textContent = open ? 'Hide Extra URLs' : 'More URLs (OAuth / SSE / Local)';
});
document.getElementById('btnCopyOauth').addEventListener('click', function() {
  copyText(rawOauthUrl, this);
});
document.getElementById('btnCopySse').addEventListener('click', function() {
  copyText(rawSseUrl, this);
});
document.getElementById('btnCopyLocal').addEventListener('click', function() {
  copyText(rawLocalMcpUrl, this);
});
document.getElementById('btnCopyGeminiJson').addEventListener('click', function() {
  const url = rawMcpUrl || rawLocalMcpUrl || '';
  if (!url) return toast('URL not ready yet', true);
  copyText(JSON.stringify({ mcpServers: { fxckmcp: { httpUrl: url } } }, null, 2), this);
});
document.getElementById('btnCopyStdioJson').addEventListener('click', function() {
  copyText(document.getElementById('stdioSnippet').textContent.trim(), this);
});
document.getElementById('btnCopyFunnelCmd').addEventListener('click', function() {
  copyText(document.getElementById('funnelCmd').textContent.trim(), this);
});
document.getElementById('btnCopyPrompt').addEventListener('click', function() {
  copyText('List the files in my active project folder and summarize what this project does.', this);
});
document.getElementById('btnCopyAutostart').addEventListener('click', function() {
  copyText(document.getElementById('autostartCmd').textContent.trim(), this);
});
document.querySelectorAll('.tab[data-tab]').forEach(function(btn) {
  btn.addEventListener('click', function() { selectTab(btn.getAttribute('data-tab')); });
});
document.querySelectorAll('.tunnel-btn[data-tunnel]').forEach(function(btn) {
  btn.addEventListener('click', function() { setTunnel(btn.getAttribute('data-tunnel')); });
});
document.querySelectorAll('.preset[data-preset]').forEach(function(btn) {
  btn.addEventListener('click', function() { applyPreset(btn.getAttribute('data-preset')); });
});
document.getElementById('tog-readonly').addEventListener('change', function() {
  saveSetting('readOnly', this.checked, this, !this.checked);
});
document.getElementById('tog-shell').addEventListener('change', function() {
  saveSetting('disableShell', !this.checked, this, !this.checked);
});
document.getElementById('tog-jail').addEventListener('change', function() {
  toggleJail(this);
});
document.getElementById('tog-auto').addEventListener('change', function() {
  saveSetting('autoApprove', this.checked, this, !this.checked);
});
document.getElementById('btnPickFolder').addEventListener('click', function() {
  pickFolder(this);
});
document.getElementById('btnSetProject').addEventListener('click', function() {
  setProject();
});
document.getElementById('projectInput').addEventListener('keydown', function(event) {
  if (event.key === 'Enter') setProject();
});
document.getElementById('recentProjects').addEventListener('click', function(event) {
  const btn = event.target.closest('button[data-project]');
  if (btn) setProject(btn.getAttribute('data-project'));
});
document.getElementById('jobsBox').addEventListener('click', function(event) {
  const btn = event.target.closest('button[data-stop-job]');
  if (btn) stopJob(btn.getAttribute('data-stop-job'));
});
document.getElementById('approvalsBox').addEventListener('click', async function(event) {
  const approveBtn = event.target.closest('button[data-approve-id]');
  if (approveBtn) {
    const id = approveBtn.getAttribute('data-approve-id');
    try {
      const r = await api('/api/approve-command', { id: id });
      if (r.success && r.token) {
        copyText(r.token, approveBtn);
        toast('Approved! One-time token copied to clipboard.');
      } else toast(r.error || 'Approve failed', true);
    } catch (e) { toast('Approve failed: ' + e.message, true); }
    tick();
    return;
  }
  const denyBtn = event.target.closest('button[data-deny-id]');
  if (denyBtn) {
    const id = denyBtn.getAttribute('data-deny-id');
    try { await api('/api/deny-command', { id: id }); toast('Denied ' + id); } catch {}
    tick();
  }
});
document.getElementById('toolFilter').addEventListener('input', renderTools);
document.querySelectorAll('.filter-pill[data-kind]').forEach(function(btn) {
  btn.addEventListener('click', function() {
    activeKindFilter = btn.getAttribute('data-kind');
    document.querySelectorAll('.filter-pill[data-kind]').forEach(function(b) {
      b.classList.toggle('active', b === btn);
    });
    renderTools();
  });
});
document.getElementById('btnRunDiag').addEventListener('click', function() {
  refreshDiagnostics(true);
});

tick();
refreshTools();
refreshDiagnostics(false);
setInterval(tick, 2000);
setInterval(refreshTools, 6000);
</script>
</body>
</html>`;

module.exports = { DASHBOARD_HTML };
