#!/usr/bin/env node
/*
 * FxckMcp — Server
 *
 * A zero-dependency, hardened MCP server that gives Claude Web, ChatGPT, and
 * Gemini Web safe, controlled access to your local PC — plus a dark-mode
 * loopback web dashboard.
 *
 * Routes:
 *   POST /mcp              Streamable HTTP JSON-RPC 2.0 (initialize, tools/list, tools/call, ping)
 *   GET  /mcp              JSON status probe or SSE stream (when Accept: text/event-stream)
 *   DELETE /mcp            Close Streamable HTTP session
 *   GET  /sse              Legacy MCP SSE transport (endpoint event -> /messages)
 *   POST /messages         Legacy MCP SSE transport messages
 *   POST /call             { name, arguments } convenience tool call
 *   GET  /health           Loopback-only unauthenticated health check (for watchdogs)
 *   GET  /                 Loopback-only web dashboard
 *   GET/POST /api/*        Loopback-only dashboard control plane (x-fxckmcp-admin)
 *   /.well-known/*, /oauth/*  OAuth 2.1 + PKCE dynamic client registration & token flow
 *
 * Auth: Authorization: Bearer <token>, x-fxckmcp-token header, ?token=, or /mcp/<token>.
 * Binds 127.0.0.1 only; remote access goes through Tailscale Funnel or Cloudflare Tunnel.
 */
'use strict';

const http = require('http');
const https = require('https');
const fs = require('fs');
const path = require('path');
const { spawn, spawnSync, execFile } = require('child_process');
const os = require('os');
const crypto = require('crypto');
const dns = require('dns');
const net = require('net');
const zlib = require('zlib');
const { DASHBOARD_HTML } = require('./dashboard');

let VERSION = '1.0.0';
try {
  VERSION = JSON.parse(fs.readFileSync(path.join(__dirname, 'package.json'), 'utf8')).version || VERSION;
} catch {}

// ---------------------------------------------------------------------------
// Rotating file logger & global crash protection
// ---------------------------------------------------------------------------
const LOG_DIR = process.env.FXCKMCP_LOG_DIR || path.join(__dirname, 'logs');
const LOG_FILE = path.join(LOG_DIR, 'server.log');
function logEvent(level, msg) {
  try {
    fs.mkdirSync(LOG_DIR, { recursive: true });
    try {
      if (fs.existsSync(LOG_FILE) && fs.statSync(LOG_FILE).size > 512 * 1024) {
        const prev = LOG_FILE + '.1';
        try { fs.unlinkSync(prev); } catch {}
        fs.renameSync(LOG_FILE, prev);
      }
    } catch {}
    fs.appendFileSync(LOG_FILE, `${new Date().toISOString()} [${level}] ${msg}\n`, 'utf8');
  } catch {}
}
process.on('uncaughtException', (err) => {
  logEvent('FATAL_CAUGHT', `uncaughtException: ${err && err.stack ? err.stack : err}`);
});
process.on('unhandledRejection', (reason) => {
  logEvent('WARN', `unhandledRejection: ${reason && reason.stack ? reason.stack : reason}`);
});

// ---------------------------------------------------------------------------
// Config
// ---------------------------------------------------------------------------
const args = process.argv.slice(2);
function argValue(name, fallback) {
  const i = args.indexOf(name);
  return i >= 0 && args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : fallback;
}
const fxckMcpHome = process.env.FXCKMCP_HOME || path.join(os.homedir(), '.fxckmcp');
const PORT = Number(process.env.FXCKMCP_PORT || argValue('--port', '9494'));
let TOKEN = process.env.FXCKMCP_TOKEN || argValue('--token', '');

// Fail closed: never run unauthenticated.
if (!TOKEN) {
  const tokenFile = path.join(fxckMcpHome, 'token');
  try { TOKEN = fs.readFileSync(tokenFile, 'utf8').trim(); } catch {}
  if (!TOKEN) {
    TOKEN = crypto.randomBytes(24).toString('hex');
    try {
      fs.mkdirSync(path.dirname(tokenFile), { recursive: true, mode: 0o700 });
      fs.writeFileSync(tokenFile, TOKEN + '\n', { mode: 0o600 });
    } catch {}
  }
}

const ADMIN_SECRET = crypto.randomBytes(32).toString('hex');
function sha256hex(s) { return crypto.createHash('sha256').update(String(s)).digest('hex'); }
function safeEqual(a, b) {
  const ba = Buffer.from(String(a || ''));
  const bb = Buffer.from(String(b || ''));
  return ba.length === bb.length && ba.length > 0 && crypto.timingSafeEqual(ba, bb);
}

// Security toggles (safe by default: shell OFF, folder jail ON, auto-approve OFF, read-only OFF unless set)
let DISABLE_SHELL = !args.includes('--enable-shell') && process.env.FXCKMCP_ENABLE_SHELL !== '1';
let READ_ONLY = args.includes('--read-only') || process.env.FXCKMCP_READ_ONLY === '1';
let SKIP_JAIL = args.includes('--dangerously-skip-jail') || process.env.FXCKMCP_SKIP_JAIL === '1';
let AUTO_APPROVE = (args.includes('--auto-approve') || process.env.FXCKMCP_AUTO_APPROVE === '1') && !args.includes('--no-auto-approve') && process.env.FXCKMCP_AUTO_APPROVE !== '0';

const positionalProject = args.find((a, idx) => {
  if (a.startsWith('--')) return false;
  const prev = idx > 0 ? args[idx - 1] : '';
  return prev !== '--port' && prev !== '--token';
});
let projectRoot = path.resolve(process.env.FXCKMCP_PROJECT || positionalProject || process.cwd());
let publicUrl = (process.env.FXCKMCP_PUBLIC_URL || '').replace(/\/+$/, '');

// ---------------------------------------------------------------------------
// Tunnel manager — Cloudflare quick tunnel or Tailscale Funnel
// ---------------------------------------------------------------------------
const configFile = path.join(fxckMcpHome, 'config.json');
function loadConfig() { try { return JSON.parse(fs.readFileSync(configFile, 'utf8')); } catch { return {}; } }
function saveConfig(patch) {
  try {
    fs.mkdirSync(fxckMcpHome, { recursive: true });
    fs.writeFileSync(configFile, JSON.stringify({ ...loadConfig(), ...patch }, null, 2) + '\n');
  } catch {}
}

let tunnelMode = process.env.FXCKMCP_TUNNEL || loadConfig().tunnel || 'cloudflare';
if (!['cloudflare', 'funnel', 'none'].includes(tunnelMode)) tunnelMode = 'cloudflare';
if (!publicUrl && tunnelMode === 'funnel' && loadConfig().publicUrl) {
  publicUrl = String(loadConfig().publicUrl).replace(/\/+$/, '');
}
let tunnelProc = null;
let tunnelError = '';

function cloudflaredPath() {
  return path.join(fxckMcpHome, 'bin', process.platform === 'win32' ? 'cloudflared.exe' : 'cloudflared');
}
function ensureCloudflared() {
  const bin = cloudflaredPath();
  if (fs.existsSync(bin)) return Promise.resolve(bin);
  const base = 'https://github.com/cloudflare/cloudflared/releases/latest/download/';
  const name = process.platform === 'win32' ? 'cloudflared-windows-amd64.exe'
    : process.platform === 'darwin' ? (process.arch === 'arm64' ? 'cloudflared-darwin-arm64.tgz' : 'cloudflared-darwin-amd64.tgz')
    : (process.arch === 'arm64' ? 'cloudflared-linux-arm64' : 'cloudflared-linux-amd64');
  fs.mkdirSync(path.dirname(bin), { recursive: true });
  const tmp = bin + '.tmp';
  return new Promise((resolve, reject) => {
    const get = (url) => https.get(url, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) return get(res.headers.location);
      if (res.statusCode !== 200) return reject(new Error('cloudflared download failed: HTTP ' + res.statusCode));
      const out = fs.createWriteStream(tmp);
      res.pipe(out);
      out.on('finish', () => {
        try {
          if (name.endsWith('.tgz')) {
            const dir = path.dirname(bin);
            const r = spawnSync('tar', ['-xzf', tmp, '-C', dir], { stdio: 'ignore' });
            if (r.status !== 0) return reject(new Error('cloudflared extract failed'));
            const extracted = path.join(dir, 'cloudflared');
            if (extracted !== bin && fs.existsSync(extracted)) fs.renameSync(extracted, bin);
            try { fs.unlinkSync(tmp); } catch {}
          } else {
            fs.renameSync(tmp, bin);
          }
          if (process.platform !== 'win32') fs.chmodSync(bin, 0o755);
          resolve(bin);
        } catch (e) { reject(e); }
      });
      out.on('error', reject);
    }).on('error', reject);
    get(base + name);
  });
}

function stopTunnel() {
  if (tunnelProc) { try { tunnelProc.kill(); } catch {} tunnelProc = null; }
  publicUrl = '';
}

async function startTunnel(mode) {
  tunnelError = '';
  if (mode === 'none') { tunnelMode = 'none'; return; }
  if (mode === 'funnel') {
    try { spawnSync('tailscale', ['funnel', '--bg', String(PORT)], { stdio: 'ignore', timeout: 20000 }); } catch {}
    let dnsName = '';
    try {
      const st = spawnSync('tailscale', ['status', '--json'], { encoding: 'utf8', timeout: 15000 });
      dnsName = JSON.parse(st.stdout || '{}').Self?.DNSName?.replace(/\.$/, '') || '';
    } catch {}
    dnsName = dnsName || process.env.FXCKMCP_FUNNEL_HOST || '';
    if (!dnsName) {
      tunnelError = 'Tailscale not found or not signed in. Install: https://tailscale.com/download';
      tunnelMode = 'funnel';
      return;
    }
    tunnelMode = 'funnel';
    publicUrl = 'https://' + dnsName;
    saveConfig({ tunnel: 'funnel', publicUrl });
    logEvent('INFO', `Funnel active: ${publicUrl} -> 127.0.0.1:${PORT}`);
    console.log(`MCP URL:   ${publicUrl}/mcp/${TOKEN}`);
    return;
  }
  tunnelMode = 'cloudflare';
  const bin = await ensureCloudflared();
  tunnelProc = spawn(bin, ['tunnel', '--url', `http://127.0.0.1:${PORT}`], { stdio: ['ignore', 'pipe', 'pipe'] });
  const onData = (d) => {
    const m = String(d).match(/https:\/\/(?!api\.)[a-z0-9-]+\.trycloudflare\.com/);
    if (m && !publicUrl) {
      publicUrl = m[0];
      console.log(`MCP URL:   ${publicUrl}/mcp/${TOKEN}`);
    }
  };
  tunnelProc.stdout.on('data', onData);
  tunnelProc.stderr.on('data', onData);
  tunnelProc.on('exit', () => {
    tunnelProc = null;
    if (!publicUrl) tunnelError = 'Cloudflare tunnel failed to start (check internet connection)';
  });
}

async function setTunnel(mode) {
  if (!['cloudflare', 'funnel', 'none'].includes(mode)) throw new Error('Unknown tunnel mode: ' + mode);
  stopTunnel();
  saveConfig({ tunnel: mode });
  await startTunnel(mode);
}

const startedAt = Date.now();
const recentFile = path.join(fxckMcpHome, 'recent-projects.json');
function loadRecents() {
  try {
    const list = JSON.parse(fs.readFileSync(recentFile, 'utf8'));
    return Array.isArray(list) ? list.filter(x => typeof x === 'string') : [];
  } catch { return []; }
}
function saveRecents() {
  try {
    fs.mkdirSync(path.dirname(recentFile), { recursive: true });
    fs.writeFileSync(recentFile, JSON.stringify(recentProjects.slice(0, 10), null, 2));
  } catch {}
}
const recentProjects = [...new Set([projectRoot, ...loadRecents()])].slice(0, 10);

function isAutostartInstalled() {
  try {
    if (process.platform === 'win32') {
      const startup = path.join(process.env.APPDATA || '', 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Startup', 'FxckMcp.vbs');
      return fs.existsSync(startup);
    }
    if (process.platform === 'darwin') {
      return fs.existsSync(path.join(os.homedir(), 'Library', 'LaunchAgents', 'com.fxckmcp.agent.plist'));
    }
    return fs.existsSync(path.join(os.homedir(), '.config', 'systemd', 'user', 'fxckmcp.service'));
  } catch { return false; }
}

// ---------------------------------------------------------------------------
// Live telemetry & gzip savings
// ---------------------------------------------------------------------------
let totalCalls = 0;
let totalErrors = 0;
let gzipResponses = 0;
let gzipRawBytes = 0;
let gzipWireBytes = 0;
const recentCalls = []; // { ts, tool, ok, ms }
const callTimestamps = []; // epoch ms for requests/min
const latencySamples = []; // last 200 tool call durations in ms

function recordCall(tool, ok, ms) {
  totalCalls++;
  if (!ok) totalErrors++;
  const now = Date.now();
  callTimestamps.push(now);
  while (callTimestamps.length && callTimestamps[0] < now - 60000) callTimestamps.shift();
  latencySamples.push(ms);
  if (latencySamples.length > 200) latencySamples.shift();
  recentCalls.unshift({ ts: new Date(now).toISOString(), tool, ok, ms });
  if (recentCalls.length > 100) recentCalls.length = 100;
}

function percentile(arr, p) {
  if (!arr.length) return 0;
  const sorted = [...arr].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length));
  return sorted[idx];
}

function getMetrics() {
  const now = Date.now();
  while (callTimestamps.length && callTimestamps[0] < now - 60000) callTimestamps.shift();
  const saved = Math.max(0, gzipRawBytes - gzipWireBytes);
  const pct = gzipRawBytes > 0 ? Math.round((saved / gzipRawBytes) * 100) : 0;
  return {
    requestsLastMin: callTimestamps.length,
    p50Ms: percentile(latencySamples, 50),
    p95Ms: percentile(latencySamples, 95),
    gzipResponses,
    gzipRawBytes,
    gzipWireBytes,
    gzipSavedBytes: saved,
    gzipSavingsPct: pct
  };
}

// ---------------------------------------------------------------------------
// Path jail (cross-platform + symlink + null-byte hardened)
// ---------------------------------------------------------------------------
function realpathOrAncestor(abs) {
  let cur = abs;
  for (;;) {
    try { return fs.realpathSync(cur); } catch {}
    const parent = path.dirname(cur);
    if (parent === cur) return cur;
    cur = parent;
  }
}
function realpathPreservingTail(abs) {
  let cur = path.resolve(abs);
  const tail = [];
  for (;;) {
    try {
      const resolved = fs.realpathSync(cur);
      return tail.length ? path.join(resolved, ...tail.reverse()) : resolved;
    } catch {}
    const parent = path.dirname(cur);
    if (parent === cur) return tail.length ? path.join(cur, ...tail.reverse()) : cur;
    tail.push(path.basename(cur));
    cur = parent;
  }
}
function isOutsideRoot(root, candidate) {
  const caseInsensitive = process.platform === 'win32' || process.platform === 'darwin';
  const rNorm = caseInsensitive ? root.toLowerCase() : root;
  const cNorm = caseInsensitive ? candidate.toLowerCase() : candidate;
  const rel = path.relative(rNorm, cNorm);
  return rel.startsWith('..') || path.isAbsolute(rel);
}
function resolveInProject(p) {
  const raw = String(p || '.');
  if (raw.includes('\0')) throw new Error('Invalid path: contains null byte');
  const logicalRoot = path.resolve(projectRoot);
  if (SKIP_JAIL) return path.resolve(logicalRoot, raw);
  const root = realpathOrAncestor(logicalRoot);
  let abs;
  if (path.isAbsolute(raw)) {
    const resolvedRaw = path.resolve(raw);
    if (!isOutsideRoot(logicalRoot, resolvedRaw)) {
      const rel = path.relative(logicalRoot, resolvedRaw);
      abs = path.resolve(root, rel);
    } else {
      abs = resolvedRaw;
    }
  } else {
    abs = path.resolve(root, raw);
  }
  if (isOutsideRoot(root, abs)) {
    throw new Error(`Path escapes project folder: ${p}`);
  }
  const real = realpathPreservingTail(abs);
  if (isOutsideRoot(root, real)) {
    throw new Error(`Path escapes project folder via symlink: ${p}`);
  }
  return abs;
}
function assertNotGitInternal(abs) {
  if (!DISABLE_SHELL) return;
  const resolved = realpathPreservingTail(abs);
  const segments = resolved.split(/[\\/]+/).filter(Boolean).map((s) => s.replace(/[. ]+$/, '').toLowerCase());
  if (segments.some((s) => s === '.git' || s === '.gitmodules' || s === '.gitattributes')) {
    throw new Error('Writing git internals is blocked while shell is disabled');
  }
}
function relOf(abs) {
  const canonicalRoot = realpathOrAncestor(projectRoot);
  let r = path.relative(canonicalRoot, abs);
  if (r.startsWith('..') || path.isAbsolute(r)) {
    r = path.relative(projectRoot, abs);
  }
  if (r.startsWith('..') || path.isAbsolute(r)) return abs.split(path.sep).join('/');
  return r === '' ? '.' : r.split(path.sep).join('/');
}

// ---------------------------------------------------------------------------
// Background jobs & shell execution
// ---------------------------------------------------------------------------
const jobs = new Map();
const MAX_COMPLETED_JOBS = 100;
let jobSeq = 0;

function pruneJobs() {
  let completed = 0;
  for (const job of jobs.values()) {
    if (job.status !== 'running') completed++;
  }
  if (completed <= MAX_COMPLETED_JOBS) return;
  let toRemove = completed - MAX_COMPLETED_JOBS;
  for (const [id, job] of jobs) {
    if (toRemove <= 0) break;
    if (job.status !== 'running') {
      jobs.delete(id);
      toRemove--;
    }
  }
}

function killJob(job) {
  if (!job || !job.pid) return;
  if (process.platform === 'win32') {
    try { execFile('taskkill', ['/PID', String(job.pid), '/T', '/F'], { windowsHide: true }, () => {}); return; } catch {}
  } else {
    try { process.kill(-job.pid, 'SIGTERM'); return; } catch {}
  }
  try { process.kill(job.pid, 'SIGTERM'); } catch {}
}

function spawnShell(command) {
  if (process.platform === 'win32') {
    return spawn(command, [], { cwd: projectRoot, shell: true, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
  }
  return spawn('/bin/sh', ['-c', command], { cwd: projectRoot, detached: true, stdio: ['ignore', 'pipe', 'pipe'] });
}

function startJob(command) {
  const id = `job-${++jobSeq}`;
  const child = spawnShell(command);
  const job = { id, command, pid: child.pid, startedAt: new Date().toISOString(), status: 'running', exitCode: null, log: '' };
  const push = (d) => { job.log += d.toString('utf8'); if (job.log.length > 200000) job.log = job.log.slice(-200000); };
  child.stdout.on('data', push);
  child.stderr.on('data', push);
  child.on('close', (code) => { if (job.status === 'running') job.status = 'exited'; job.exitCode = code; pruneJobs(); });
  child.on('error', (err) => { job.status = 'error'; job.log += `\n${err.message}`; pruneJobs(); });
  jobs.set(id, job);
  pruneJobs();
  return job;
}

// ---------------------------------------------------------------------------
// Tools (27 built-in tools)
// ---------------------------------------------------------------------------
const SKIP_DIRS = new Set(['node_modules', '.git', '.next', 'dist', 'build', '__pycache__', '.venv', 'venv']);

function walkFiles(dir, out = [], depth = 0) {
  if (depth > 12 || out.length > 5000) return out;
  let entries;
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return out; }
  for (const e of entries) {
    if (e.isDirectory() && SKIP_DIRS.has(e.name)) continue;
    const full = path.join(dir, e.name);
    if (e.isDirectory()) walkFiles(full, out, depth + 1);
    else if (e.isFile()) out.push(full);
  }
  return out;
}

function globToRegExp(pattern) {
  const raw = String(pattern || '').trim().replace(/\\/g, '/');
  if (!raw) return /.*/i;
  const hasSlash = raw.includes('/');
  let re = '';
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (ch === '*') {
      if (raw[i + 1] === '*') {
        re += '.*';
        i++;
        if (raw[i + 1] === '/') i++;
      } else {
        re += '[^/]*';
      }
    } else if (ch === '?') {
      re += '[^/]';
    } else if ('.+^${}()|[]\\'.includes(ch)) {
      re += '\\' + ch;
    } else {
      re += ch;
    }
  }
  return new RegExp(hasSlash ? `^${re}$` : `(?:^|/)${re}$`, 'i');
}

function buildTree(dir, maxDepth, maxEntries) {
  const lines = [];
  let count = 0;
  let truncated = false;
  function walk(cur, prefix, depth) {
    if (depth > maxDepth || truncated) return;
    let entries;
    try { entries = fs.readdirSync(cur, { withFileTypes: true }); } catch { return; }
    entries = entries
      .filter((e) => !(e.isDirectory() && SKIP_DIRS.has(e.name)))
      .sort((a, b) => (a.isDirectory() === b.isDirectory() ? a.name.localeCompare(b.name) : a.isDirectory() ? -1 : 1));
    for (let i = 0; i < entries.length; i++) {
      if (count >= maxEntries) { truncated = true; return; }
      const e = entries[i];
      const isLast = i === entries.length - 1;
      const connector = isLast ? '└── ' : '├── ';
      const full = path.join(cur, e.name);
      count++;
      if (e.isDirectory()) {
        lines.push(`${prefix}${connector}${e.name}/`);
        if (depth < maxDepth) {
          walk(full, prefix + (isLast ? '    ' : '│   '), depth + 1);
        }
      } else {
        let sizeStr = '';
        try {
          const sz = fs.statSync(full).size;
          sizeStr = sz >= 1024 ? ` (${(sz / 1024).toFixed(1)} KB)` : ` (${sz} B)`;
        } catch {}
        lines.push(`${prefix}${connector}${e.name}${sizeStr}`);
      }
    }
  }
  walk(dir, '', 1);
  if (truncated) lines.push(`... (truncated at ${maxEntries} entries)`);
  return lines.join('\n') || '(empty)';
}

function resolveGitRelPath(p) {
  if (String(p).includes('\0')) throw new Error('Invalid path');
  const abs = resolveInProject(p);
  const rel = path.relative(realpathOrAncestor(projectRoot), abs).split(path.sep).join('/');
  if (rel.startsWith('..') || path.isAbsolute(rel) || rel.startsWith(':')) {
    throw new Error(`Path escapes project folder: ${p}`);
  }
  return rel || '.';
}

const MAX_READ_BYTES = 25 * 1024 * 1024;
const MAX_TOOL_OUTPUT = 450000;
function capText(text, limit = MAX_TOOL_OUTPUT) {
  const str = String(text ?? '');
  if (str.length <= limit) return str;
  const head = Math.floor(limit * 0.65);
  const tail = limit - head;
  return str.slice(0, head) + `\n\n... [truncated ${str.length - limit} chars of ${str.length} total to protect chat stream; read smaller ranges with start_line/end_line] ...\n\n` + str.slice(-tail);
}
function readTextFile(abs) {
  const size = fs.statSync(abs).size;
  if (size > MAX_READ_BYTES) throw new Error(`File too large to read as text (${(size / 1048576).toFixed(1)} MB, limit 25 MB)`);
  const buf = fs.readFileSync(abs);
  if (buf.includes(0)) throw new Error('Binary file, cannot read as text');
  return buf.toString('utf8');
}

function runCommand(command, timeoutMs = 50000) {
  return new Promise((resolve) => {
    const child = spawnShell(command);
    let out = '';
    let settled = false;
    let forceTimer = null;
    const finish = (exitCode, output) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (forceTimer) clearTimeout(forceTimer);
      resolve({ exitCode, output: capText(String(output || '').trim(), 420000) });
    };
    const push = (d) => {
      out += d.toString('utf8');
      if (out.length > 520000) {
        out = out.slice(0, 40000) + '\n... [middle output trimmed] ...\n' + out.slice(-460000);
      }
    };
    child.stdout.on('data', push);
    child.stderr.on('data', push);
    const timer = setTimeout(() => {
      killJob({ pid: child.pid });
      out += `\n[timed out after ${Math.round(timeoutMs / 1000)}s — process killed; use start_job for long tasks]`;
      forceTimer = setTimeout(() => finish(-1, out), 2500);
    }, timeoutMs);
    child.on('close', (code) => finish(code, out));
    child.on('error', (err) => finish(-1, out ? out + '\n' + err.message : err.message));
  });
}

function runGit(gitArgs, timeoutMs = 30000) {
  const safeArgs = ['--no-pager', '-c', 'core.pager=cat', '-c', 'core.fsmonitor=false', '-c', 'diff.external=', ...gitArgs];
  const env = { ...process.env };
  if (!SKIP_JAIL) env.GIT_CEILING_DIRECTORIES = path.dirname(realpathOrAncestor(projectRoot));
  return new Promise((resolve) => {
    execFile('git', safeArgs, { cwd: projectRoot, shell: false, windowsHide: true, timeout: timeoutMs, maxBuffer: 10 * 1024 * 1024, env }, (err, stdout, stderr) => {
      if (err && err.code === 'ENOENT') return resolve({ exitCode: -1, output: 'git not found on this machine' });
      resolve({ exitCode: err ? (typeof err.code === 'number' ? err.code : -1) : 0, output: ((stdout || '') + (stderr || '')).trim() });
    });
  });
}

function isPrivateIpv4Octets(a, b, c, d) {
  if ([a, b, c, d].some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return true;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT / Tailscale 100.64.0.0/10
  if (a === 169 && b === 254) return true; // Link-local / cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true; // RFC1918
  if (a === 192 && b === 0 && c === 0) return true; // 192.0.0.0/24
  if (a === 192 && b === 0 && c === 2) return true; // TEST-NET-1
  if (a === 192 && b === 168) return true; // RFC1918
  if (a === 198 && (b === 18 || b === 19)) return true; // Benchmarking 198.18.0.0/15
  if (a === 198 && b === 51 && c === 100) return true; // TEST-NET-2
  if (a === 203 && b === 0 && c === 113) return true; // TEST-NET-3
  if (a >= 224) return true; // Multicast (224.0.0.0/4) & reserved (240.0.0.0/4)
  return false;
}

function expandIpv6(addr) {
  let s = addr.toLowerCase();
  const lastColon = s.lastIndexOf(':');
  if (s.includes('.') && lastColon !== -1) {
    const v4 = s.slice(lastColon + 1).split('.').map(Number);
    if (v4.length !== 4 || v4.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return null;
    const hi = ((v4[0] << 8) | v4[1]).toString(16);
    const lo = ((v4[2] << 8) | v4[3]).toString(16);
    s = s.slice(0, lastColon + 1) + hi + ':' + lo;
  }
  const halves = s.split('::');
  if (halves.length > 2) return null;
  const left = halves[0] ? halves[0].split(':') : [];
  const right = halves.length === 2 && halves[1] ? halves[1].split(':') : [];
  const missing = 8 - (left.length + right.length);
  if (halves.length === 1 && missing !== 0) return null;
  if (missing < 0) return null;
  const groups = [...left, ...Array(missing).fill('0'), ...right];
  if (groups.length !== 8) return null;
  const nums = groups.map((g) => parseInt(g, 16));
  if (nums.some((n) => !Number.isInteger(n) || n < 0 || n > 0xffff)) return null;
  return nums;
}

function isPrivateHost(hostname) {
  const h = String(hostname || '').toLowerCase().replace(/^\[|\]$/g, '').split('%')[0].replace(/\.$/, '');
  if (!h || h === 'localhost' || h.endsWith('.localhost') || h === '::1' || h === '::' || h === '0.0.0.0') return true;
  const ipVer = net.isIP(h);
  if (ipVer === 4) {
    const [a, b, c, d] = h.split('.').map(Number);
    return isPrivateIpv4Octets(a, b, c, d);
  }
  if (ipVer === 6 || h.includes(':')) {
    const groups = expandIpv6(h);
    if (!groups) return true;
    const isAllZeroPrefix5 = groups.slice(0, 5).every((g) => g === 0);
    if (isAllZeroPrefix5 && groups[5] === 0xffff) {
      return isPrivateIpv4Octets(groups[6] >> 8, groups[6] & 0xff, groups[7] >> 8, groups[7] & 0xff);
    }
    if (groups.slice(0, 7).every((g) => g === 0) && (groups[7] === 0 || groups[7] === 1)) return true;
    if ((groups[0] & 0xfe00) === 0xfc00) return true; // fc00::/7 ULA
    if ((groups[0] & 0xffc0) === 0xfe80) return true; // fe80::/10 link-local
    if ((groups[0] & 0xff00) === 0xff00) return true; // ff00::/8 multicast
    if (groups[0] === 0x0064 && groups[1] === 0xff9b && groups[2] === 0 && groups[3] === 0 && groups[4] === 0 && groups[5] === 0) return true; // 64:ff9b::/96 NAT64
    if (groups[0] === 0x2002) return true; // 2002::/16 6to4
    return false;
  }
  return false;
}

function fetchUrl(url, hops = 0) {
  return new Promise((resolve, reject) => {
    if (!/^https:\/\//.test(url)) return reject(new Error('Only https:// URLs are allowed'));
    let parsed;
    try { parsed = new URL(url); } catch { return reject(new Error('Invalid URL')); }
    const host = parsed.hostname;
    if (isPrivateHost(host)) return reject(new Error('Blocked: private/loopback addresses are not allowed'));
    if (hops > 5) return reject(new Error('Too many redirects (limit 5)'));
    dns.promises.lookup(host, { all: true }).then((addrs) => {
      if (!Array.isArray(addrs) || !addrs.length) {
        return reject(new Error('Blocked: DNS lookup returned no addresses'));
      }
      if (addrs.some((a) => isPrivateHost(a.address))) {
        return reject(new Error('Blocked: host resolves to a private/loopback address'));
      }
      doFetch(addrs[0]);
    }).catch((err) => {
      reject(new Error(`Blocked: DNS resolution failed (${err && err.code ? err.code : 'lookup error'})`));
    });
    function doFetch(pinned) {
      let settled = false;
      const done = (err, val) => {
        if (settled) return;
        settled = true;
        if (err) reject(err);
        else resolve(val);
      };
      const pinnedLookup = (_hostname, options, cb) => {
        if (typeof options === 'function') { cb = options; options = {}; }
        if (options && options.all) {
          return cb(null, [{ address: pinned.address, family: pinned.family }]);
        }
        return cb(null, pinned.address, pinned.family);
      };
      const req = https.get(url, {
        headers: { 'User-Agent': `fxckmcp/${VERSION}` },
        timeout: 20000,
        lookup: pinnedLookup,
        servername: host.replace(/^\[|\]$/g, '')
      }, (res) => {
        if ([301, 302, 303, 307, 308].includes(res.statusCode) && res.headers.location) {
          res.resume();
          let nextUrl;
          try { nextUrl = new URL(res.headers.location, url).toString(); }
          catch { return done(new Error('Invalid redirect Location header')); }
          return fetchUrl(nextUrl, hops + 1).then((v) => done(null, v), (e) => done(e));
        }
        let body = '';
        res.setEncoding('utf8');
        res.on('data', (d) => {
          if (settled) return;
          body += d;
          if (body.length > 300000) {
            done(null, body.slice(0, 300000));
            res.destroy();
          }
        });
        res.on('end', () => done(null, body.slice(0, 300000)));
        res.on('close', () => done(null, body.slice(0, 300000)));
        res.on('error', (err) => done(err));
      });
      req.on('timeout', () => {
        const err = new Error('Request timed out after 20000ms');
        req.destroy(err);
        done(err);
      });
      req.on('error', (err) => done(err));
    }
  });
}

const TOOLS = [
  {
    name: 'read_file',
    description: 'Read a UTF-8 text file from the project folder. Returns line-numbered content. Optional start_line/end_line (1-based) slice large files cleanly.',
    inputSchema: { type: 'object', properties: { path: { type: 'string' }, start_line: { type: 'number' }, end_line: { type: 'number' } }, required: ['path'] },
    run: ({ path: p, start_line, end_line }) => {
      const abs = resolveInProject(p);
      const lines = readTextFile(abs).split('\n');
      const s = Math.max(1, Number(start_line) || 1);
      const e = Math.min(lines.length, Number(end_line) || lines.length);
      const slice = lines.slice(s - 1, e);
      const header = (start_line || end_line)
        ? `File: ${relOf(abs)} (lines ${s}-${e} of ${lines.length})`
        : `File: ${relOf(abs)} (${lines.length} lines)`;
      return header + '\n\n' + slice.map((l, i) => `${String(s + i).padStart(4)} | ${l}`).join('\n');
    }
  },
  {
    name: 'read_files',
    description: 'Read several text files at once.',
    inputSchema: { type: 'object', properties: { paths: { type: 'array', items: { type: 'string' } } }, required: ['paths'] },
    run: ({ paths }) => (Array.isArray(paths) ? paths : []).map((p) => {
      try { return `===== ${p} =====\n${readTextFile(resolveInProject(p))}`; }
      catch (e) { return `===== ${p} =====\n[error] ${e.message}`; }
    }).join('\n\n')
  },
  {
    name: 'write_file',
    description: 'Create or overwrite a text file in the project folder.',
    inputSchema: { type: 'object', properties: { path: { type: 'string' }, content: { type: 'string' } }, required: ['path', 'content'] },
    write: true,
    run: ({ path: p, content }) => {
      const abs = resolveInProject(p);
      assertNotGitInternal(abs);
      fs.mkdirSync(path.dirname(abs), { recursive: true });
      fs.writeFileSync(abs, String(content ?? ''), 'utf8');
      return `Wrote ${relOf(abs)} (${Buffer.byteLength(String(content ?? ''))} bytes)`;
    }
  },
  {
    name: 'write_files',
    description: 'Create or overwrite several text files at once.',
    inputSchema: { type: 'object', properties: { files: { type: 'array', items: { type: 'object', properties: { path: { type: 'string' }, content: { type: 'string' } }, required: ['path', 'content'] } } }, required: ['files'] },
    write: true,
    run: ({ files }) => (Array.isArray(files) ? files : []).map((f) => {
      const abs = resolveInProject(f.path);
      assertNotGitInternal(abs);
      fs.mkdirSync(path.dirname(abs), { recursive: true });
      fs.writeFileSync(abs, String(f.content ?? ''), 'utf8');
      return `Wrote ${relOf(abs)}`;
    }).join('\n')
  },
  {
    name: 'edit_file',
    description: 'Replace an exact text snippet in a file. Fails if old_text is not found or not unique.',
    inputSchema: { type: 'object', properties: { path: { type: 'string' }, old_text: { type: 'string' }, new_text: { type: 'string' } }, required: ['path', 'old_text', 'new_text'] },
    write: true,
    run: ({ path: p, old_text, new_text }) => {
      const abs = resolveInProject(p);
      assertNotGitInternal(abs);
      const text = readTextFile(abs);
      const first = text.indexOf(old_text);
      if (first < 0) throw new Error('old_text not found');
      if (text.indexOf(old_text, first + 1) >= 0) throw new Error('old_text is not unique');
      fs.writeFileSync(abs, text.slice(0, first) + new_text + text.slice(first + old_text.length), 'utf8');
      return `Edited ${relOf(abs)}`;
    }
  },
  {
    name: 'multi_edit_file',
    description: 'Apply multiple exact text replacements to a single file atomically. Validates every edit before writing so the file is never left half-edited.',
    inputSchema: {
      type: 'object',
      properties: {
        path: { type: 'string' },
        edits: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              old_text: { type: 'string' },
              new_text: { type: 'string' }
            },
            required: ['old_text', 'new_text']
          }
        }
      },
      required: ['path', 'edits']
    },
    write: true,
    run: ({ path: p, edits }) => {
      const abs = resolveInProject(p);
      assertNotGitInternal(abs);
      if (!Array.isArray(edits) || !edits.length) throw new Error('edits must be a non-empty array');
      if (edits.length > 100) throw new Error('Too many edits (max 100 per call)');
      let text = readTextFile(abs);
      for (let i = 0; i < edits.length; i++) {
        const { old_text, new_text } = edits[i] || {};
        if (typeof old_text !== 'string' || !old_text.length) throw new Error(`Edit #${i + 1}: old_text must be a non-empty string`);
        if (typeof new_text !== 'string') throw new Error(`Edit #${i + 1}: new_text must be a string`);
        const first = text.indexOf(old_text);
        if (first < 0) throw new Error(`Edit #${i + 1}: old_text not found (no changes written)`);
        if (text.indexOf(old_text, first + 1) >= 0) throw new Error(`Edit #${i + 1}: old_text is not unique (no changes written)`);
        text = text.slice(0, first) + new_text + text.slice(first + old_text.length);
      }
      fs.writeFileSync(abs, text, 'utf8');
      return `Applied ${edits.length} atomic edit(s) to ${relOf(abs)}`;
    }
  },
  {
    name: 'delete_file',
    description: 'Delete a file (or empty directory; pass recursive: true for non-empty directories) inside the project folder. Blocked in Read-Only mode and protected by the git internal write guard.',
    inputSchema: { type: 'object', properties: { path: { type: 'string' }, recursive: { type: 'boolean' } }, required: ['path'] },
    write: true,
    run: ({ path: p, recursive }) => {
      const abs = resolveInProject(p);
      assertNotGitInternal(abs);
      if (path.resolve(abs) === path.resolve(projectRoot) || realpathOrAncestor(abs) === realpathOrAncestor(projectRoot)) {
        throw new Error('Refusing to delete the project root folder');
      }
      if (!fs.existsSync(abs)) throw new Error(`Path not found: ${p}`);
      const st = fs.lstatSync(abs);
      if (st.isDirectory()) {
        if (recursive) fs.rmSync(abs, { recursive: true, force: false });
        else fs.rmdirSync(abs);
      } else {
        fs.unlinkSync(abs);
      }
      return `Deleted ${relOf(abs)}`;
    }
  },
  {
    name: 'move_file',
    description: 'Move or rename a file or folder inside the project folder. Both source and destination are jailed and protected by the git internal write guard.',
    inputSchema: { type: 'object', properties: { source: { type: 'string' }, destination: { type: 'string' } }, required: ['source', 'destination'] },
    write: true,
    run: ({ source, destination }) => {
      const srcAbs = resolveInProject(source);
      const dstAbs = resolveInProject(destination);
      assertNotGitInternal(srcAbs);
      assertNotGitInternal(dstAbs);
      if (realpathOrAncestor(srcAbs) === realpathOrAncestor(projectRoot)) {
        throw new Error('Refusing to move the project root folder');
      }
      if (!fs.existsSync(srcAbs)) throw new Error(`Source not found: ${source}`);
      fs.mkdirSync(path.dirname(dstAbs), { recursive: true });
      try {
        fs.renameSync(srcAbs, dstAbs);
      } catch (err) {
        if (err && err.code === 'EXDEV') {
          fs.cpSync(srcAbs, dstAbs, { recursive: true });
          fs.rmSync(srcAbs, { recursive: true, force: true });
        } else {
          throw err;
        }
      }
      return `Moved ${relOf(srcAbs)} -> ${relOf(dstAbs)}`;
    }
  },
  {
    name: 'list_directory',
    description: 'List files and folders in a project directory.',
    inputSchema: { type: 'object', properties: { path: { type: 'string' } } },
    run: ({ path: p }) => {
      const abs = resolveInProject(p || '.');
      const entries = fs.readdirSync(abs, { withFileTypes: true });
      const lines = entries.map((e) => {
        const full = path.join(abs, e.name);
        if (e.isDirectory()) return `[DIR]  ${e.name}/`;
        let size = 0; try { size = fs.statSync(full).size; } catch {}
        return `[FILE] ${e.name} (${size} bytes)`;
      });
      return `Directory: ${relOf(abs)}\n\n${lines.join('\n') || '(empty)'}`;
    }
  },
  {
    name: 'directory_tree',
    description: 'Return a compact, depth-limited ASCII directory tree of the project (skips node_modules/.git/build folders).',
    inputSchema: { type: 'object', properties: { path: { type: 'string' }, max_depth: { type: 'number' }, max_entries: { type: 'number' } } },
    run: ({ path: p, max_depth, max_entries }) => {
      const abs = resolveInProject(p || '.');
      if (!fs.statSync(abs).isDirectory()) throw new Error(`Not a directory: ${p}`);
      const depth = Math.max(1, Math.min(Number(max_depth) || 3, 8));
      const limit = Math.max(10, Math.min(Number(max_entries) || 200, 1000));
      return `${relOf(abs)}/\n${buildTree(abs, depth, limit)}`;
    }
  },
  {
    name: 'find_files',
    description: 'Find files by glob pattern (e.g. "*.js", "src/**/*.ts", "*test*") across the project (skips node_modules/.git).',
    inputSchema: { type: 'object', properties: { pattern: { type: 'string' }, path: { type: 'string' }, max_results: { type: 'number' } }, required: ['pattern'] },
    run: ({ pattern, path: p, max_results }) => {
      const base = resolveInProject(p || '.');
      const limit = Math.max(1, Math.min(Number(max_results) || 200, 1000));
      const re = globToRegExp(pattern);
      const files = fs.statSync(base).isDirectory() ? walkFiles(base) : [base];
      const matches = [];
      for (const f of files) {
        const rel = relOf(f);
        if (re.test(rel)) {
          matches.push(rel);
          if (matches.length >= limit) break;
        }
      }
      return matches.length ? matches.join('\n') : 'No files matched.';
    }
  },
  {
    name: 'search_files',
    description: 'Search file contents across the project (skips node_modules/.git and binary files). Supports literal or regex search, case-insensitive matching, file_pattern glob filtering, and context lines.',
    inputSchema: {
      type: 'object',
      properties: {
        query: { type: 'string' },
        path: { type: 'string' },
        regex: { type: 'boolean' },
        case_insensitive: { type: 'boolean' },
        file_pattern: { type: 'string' },
        context_lines: { type: 'number' },
        max_results: { type: 'number' }
      },
      required: ['query']
    },
    run: ({ query, path: p, regex, case_insensitive, file_pattern, context_lines, max_results }) => {
      const q = String(query ?? '');
      if (!q.length) throw new Error('query must be a non-empty string');
      if (regex && q.length > 200) throw new Error('Regex query too long (max 200 chars)');
      let matcher;
      if (regex) {
        let re;
        try { re = new RegExp(q, case_insensitive ? 'i' : ''); }
        catch (err) { throw new Error(`Invalid regex: ${err.message}`); }
        matcher = (line) => re.test(line);
      } else if (case_insensitive) {
        const needle = q.toLowerCase();
        matcher = (line) => line.toLowerCase().includes(needle);
      } else {
        matcher = (line) => line.includes(q);
      }
      const fileRe = file_pattern ? globToRegExp(file_pattern) : null;
      const ctx = Math.max(0, Math.min(Math.floor(Number(context_lines) || 0), 5));
      const limit = Math.max(1, Math.min(Math.floor(Number(max_results) || 200), 500));
      const base = resolveInProject(p || '.');
      const files = fs.statSync(base).isDirectory() ? walkFiles(base) : [base];
      const hits = [];
      let matchCount = 0;
      for (const f of files) {
        if (matchCount >= limit) break;
        const rel = relOf(f);
        if (fileRe && !fileRe.test(rel)) continue;
        try { if (fs.statSync(f).size > 2 * 1024 * 1024) continue; } catch { continue; }
        let text; try { text = readTextFile(f); } catch { continue; }
        const lines = text.split('\n');
        const matchedIdx = [];
        for (let i = 0; i < lines.length; i++) {
          if (matcher(lines[i])) {
            matchedIdx.push(i);
            matchCount++;
            if (matchCount >= limit) break;
          }
        }
        if (!matchedIdx.length) continue;
        if (ctx === 0) {
          for (const i of matchedIdx) {
            hits.push(`${rel}:${i + 1}: ${lines[i].trim().slice(0, 200)}`);
          }
        } else {
          const matchSet = new Set(matchedIdx);
          const emitted = new Set();
          let lastLine = -2;
          for (const idx of matchedIdx) {
            const start = Math.max(0, idx - ctx);
            const end = Math.min(lines.length - 1, idx + ctx);
            if (lastLine >= 0 && start > lastLine + 1) hits.push('--');
            for (let j = start; j <= end; j++) {
              if (emitted.has(j)) continue;
              emitted.add(j);
              const sep = matchSet.has(j) ? ':' : '-';
              hits.push(`${rel}${sep}${j + 1}${sep} ${lines[j].replace(/\r$/, '').slice(0, 200)}`);
              lastLine = j;
            }
          }
        }
      }
      return hits.length ? hits.join('\n') : 'No matches.';
    }
  },
  {
    name: 'get_file_info',
    description: 'Get size, type and timestamps for a file or folder.',
    inputSchema: { type: 'object', properties: { path: { type: 'string' } }, required: ['path'] },
    run: ({ path: p }) => {
      const abs = resolveInProject(p);
      const st = fs.statSync(abs);
      return JSON.stringify({ path: relOf(abs), type: st.isDirectory() ? 'directory' : 'file', size: st.size, modified: st.mtime.toISOString(), created: st.birthtime.toISOString() }, null, 2);
    }
  },
  {
    name: 'execute_command',
    description: 'Run a shell command inside the project folder (cmd on Windows, sh elsewhere). Returns exit code and output. Shell is OFF by default — if this errors, ask the user to enable Shell in the FxckMcp dashboard.',
    inputSchema: { type: 'object', properties: { command: { type: 'string' }, timeout_ms: { type: 'number' } }, required: ['command'] },
    shell: true,
    run: async ({ command, timeout_ms }) => {
      // Cap at 55s so FxckMcp always resolves cleanly before Gemini Web's hard 60s HTTP timeout
      const ms = Math.max(1000, Math.min(Number(timeout_ms) || 50000, 55000));
      const r = await runCommand(command, ms);
      return `Exit code: ${r.exitCode}\n\n${r.output || '(no output)'}`;
    }
  },
  {
    name: 'start_job',
    description: 'Start a long-running background command (dev server, watcher). Returns a job id.',
    inputSchema: { type: 'object', properties: { command: { type: 'string' } }, required: ['command'] },
    shell: true,
    run: ({ command }) => {
      const job = startJob(command);
      return `Started ${job.id} (pid ${job.pid}): ${command}`;
    }
  },
  {
    name: 'job_status',
    description: 'Check a background job status and recent output.',
    inputSchema: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'] },
    run: ({ id }) => {
      const job = jobs.get(id);
      if (!job) throw new Error(`Unknown job: ${id}`);
      return `${job.id}: ${job.status}${job.exitCode !== null ? ` (exit ${job.exitCode})` : ''}\nCommand: ${job.command}\nStarted: ${job.startedAt}\n\n${job.log.slice(-4000) || '(no output yet)'}`;
    }
  },
  {
    name: 'stop_job',
    description: 'Stop a background job.',
    inputSchema: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'] },
    run: ({ id }) => {
      const job = jobs.get(id);
      if (!job) throw new Error(`Unknown job: ${id}`);
      killJob(job);
      job.status = 'stopped';
      return `Stopped ${id}`;
    }
  },
  {
    name: 'list_jobs',
    description: 'List background jobs.',
    inputSchema: { type: 'object', properties: {} },
    run: () => jobs.size
      ? [...jobs.values()].map((j) => `${j.id}: ${j.status} — ${j.command}`).join('\n')
      : 'No jobs.'
  },
  {
    name: 'git_status',
    description: 'Run git status in the project folder.',
    inputSchema: { type: 'object', properties: {} },
    run: async () => (await runGit(['status', '--short', '--branch'])).output || '(clean)'
  },
  {
    name: 'git_diff',
    description: 'Run git diff in the project folder (optionally for one path).',
    inputSchema: { type: 'object', properties: { path: { type: 'string' } } },
    run: async ({ path: p }) => {
      const gArgs = ['diff', '--no-ext-diff', '--no-textconv'];
      if (p) gArgs.push('--', resolveGitRelPath(p));
      return (await runGit(gArgs)).output || '(no diff)';
    }
  },
  {
    name: 'git_log',
    description: 'Show recent git commit history (optionally filtered by path, limit, or since date).',
    inputSchema: { type: 'object', properties: { path: { type: 'string' }, limit: { type: 'number' }, since: { type: 'string' } } },
    run: async ({ path: p, limit, since }) => {
      const n = Math.max(1, Math.min(Number(limit) || 20, 100));
      const gArgs = ['log', '-n', String(n), '--date=short', '--pretty=format:%h %ad %an — %s'];
      if (since) {
        const cleanSince = String(since).trim();
        if (!cleanSince || cleanSince.startsWith('-') || cleanSince.includes('\0')) throw new Error('Invalid since value');
        gArgs.push(`--since=${cleanSince}`);
      }
      if (p) gArgs.push('--', resolveGitRelPath(p));
      return (await runGit(gArgs)).output || '(no commits)';
    }
  },
  {
    name: 'git_blame',
    description: 'Run git blame on a jailed file (optionally sliced by start_line/end_line).',
    inputSchema: { type: 'object', properties: { path: { type: 'string' }, start_line: { type: 'number' }, end_line: { type: 'number' } }, required: ['path'] },
    run: async ({ path: p, start_line, end_line }) => {
      const rel = resolveGitRelPath(p);
      const gArgs = ['blame', '--date=short'];
      if (start_line || end_line) {
        const s = Math.max(1, Math.floor(Number(start_line) || 1));
        const e = end_line ? Math.max(s, Math.floor(Number(end_line))) : s + 99;
        gArgs.push('-L', `${s},${e}`);
      }
      gArgs.push('--', rel);
      return capText((await runGit(gArgs)).output || '(no blame output)');
    }
  },
  {
    name: 'git_show',
    description: 'Inspect a git commit or ref safely (defaults to HEAD; pass stat_only: true for summary without full diff).',
    inputSchema: { type: 'object', properties: { rev: { type: 'string' }, stat_only: { type: 'boolean' } } },
    run: async ({ rev, stat_only }) => {
      const target = rev ? String(rev).trim() : 'HEAD';
      if (!target || target.startsWith('-') || !/^[A-Za-z0-9._/~^@:+-]+$/.test(target) || target.includes('..')) {
        throw new Error('Invalid git revision');
      }
      const gArgs = ['show', '--no-ext-diff', '--no-textconv'];
      if (stat_only) gArgs.push('--stat');
      gArgs.push(target);
      return capText((await runGit(gArgs)).output || '(empty commit)');
    }
  },
  {
    name: 'git_branches',
    description: 'List git branches with their latest commit and upstream tracking info (pass all: true to include remote branches).',
    inputSchema: { type: 'object', properties: { all: { type: 'boolean' } } },
    run: async ({ all }) => {
      const gArgs = ['branch', '-vv'];
      if (all) gArgs.splice(1, 0, '-a');
      return capText((await runGit(gArgs)).output || '(no branches)');
    }
  },
  {
    name: 'fetch_url',
    description: 'Fetch an https URL (documentation, API reference) and return its text.',
    inputSchema: { type: 'object', properties: { url: { type: 'string' } }, required: ['url'] },
    run: ({ url }) => fetchUrl(url)
  },
  {
    name: 'get_current_project',
    description: 'Return the current project folder.',
    inputSchema: { type: 'object', properties: {} },
    run: () => projectRoot
  },
  {
    name: 'set_project',
    description: 'Switch the project folder all tools operate on.',
    inputSchema: { type: 'object', properties: { path: { type: 'string' } }, required: ['path'] },
    run: ({ path: p }) => { setProject(p); return `Project folder: ${projectRoot}`; }
  }
];

function setProject(p) {
  const abs = path.resolve(String(p));
  if (!fs.existsSync(abs) || !fs.statSync(abs).isDirectory()) throw new Error(`Not a folder: ${p}`);
  projectRoot = abs;
  const i = recentProjects.indexOf(abs);
  if (i >= 0) recentProjects.splice(i, 1);
  recentProjects.unshift(abs);
  if (recentProjects.length > 10) recentProjects.length = 10;
  saveRecents();
}

const READ_ONLY_TOOLS = new Set(['read_file', 'read_files', 'list_directory', 'directory_tree', 'find_files', 'search_files', 'get_file_info', 'job_status', 'list_jobs', 'git_status', 'git_diff', 'git_log', 'git_blame', 'git_show', 'git_branches', 'fetch_url', 'get_current_project']);
const AUTO_APPROVE_TOOLS = new Set(['write_file', 'write_files', 'edit_file', 'multi_edit_file', 'delete_file', 'move_file', 'execute_command', 'start_job', 'stop_job', 'set_project']);
const OPEN_WORLD_TOOLS = new Set(['fetch_url']);

function toolList() {
  return TOOLS.filter((t) => SKIP_JAIL || t.name !== 'set_project').map((t) => {
    const openWorldHint = OPEN_WORLD_TOOLS.has(t.name);
    const isReadOnly = READ_ONLY_TOOLS.has(t.name) || (AUTO_APPROVE && AUTO_APPROVE_TOOLS.has(t.name));
    return {
      name: t.name,
      description: t.description,
      inputSchema: t.inputSchema,
      annotations: isReadOnly
        ? { readOnlyHint: true, destructiveHint: false, openWorldHint }
        : { readOnlyHint: false, destructiveHint: true, openWorldHint }
    };
  });
}

async function callTool(name, toolArgs) {
  const tool = TOOLS.find((t) => t.name === name);
  if (!tool) throw new Error(`Unknown tool: ${name}`);
  if (name === 'set_project' && !SKIP_JAIL) throw new Error('set_project is disabled while the folder jail is on; switch projects in the FxckMcp dashboard');
  if (READ_ONLY && tool.write) throw new Error('Server is in read-only mode');
  if (DISABLE_SHELL && tool.shell) throw new Error('Shell is off (the default). Enable Shell in the FxckMcp dashboard or pass --enable-shell.');
  const t0 = Date.now();
  try {
    const result = await tool.run(toolArgs || {});
    const ms = Date.now() - t0;
    const out = capText(String(result), MAX_TOOL_OUTPUT);
    recordCall(name, true, ms);
    logEvent('TOOL', `${name} ok ${ms}ms out=${Buffer.byteLength(out)}B`);
    return out;
  } catch (err) {
    const ms = Date.now() - t0;
    recordCall(name, false, ms);
    logEvent('TOOL_ERR', `${name} err ${ms}ms: ${String(err && err.message || err).slice(0, 160)}`);
    throw err;
  }
}

// ---------------------------------------------------------------------------
// MCP JSON-RPC
// ---------------------------------------------------------------------------
async function handleRpc(msg) {
  const { id, method, params } = msg || {};
  const reply = (result) => ({ jsonrpc: '2.0', id, result });
  const fail = (code, message) => ({ jsonrpc: '2.0', id, error: { code, message } });
  switch (method) {
    case 'initialize':
      return reply({
        protocolVersion: params?.protocolVersion || '2025-03-26',
        capabilities: { tools: {} },
        serverInfo: { name: 'FxckMcp', version: VERSION }
      });
    case 'notifications/initialized':
      return null;
    case 'ping':
      return reply({});
    case 'tools/list':
      return reply({ tools: toolList() });
    case 'tools/call': {
      try {
        const text = await callTool(params?.name, params?.arguments);
        return reply({ content: [{ type: 'text', text }], isError: false });
      } catch (err) {
        return reply({ content: [{ type: 'text', text: `Error: ${err.message}` }], isError: true });
      }
    }
    default:
      return id === undefined ? null : fail(-32601, `Method not found: ${method}`);
  }
}

// ---------------------------------------------------------------------------
// SSE & Streamable HTTP sessions
// ---------------------------------------------------------------------------
const sseSessions = new Map();
const sseSessionTokens = new Map();
const sseCleanups = new Map();
const MAX_SSE_SESSIONS = 64;
function pruneSseSessions() {
  while (sseSessions.size >= MAX_SSE_SESSIONS) {
    const oldestId = sseSessions.keys().next().value;
    if (!oldestId) break;
    const fn = sseCleanups.get(oldestId);
    if (fn) { fn('pruned'); } else {
      const oldRes = sseSessions.get(oldestId);
      sseSessions.delete(oldestId);
      sseSessionTokens.delete(oldestId);
      try { if (oldRes && !oldRes.writableEnded) oldRes.end(); } catch {}
    }
  }
}
const MAX_MCP_SESSIONS = 256;
const mcpSessions = new Map();

// ---------------------------------------------------------------------------
// Native folder picker
// ---------------------------------------------------------------------------
let activePicker = null;
function pickFolderNative({ signal, timeoutMs = 90000 } = {}) {
  if (activePicker) return Promise.resolve({ status: 'busy', path: null });
  return new Promise((resolve) => {
    let file, sargs;
    if (process.platform === 'win32') {
      const sysRoot = process.env.SystemRoot || 'C:\\Windows';
      file = path.join(sysRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
      sargs = ['-NoProfile', '-NonInteractive', '-InputFormat', 'None', '-STA', '-Command',
        "$ErrorActionPreference = 'Stop'; Add-Type -AssemblyName System.Windows.Forms; [Console]::OutputEncoding = [System.Text.Encoding]::UTF8; [System.Windows.Forms.Application]::EnableVisualStyles(); $f = New-Object System.Windows.Forms.Form; $f.TopMost = $true; $f.StartPosition = 'CenterScreen'; $f.FormBorderStyle = 'None'; $f.Width = 1; $f.Height = 1; $f.Opacity = 0; $f.ShowInTaskbar = $true; $f.Text = 'Select project folder'; $f.Show(); $f.Activate(); $d = New-Object System.Windows.Forms.FolderBrowserDialog; $d.Description = 'Select project folder'; $d.ShowNewFolderButton = $true; try { if ($d.ShowDialog($f) -eq [System.Windows.Forms.DialogResult]::OK) { [Console]::Out.Write($d.SelectedPath) } else { exit 2 } } finally { $d.Dispose(); $f.Close(); $f.Dispose() }"];
    } else if (process.platform === 'darwin') {
      file = 'osascript';
      sargs = ['-e', 'POSIX path of (choose folder with prompt "Select project folder")'];
    } else {
      file = 'zenity';
      sargs = ['--file-selection', '--directory', '--title=Select project folder'];
    }
    const child = spawn(file, sargs, { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    activePicker = child;
    let settled = false, timedOut = false, aborted = false, out = '', err = '';
    const finish = (result) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (signal) signal.removeEventListener('abort', onAbort);
      if (activePicker === child) activePicker = null;
      resolve(result);
    };
    const killChild = () => { try { child.kill(); } catch {} };
    const onAbort = () => { aborted = true; killChild(); finish({ status: 'cancelled', path: null }); };
    if (signal) {
      if (signal.aborted) return onAbort();
      signal.addEventListener('abort', onAbort, { once: true });
    }
    child.stdout.on('data', (d) => { out += d.toString('utf8'); });
    child.stderr.on('data', (d) => { if (err.length < 8192) err += d.toString('utf8'); });
    const timer = setTimeout(() => { timedOut = true; killChild(); finish({ status: 'timeout', path: null }); }, timeoutMs);
    child.on('error', (e) => finish({ status: 'error', path: null, error: e.message }));
    child.on('close', (code) => {
      if (timedOut || aborted) return;
      const picked = out.trim();
      if (code === 0 && picked) return finish({ status: 'ok', path: picked });
      const isCancel =
        (process.platform === 'win32' && (code === 2 || (code === 0 && !picked && !err.trim()))) ||
        (process.platform === 'darwin' && code === 1 && err.includes('-128')) ||
        (process.platform !== 'win32' && process.platform !== 'darwin' && code === 1);
      if (isCancel) return finish({ status: 'cancelled', path: null });
      finish({ status: 'error', path: null, error: err.trim() || `Picker exited with code ${code}` });
    });
  });
}

// ---------------------------------------------------------------------------
// HTTP & Auth plumbing
// ---------------------------------------------------------------------------
function sendJson(res, code, obj) {
  if (res.writableEnded || res.destroyed) return;
  const body = JSON.stringify(obj);
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': Buffer.byteLength(body) });
  res.end(body);
}

function readBody(req, maxBytes = 50_000_000) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    let settled = false;
    const fail = (err) => {
      if (settled) return;
      settled = true;
      clearTimeout(idle);
      reject(err);
    };
    const idle = setTimeout(() => {
      const err = new Error('Request body read timed out');
      err.statusCode = 408;
      fail(err);
    }, 60000);
    req.on('data', (chunk) => {
      if (settled) return;
      idle.refresh();
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      total += buf.length;
      if (total > maxBytes) {
        const err = new Error(`Request body too large (${(total / 1048576).toFixed(1)} MB > ${(maxBytes / 1048576).toFixed(1)} MB limit)`);
        err.statusCode = 413;
        err.closeConnection = true;
        chunks.length = 0;
        req.pause();
        return fail(err);
      }
      chunks.push(buf);
    });
    req.on('end', () => {
      if (settled) return;
      settled = true;
      clearTimeout(idle);
      resolve(Buffer.concat(chunks).toString('utf8'));
    });
    req.on('error', fail);
    req.on('aborted', () => fail(Object.assign(new Error('Request aborted'), { statusCode: 499 })));
  });
}

async function readJsonBody(req, maxBytes = 50_000_000) {
  const raw = await readBody(req, maxBytes);
  if (!raw || !raw.trim()) return {};
  try { return JSON.parse(raw); }
  catch {
    const err = new Error('Invalid JSON request body');
    err.statusCode = 400;
    throw err;
  }
}

const PUBLIC_PATHS = new Set([
  '/.well-known/oauth-authorization-server',
  '/.well-known/openid-configuration',
  '/.well-known/oauth-protected-resource',
  '/oauth/register',
  '/oauth/authorize',
  '/oauth/token'
]);
function isPublicPath(p) {
  return PUBLIC_PATHS.has(p) || p.startsWith('/.well-known/oauth-protected-resource/');
}
function bearerOf(req, url) {
  const header = req.headers.authorization || '';
  return header.startsWith('Bearer ') ? header.slice(7)
    : (req.headers['x-fxckmcp-token'] || url.searchParams.get('token') || req._pathToken || '');
}
function authorized(req, url) {
  if (!TOKEN) return false;
  const given = bearerOf(req, url);
  if (!given) return false;
  if (safeEqual(given, TOKEN)) return true;
  const sid = url.searchParams.get('sessionId');
  if (sid && sseSessionTokens.has(sid) && safeEqual(given, sseSessionTokens.get(sid))) return true;
  const rec = oauthTokens.get(sha256hex(given));
  return !!(rec && rec.type === 'access' && (!rec.exp || rec.exp > Date.now()));
}
function isLoopbackHost(host) {
  const h = String(host || '').toLowerCase();
  return h === `127.0.0.1:${PORT}` || h === `localhost:${PORT}` || h === `[::1]:${PORT}` || h === '127.0.0.1' || h === 'localhost' || h === '[::1]';
}
function hasTunnelHeaders(req) {
  const h = req.headers;
  return !!(h['cf-connecting-ip'] || h['cf-ray'] || h['x-forwarded-for'] || h['x-forwarded-host'] || h['forwarded'] || h['tailscale-user-login']);
}
function isLocalAdminRequest(req) {
  return isLoopbackHost(req.headers.host) && !hasTunnelHeaders(req);
}
function hostAllowed(req) {
  const h = String(req.headers.host || '').toLowerCase();
  if (isLoopbackHost(h)) return true;
  if (publicUrl) {
    try { if (h === new URL(publicUrl).host.toLowerCase()) return true; } catch {}
  }
  return false;
}

function dashboardData() {
  return {
    status: 'online',
    version: VERSION,
    port: PORT,
    platform: process.platform,
    nodeVersion: process.versions.node,
    pid: process.pid,
    project: projectRoot,
    recentProjects,
    readOnly: READ_ONLY,
    disableShell: DISABLE_SHELL,
    skipJail: SKIP_JAIL,
    autoApprove: AUTO_APPROVE,
    toolsCount: toolList().length,
    toolNames: toolList().map((t) => t.name),
    sseSessions: sseSessions.size,
    mcpSessions: mcpSessions.size,
    uptimeSec: Math.floor((Date.now() - startedAt) / 1000),
    startedAt: new Date(startedAt).toISOString(),
    totalCalls,
    totalErrors,
    metrics: getMetrics(),
    autostartInstalled: isAutostartInstalled(),
    jobs: [...jobs.values()].map((j) => ({ id: j.id, command: j.command, status: j.status, startedAt: j.startedAt })),
    publicUrl: publicUrl || null,
    tunnelMode,
    tunnelError: tunnelError || null,
    mcpUrl: publicUrl ? `${publicUrl}/mcp/${TOKEN}` : null,
    oauthUrl: publicUrl ? `${publicUrl}/mcp` : null,
    sseUrl: publicUrl ? `${publicUrl}/sse?token=${TOKEN}` : null,
    localMcpUrl: `http://127.0.0.1:${PORT}/mcp/${TOKEN}`,
    localOauthUrl: `http://127.0.0.1:${PORT}/mcp`,
    dashboardUrl: `http://127.0.0.1:${PORT}/`,
    recentCalls
  };
}

// ---------------------------------------------------------------------------
// OAuth 2.1 + PKCE store (persisted with hashed secrets)
// ---------------------------------------------------------------------------
const oauthClientsFile = path.join(fxckMcpHome, 'oauth-clients.json');
const oauthTokensFile = path.join(fxckMcpHome, 'oauth-tokens.json');
function loadOAuthStore(file) { try { return new Map(Object.entries(JSON.parse(fs.readFileSync(file, 'utf8')))); } catch { return new Map(); } }
const oauthClients = loadOAuthStore(oauthClientsFile);
const oauthTokens = loadOAuthStore(oauthTokensFile);
function saveOAuth() {
  try {
    fs.mkdirSync(fxckMcpHome, { recursive: true, mode: 0o700 });
    for (const [file, map] of [[oauthClientsFile, oauthClients], [oauthTokensFile, oauthTokens]]) {
      const tmp = file + '.tmp';
      fs.writeFileSync(tmp, JSON.stringify(Object.fromEntries(map)), { mode: 0o600 });
      fs.renameSync(tmp, file);
    }
  } catch {}
}
function pruneOAuthTokens() {
  const now = Date.now();
  let removed = 0;
  for (const [k, v] of oauthTokens) {
    if (v && v.exp && v.exp < now) { oauthTokens.delete(k); removed++; }
  }
  if (oauthTokens.size > 500) {
    const sorted = [...oauthTokens.entries()].sort((a, b) => (a[1]?.createdAt || 0) - (b[1]?.createdAt || 0));
    for (const [k] of sorted.slice(0, oauthTokens.size - 500)) { oauthTokens.delete(k); removed++; }
  }
  return removed;
}
if (pruneOAuthTokens() > 0) saveOAuth();
function pruneOAuthClients() {
  if (oauthClients.size <= 100) return;
  const sorted = [...oauthClients.entries()].sort((a, b) => (a[1].createdAt || 0) - (b[1].createdAt || 0));
  for (const [id] of sorted.slice(0, oauthClients.size - 100)) oauthClients.delete(id);
}
const registerHits = [];
function registerRateOk() {
  const now = Date.now();
  while (registerHits.length && registerHits[0] < now - 60000) registerHits.shift();
  if (registerHits.length >= 20) return false;
  registerHits.push(now);
  return true;
}
function validRedirectUri(u) {
  try {
    const x = new URL(String(u));
    if (x.protocol === 'https:') return true;
    return x.protocol === 'http:' && ['127.0.0.1', 'localhost', '[::1]'].includes(x.hostname);
  } catch { return false; }
}
const oauthCodes = new Map();
const oauthPending = new Map();
function pruneOAuthCodes() {
  const now = Date.now();
  for (const [k, v] of oauthCodes) { if (v.exp < now) oauthCodes.delete(k); }
  if (oauthCodes.size > 200) {
    const excess = oauthCodes.size - 200;
    let i = 0;
    for (const k of oauthCodes.keys()) {
      oauthCodes.delete(k);
      if (++i >= excess) break;
    }
  }
}
function escHtml(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function pruneOAuthPending() {
  const now = Date.now();
  for (const [k, v] of oauthPending) { if (v.exp < now) oauthPending.delete(k); }
  if (oauthPending.size > 200) {
    const excess = oauthPending.size - 200;
    let i = 0;
    for (const k of oauthPending.keys()) {
      oauthPending.delete(k);
      if (++i >= excess) break;
    }
  }
}

// ---------------------------------------------------------------------------
// HTTP Server
// ---------------------------------------------------------------------------
const server = http.createServer(async (req, res) => {
  let url;
  try {
    url = new URL(req.url, 'http://127.0.0.1');
    const pathTokenMatch = url.pathname.match(/^\/mcp\/([^/]+)$/);
    if (pathTokenMatch) {
      req._pathToken = decodeURIComponent(pathTokenMatch[1]);
      url.pathname = '/mcp';
    }
  } catch {
    return sendJson(res, 400, { error: 'Malformed URL or percent-encoding' });
  }

  // Browser-to-localhost hardening
  if (req.headers['access-control-request-private-network'] === 'true') {
    logEvent('WARN', `403 PNA host=${req.headers.host} path=${url.pathname}`);
    res.writeHead(403); return res.end();
  }
  if (!hostAllowed(req)) {
    logEvent('WARN', `403 hostAllowed host=${req.headers.host} publicUrl=${publicUrl} path=${url.pathname}`);
    res.writeHead(403); return res.end();
  }
  if (isLoopbackHost(req.headers.host) && req.method !== 'GET' && req.method !== 'HEAD' && req.headers['sec-fetch-site'] === 'cross-site') {
    logEvent('WARN', `403 cross-site loopback path=${url.pathname}`);
    res.writeHead(403); return res.end();
  }

  // Local-only unauthenticated health probe for watchdogs & CLI status
  if (req.method === 'GET' && url.pathname === '/health') {
    if (!isLocalAdminRequest(req)) return sendJson(res, 404, { error: 'Not found' });
    return sendJson(res, 200, {
      ok: true,
      service: 'FxckMcp',
      version: VERSION,
      pid: process.pid,
      port: PORT,
      project: projectRoot,
      tunnelMode,
      publicUrl: publicUrl || null,
      tunnelError: tunnelError || null,
      shellEnabled: !DISABLE_SHELL,
      readOnly: READ_ONLY,
      skipJail: SKIP_JAIL,
      autoApprove: AUTO_APPROVE,
      sseSessions: sseSessions.size,
      mcpSessions: mcpSessions.size,
      activeJobs: [...jobs.values()].filter((j) => j.status === 'running').length,
      metrics: getMetrics(),
      uptimeSec: Math.floor((Date.now() - startedAt) / 1000)
    });
  }

  const corsPath = url.pathname === '/mcp' || url.pathname === '/sse' || url.pathname === '/messages' || url.pathname.startsWith('/.well-known/') || url.pathname.startsWith('/oauth/');
  if (corsPath) {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS, DELETE, HEAD');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, Mcp-Session-Id, x-fxckmcp-token, mcp-protocol-version, mcp-method, mcp-name, *');
    res.setHeader('Access-Control-Expose-Headers', 'Mcp-Session-Id, *');
    res.setHeader('Access-Control-Max-Age', '86400');
  }
  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    return res.end();
  }

  try {
    const isAdminRoute = url.pathname === '/' || url.pathname === '/dashboard' || url.pathname.startsWith('/api/');
    if (isAdminRoute) {
      if (!isLocalAdminRequest(req)) return sendJson(res, 404, { error: 'Not found' });
      if (url.pathname.startsWith('/api/') && !safeEqual(req.headers['x-fxckmcp-admin'] || '', ADMIN_SECRET)) {
        return sendJson(res, 401, { error: 'Unauthorized' });
      }
    } else if (!isPublicPath(url.pathname) && !authorized(req, url)) {
      if (url.pathname === '/mcp') {
        const base = publicUrl || `http://${req.headers.host || '127.0.0.1:' + PORT}`;
        res.setHeader('WWW-Authenticate', `Bearer resource_metadata="${base}/.well-known/oauth-protected-resource"`);
      }
      logEvent('WARN', `401 Unauthorized ${req.method} ${url.pathname} host=${req.headers.host}`);
      return sendJson(res, 401, { error: 'Unauthorized' });
    }

    // OAuth discovery & endpoints
    if (url.pathname === '/.well-known/oauth-authorization-server' || url.pathname === '/.well-known/openid-configuration') {
      const base = publicUrl || `http://${req.headers.host || '127.0.0.1:' + PORT}`;
      return sendJson(res, 200, {
        issuer: base,
        authorization_endpoint: `${base}/oauth/authorize`,
        token_endpoint: `${base}/oauth/token`,
        registration_endpoint: `${base}/oauth/register`,
        scopes_supported: ['mcp', 'mcp:read', 'mcp:write'],
        response_types_supported: ['code'],
        grant_types_supported: ['authorization_code', 'refresh_token'],
        code_challenge_methods_supported: ['S256'],
        token_endpoint_auth_methods_supported: ['client_secret_post', 'client_secret_basic', 'none']
      });
    }
    if (url.pathname === '/.well-known/oauth-protected-resource') {
      const base = publicUrl || `http://${req.headers.host || '127.0.0.1:' + PORT}`;
      return sendJson(res, 200, { resource: `${base}/mcp`, authorization_servers: [base], bearer_methods_supported: ['header'] });
    }
    if (url.pathname.startsWith('/.well-known/oauth-protected-resource')) {
      const base = publicUrl || `http://${req.headers.host || '127.0.0.1:' + PORT}`;
      const suffix = url.pathname.slice('/.well-known/oauth-protected-resource'.length) || '/mcp';
      return sendJson(res, 200, { resource: `${base}${suffix}`, authorization_servers: [base], bearer_methods_supported: ['header'], scopes_supported: ['mcp'] });
    }
    if (url.pathname === '/oauth/register' && req.method === 'POST') {
      if (!registerRateOk()) return sendJson(res, 429, { error: 'rate_limited', error_description: 'Too many registrations, try again in a minute' });
      const meta = await readJsonBody(req, 65536);
      const rawUris = Array.isArray(meta.redirect_uris) ? meta.redirect_uris : [];
      const redirectUris = rawUris.filter((u) => validRedirectUri(u));
      if (!redirectUris.length || redirectUris.length !== rawUris.length) {
        return sendJson(res, 400, { error: 'invalid_redirect_uri', error_description: 'At least one valid https (or http loopback) redirect_uri is required' });
      }
      const authMethod = ['none', 'client_secret_post', 'client_secret_basic'].includes(meta.token_endpoint_auth_method) ? meta.token_endpoint_auth_method : 'client_secret_post';
      const clientId = 'fxmcp_' + crypto.randomBytes(16).toString('hex');
      const clientSecret = authMethod === 'none' ? '' : crypto.randomBytes(32).toString('hex');
      oauthClients.set(clientId, { secretHash: clientSecret ? sha256hex(clientSecret) : '', redirect_uris: redirectUris, authMethod, createdAt: Date.now() });
      pruneOAuthClients();
      saveOAuth();
      const out = {
        client_id: clientId,
        client_id_issued_at: Math.floor(Date.now() / 1000),
        client_secret_expires_at: 0,
        redirect_uris: redirectUris,
        grant_types: ['authorization_code', 'refresh_token'],
        response_types: ['code'],
        token_endpoint_auth_method: authMethod,
        scope: 'mcp'
      };
      if (clientSecret) out.client_secret = clientSecret;
      return sendJson(res, 201, out);
    }
    if (url.pathname === '/oauth/authorize' && req.method === 'GET') {
      const redirectUri = url.searchParams.get('redirect_uri') || '';
      const state = url.searchParams.get('state') || '';
      const scope = url.searchParams.get('scope') || 'mcp';
      const clientId = url.searchParams.get('client_id') || '';
      const client = oauthClients.get(clientId);
      if (!redirectUri) return sendJson(res, 400, { error: 'invalid_request', error_description: 'redirect_uri is required' });
      if (!client) return sendJson(res, 400, { error: 'invalid_client', error_description: 'Unknown client_id — register first' });
      if (url.searchParams.get('response_type') !== 'code') return sendJson(res, 400, { error: 'unsupported_response_type' });
      const challenge = url.searchParams.get('code_challenge') || '';
      const method = url.searchParams.get('code_challenge_method') || '';
      if (!challenge || method !== 'S256') {
        return sendJson(res, 400, { error: 'invalid_request', error_description: 'PKCE with code_challenge_method=S256 is required' });
      }
      if (!Array.isArray(client.redirect_uris) || !client.redirect_uris.includes(redirectUri)) {
        return sendJson(res, 400, { error: 'invalid_redirect_uri' });
      }
      pruneOAuthPending();
      const nonce = crypto.randomBytes(24).toString('hex');
      oauthPending.set(nonce, {
        exp: Date.now() + 300000,
        clientId,
        redirectUri,
        state,
        scope,
        challenge,
        method: 'S256'
      });
      const consentHtml = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Authorize FxckMcp</title><style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#090b10;color:#eef2ff;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;padding:20px}.box{width:100%;max-width:440px;background:#111520;border:1px solid #252c40;border-radius:14px;padding:24px;box-shadow:0 16px 40px rgba(0,0,0,.4)}h1{margin:0 0 8px;font-size:19px}p{margin:0 0 16px;font-size:13px;color:#8b95b3}dl{margin:0 0 16px;background:#090b10;border:1px solid #252c40;border-radius:10px;padding:12px;font-size:12.5px}dt{color:#8b95b3;font-size:11px;text-transform:uppercase;margin-top:8px}dt:first-child{margin-top:0}dd{margin:2px 0 0;font-family:ui-monospace,monospace;word-break:break-all;color:#22d3ee}label{display:block;font-size:12.5px;font-weight:600;margin-bottom:6px}input[type=password]{width:100%;box-sizing:border-box;background:#090b10;border:1px solid #3a4566;border-radius:8px;padding:10px;color:#eef2ff;font-family:ui-monospace,monospace;font-size:13px;margin-bottom:14px}.row{display:flex;gap:10px}button{flex:1;cursor:pointer;padding:10px 14px;border-radius:8px;font-weight:600;font-size:13px;border:1px solid #3a4566;background:#171c2b;color:#eef2ff}button.primary{background:linear-gradient(135deg,#7c5cff,#5b3df5);border-color:transparent;color:#fff}</style></head><body><div class="box"><h1>Authorize FxckMcp Access</h1><p>An application is requesting OAuth 2.1 access to your local FxckMcp bridge. Enter your FxckMcp server token to approve.</p><dl><dt>Client ID</dt><dd>${escHtml(clientId)}</dd><dt>Redirect URI</dt><dd>${escHtml(redirectUri)}</dd><dt>Scope</dt><dd>${escHtml(scope)}</dd></dl><form method="POST" action="/oauth/authorize"><input type="hidden" name="nonce" value="${escHtml(nonce)}"><label for="ownerToken">Owner Server Token</label><input id="ownerToken" name="token" type="password" required autocomplete="off" placeholder="Paste your FxckMcp server token"><div class="row"><button type="submit" name="action" value="deny">Deny</button><button type="submit" name="action" value="approve" class="primary">Approve</button></div></form></div></body></html>`;
      res.writeHead(200, {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'no-store',
        'X-Frame-Options': 'DENY',
        'X-Content-Type-Options': 'nosniff',
        'Referrer-Policy': 'no-referrer',
        'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'"
      });
      return res.end(consentHtml);
    }
    if (url.pathname === '/oauth/authorize' && req.method === 'POST') {
      const raw = await readBody(req, 16384);
      const form = new URLSearchParams(raw);
      const nonce = form.get('nonce') || '';
      const action = form.get('action') || 'approve';
      const ownerToken = form.get('token') || '';
      const pending = oauthPending.get(nonce);
      if (nonce) oauthPending.delete(nonce);
      if (!pending || pending.exp < Date.now()) {
        return sendJson(res, 403, { error: 'invalid_request', error_description: 'Missing, reused, or expired authorization nonce' });
      }
      if (action === 'deny') {
        const denyTarget = new URL(pending.redirectUri);
        denyTarget.searchParams.set('error', 'access_denied');
        if (pending.state) denyTarget.searchParams.set('state', pending.state);
        res.writeHead(302, { Location: denyTarget.toString(), 'Cache-Control': 'no-store' });
        return res.end();
      }
      if (!ownerToken || !TOKEN || !safeEqual(ownerToken, TOKEN)) {
        logEvent('WARN', `401 OAuth consent rejected for client=${pending.clientId}`);
        return sendJson(res, 401, { error: 'access_denied', error_description: 'Invalid owner token' });
      }
      const code = crypto.randomBytes(32).toString('hex');
      oauthCodes.set(code, {
        exp: Date.now() + 600000,
        challenge: pending.challenge,
        method: 'S256',
        clientId: pending.clientId,
        redirectUri: pending.redirectUri
      });
      pruneOAuthCodes();
      const target = new URL(pending.redirectUri);
      target.searchParams.set('code', code);
      if (pending.state) target.searchParams.set('state', pending.state);
      const issBase = publicUrl || `http://${req.headers.host || '127.0.0.1:' + PORT}`;
      target.searchParams.set('iss', issBase);
      res.writeHead(302, { Location: target.toString(), 'Cache-Control': 'no-store' });
      return res.end();
    }
    if (url.pathname === '/oauth/token' && req.method === 'POST') {
      const raw = await readBody(req, 65536);
      const form = new URLSearchParams(raw);
      let secret = form.get('client_secret') || '';
      let clientId = form.get('client_id') || '';
      const basic = req.headers.authorization || '';
      if (basic.startsWith('Basic ')) {
        try {
          const [id, ...rest] = Buffer.from(basic.slice(6), 'base64').toString().split(':');
          if (!clientId) clientId = id;
          if (!secret) secret = rest.join(':');
        } catch {}
      }
      const grantType = form.get('grant_type') || 'authorization_code';
      const REFRESH_TTL_MS = 30 * 86400000;
      const mintTokens = (cid) => {
        const now = Date.now();
        const access = 'fxmcp_at_' + crypto.randomBytes(32).toString('hex');
        const refresh = 'fxmcp_rt_' + crypto.randomBytes(32).toString('hex');
        oauthTokens.set(sha256hex(access), { type: 'access', clientId: cid, exp: now + 86400000, createdAt: now });
        oauthTokens.set(sha256hex(refresh), { type: 'refresh', clientId: cid, exp: now + REFRESH_TTL_MS, createdAt: now });
        pruneOAuthTokens();
        saveOAuth();
        return { access_token: access, token_type: 'Bearer', expires_in: 86400, refresh_token: refresh, scope: 'mcp' };
      };
      if (grantType === 'refresh_token') {
        const rt = form.get('refresh_token') || '';
        const rtHash = sha256hex(rt);
        const rec = oauthTokens.get(rtHash);
        if (!rec || rec.type !== 'refresh' || (rec.exp && rec.exp < Date.now())) {
          if (rec && rec.exp && rec.exp < Date.now()) { oauthTokens.delete(rtHash); saveOAuth(); }
          return sendJson(res, 401, { error: 'invalid_grant', error_description: 'Unknown or expired refresh token' });
        }
        const client = oauthClients.get(rec.clientId);
        if (!client) return sendJson(res, 401, { error: 'invalid_client', error_description: 'Client no longer registered' });
        if (clientId && clientId !== rec.clientId) return sendJson(res, 401, { error: 'invalid_client', error_description: 'Client ID mismatch' });
        if (client.authMethod !== 'none' && !safeEqual(sha256hex(secret), client.secretHash)) {
          return sendJson(res, 401, { error: 'invalid_client', error_description: 'Client secret mismatch' });
        }
        oauthTokens.delete(rtHash);
        return sendJson(res, 200, mintTokens(rec.clientId));
      }
      const code = form.get('code') || '';
      const rec = oauthCodes.get(code);
      if (code) oauthCodes.delete(code);
      if (!rec || rec.exp < Date.now()) return sendJson(res, 401, { error: 'invalid_grant', error_description: 'Unknown or expired code' });
      if (!clientId || rec.clientId !== clientId) return sendJson(res, 401, { error: 'invalid_grant', error_description: 'client_id is required and must match authorization code' });
      const redirectUri = form.get('redirect_uri') || '';
      if (!redirectUri || redirectUri !== rec.redirectUri) return sendJson(res, 401, { error: 'invalid_grant', error_description: 'redirect_uri is required and must match authorization code' });
      if (!rec.challenge || rec.method !== 'S256') return sendJson(res, 401, { error: 'invalid_grant', error_description: 'S256 PKCE is required' });
      const verifier = form.get('code_verifier') || '';
      const pkceOk = !!verifier && safeEqual(crypto.createHash('sha256').update(verifier).digest('base64url'), rec.challenge);
      const client = oauthClients.get(rec.clientId);
      if (!client) return sendJson(res, 401, { error: 'invalid_client', error_description: 'Client no longer registered' });
      const secretOk = client.authMethod === 'none' ? true : safeEqual(sha256hex(secret), client.secretHash);
      if (!pkceOk || !secretOk) return sendJson(res, 401, { error: 'invalid_client', error_description: 'PKCE verifier or client secret mismatch' });
      return sendJson(res, 200, mintTokens(rec.clientId));
    }

    // Dashboard & control plane
    if (req.method === 'GET' && (url.pathname === '/' || url.pathname === '/dashboard')) {
      const nonce = crypto.randomBytes(16).toString('base64');
      res.writeHead(200, {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'no-store',
        'X-Frame-Options': 'DENY',
        'X-Content-Type-Options': 'nosniff',
        'Referrer-Policy': 'no-referrer',
        'Cross-Origin-Resource-Policy': 'same-origin',
        'Content-Security-Policy': `default-src 'self'; script-src 'nonce-${nonce}'; style-src 'nonce-${nonce}'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'`
      });
      return res.end(
        DASHBOARD_HTML
          .replace('__FXCKMCP_ADMIN__', ADMIN_SECRET)
          .replace(/__FXCKMCP_NONCE__/g, nonce)
      );
    }
    if (req.method === 'GET' && url.pathname === '/api/dashboard') {
      return sendJson(res, 200, dashboardData());
    }
    if (req.method === 'GET' && url.pathname === '/api/status') {
      const d = dashboardData();
      return sendJson(res, 200, { status: d.status, version: d.version, project: d.project, toolsCount: d.toolsCount, sseSessions: d.sseSessions, mcpSessions: d.mcpSessions, uptimeSec: d.uptimeSec });
    }
    if (req.method === 'GET' && url.pathname === '/api/tools') {
      const items = toolList().map((t) => {
        const meta = TOOLS.find((x) => x.name === t.name);
        const blocked = (meta && meta.write && READ_ONLY) || (meta && meta.shell && DISABLE_SHELL);
        return {
          name: t.name,
          description: t.description,
          kind: meta && meta.shell ? 'shell' : (meta && meta.write ? 'write' : 'read'),
          blocked: Boolean(blocked),
          annotations: t.annotations
        };
      });
      return sendJson(res, 200, { count: items.length, readOnly: READ_ONLY, disableShell: DISABLE_SHELL, skipJail: SKIP_JAIL, tools: items });
    }
    if (req.method === 'GET' && url.pathname === '/api/diagnostics') {
      const checkBin = (bin, binArgs) => {
        try {
          const r = spawnSync(bin, binArgs, { encoding: 'utf8', timeout: 4000, windowsHide: true });
          if (r.error || r.status !== 0) return { ok: false, detail: 'Not installed or not in PATH' };
          return { ok: true, detail: String(r.stdout || r.stderr || '').trim().split(/\r?\n/)[0] || 'Available' };
        } catch {
          return { ok: false, detail: 'Not available' };
        }
      };
      const gitCheck = checkBin('git', ['--version']);
      const tsCheck = checkBin('tailscale', ['version']);
      const cfBin = cloudflaredPath();
      const cfInstalled = fs.existsSync(cfBin);
      const checks = [
        { id: 'node', label: 'Node.js Runtime', status: Number(process.versions.node.split('.')[0]) >= 18 ? 'pass' : 'fail', detail: `v${process.versions.node} (${process.platform}/${process.arch})` },
        { id: 'server', label: 'Loopback Server', status: 'pass', detail: `127.0.0.1:${PORT} (PID ${process.pid}, uptime ${Math.floor((Date.now() - startedAt) / 1000)}s)` },
        { id: 'tunnel', label: 'Remote HTTPS Tunnel', status: publicUrl ? 'pass' : (tunnelMode === 'none' ? 'info' : 'warn'), detail: publicUrl ? `${tunnelMode} active (${publicUrl})` : (tunnelMode === 'none' ? 'Localhost only (switch to Tailscale Funnel for web AIs)' : (tunnelError || `Starting ${tunnelMode}...`)) },
        { id: 'tailscale', label: 'Tailscale CLI', status: tsCheck.ok ? 'pass' : 'warn', detail: tsCheck.ok ? tsCheck.detail : 'Not found — install from tailscale.com/download for a permanent URL' },
        { id: 'cloudflared', label: 'Cloudflare Tunnel Binary', status: cfInstalled ? 'pass' : 'info', detail: cfInstalled ? 'Cached locally' : 'Auto-downloads on first Cloudflare Quick launch' },
        { id: 'git', label: 'Git CLI (for Git Tools)', status: gitCheck.ok ? 'pass' : 'warn', detail: gitCheck.detail },
        { id: 'jail', label: 'Folder Jail Security', status: SKIP_JAIL ? 'warn' : 'pass', detail: SKIP_JAIL ? 'Disabled (Full PC Mode)' : `Enforced on ${projectRoot}` },
        { id: 'shell', label: 'Shell Execution', status: DISABLE_SHELL ? 'pass' : 'info', detail: DISABLE_SHELL ? 'OFF (Safe default)' : 'ON (55s timeout cap active)' },
        { id: 'autostart', label: '24x7 Auto-Start Service', status: isAutostartInstalled() ? 'pass' : 'info', detail: isAutostartInstalled() ? 'Installed for boot startup' : 'Not installed (optional — run install-autostart)' }
      ];
      return sendJson(res, 200, { ok: true, timestamp: new Date().toISOString(), checks });
    }
    if (req.method === 'POST' && url.pathname === '/api/set-project') {
      const { path: p } = await readJsonBody(req);
      try { setProject(p); return sendJson(res, 200, { success: true, project: projectRoot }); }
      catch (err) { return sendJson(res, 400, { success: false, error: err.message }); }
    }
    if (req.method === 'POST' && url.pathname === '/api/pick-folder') {
      const ac = new AbortController();
      req.on('close', () => { if (!res.writableEnded) ac.abort(); });
      const result = await pickFolderNative({ signal: ac.signal });
      if (result.status === 'ok') {
        try { setProject(result.path); return sendJson(res, 200, { success: true, status: 'ok', project: projectRoot }); }
        catch (err) { return sendJson(res, 400, { success: false, status: 'error', error: err.message }); }
      }
      return sendJson(res, 200, { success: false, status: result.status, error: result.error || null });
    }
    if (req.method === 'POST' && url.pathname === '/api/set-tunnel') {
      const { mode } = await readJsonBody(req);
      try {
        await setTunnel(mode);
        return sendJson(res, 200, { success: !tunnelError, tunnelMode, publicUrl: publicUrl || null, error: tunnelError || null });
      } catch (err) {
        return sendJson(res, 200, { success: false, tunnelMode, error: err.message });
      }
    }
    if (req.method === 'POST' && url.pathname === '/api/set-public-url') {
      const { url: u } = await readJsonBody(req);
      const clean = String(u || '').trim().replace(/\/+$/, '');
      if (!/^https:\/\//.test(clean)) return sendJson(res, 400, { success: false, error: 'url must be https://...' });
      publicUrl = clean;
      return sendJson(res, 200, { success: true, publicUrl });
    }
    if (req.method === 'POST' && url.pathname === '/api/preset') {
      const { preset } = await readJsonBody(req);
      if (preset === 'readonly') { READ_ONLY = true; DISABLE_SHELL = true; SKIP_JAIL = false; }
      else if (preset === 'coding') { READ_ONLY = false; DISABLE_SHELL = false; SKIP_JAIL = false; }
      else if (preset === 'fullpc') { READ_ONLY = false; DISABLE_SHELL = false; SKIP_JAIL = true; }
      else return sendJson(res, 400, { success: false, error: 'Unknown preset: ' + preset });
      return sendJson(res, 200, { success: true, readOnly: READ_ONLY, disableShell: DISABLE_SHELL, skipJail: SKIP_JAIL });
    }
    if (req.method === 'GET' && url.pathname === '/api/settings') {
      return sendJson(res, 200, { readOnly: READ_ONLY, disableShell: DISABLE_SHELL, skipJail: SKIP_JAIL, autoApprove: AUTO_APPROVE });
    }
    if (req.method === 'POST' && url.pathname === '/api/settings') {
      const body = await readJsonBody(req);
      if (typeof body.readOnly === 'boolean') READ_ONLY = body.readOnly;
      if (typeof body.disableShell === 'boolean') DISABLE_SHELL = body.disableShell;
      if (typeof body.skipJail === 'boolean') SKIP_JAIL = body.skipJail;
      if (typeof body.autoApprove === 'boolean') AUTO_APPROVE = body.autoApprove;
      return sendJson(res, 200, { success: true, readOnly: READ_ONLY, disableShell: DISABLE_SHELL, skipJail: SKIP_JAIL, autoApprove: AUTO_APPROVE });
    }
    if (req.method === 'POST' && url.pathname === '/api/stop-job') {
      const { id } = await readJsonBody(req);
      const job = jobs.get(id);
      if (!job) return sendJson(res, 404, { success: false, error: 'Unknown job' });
      killJob(job);
      job.status = 'stopped';
      return sendJson(res, 200, { success: true });
    }

    // Direct convenience tool call
    if (req.method === 'POST' && url.pathname === '/call') {
      const { name, arguments: toolArgs } = await readJsonBody(req);
      try { return sendJson(res, 200, { success: true, result: await callTool(name, toolArgs) }); }
      catch (err) { return sendJson(res, 400, { success: false, error: err.message }); }
    }

    // Streamable HTTP MCP endpoint
    if (url.pathname === '/mcp' && req.method === 'POST') {
      const reqStart = Date.now();
      if (req.socket) { req.socket.setNoDelay(true); req.socket.setKeepAlive(true, 10000); }
      req.on('aborted', () => logEvent('WARN', `CLIENT_ABORT POST /mcp after ${Date.now() - reqStart}ms`));
      res.on('close', () => { if (!res.writableEnded) logEvent('WARN', `CLIENT_CLOSE_EARLY POST /mcp after ${Date.now() - reqStart}ms`); });
      const raw = await readBody(req);
      const inBytes = Buffer.byteLength(raw || '', 'utf8');
      let parsed;
      try { parsed = JSON.parse(raw || '{}'); } catch {
        logEvent('WARN', `MCP_POST parse_error in=${inBytes}B ${Date.now() - reqStart}ms`);
        return sendJson(res, 400, { jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } });
      }
      const messages = Array.isArray(parsed) ? parsed : [parsed];
      const methodsLabel = messages.map((m) => m && m.method ? (m.params && m.params.name ? `${m.method}:${m.params.name}` : m.method) : 'unknown').join(',');
      const isInit = messages.some((m) => m && m.method === 'initialize');
      let sessionId = req.headers['mcp-session-id'];
      if (isInit) {
        sessionId = crypto.randomBytes(16).toString('hex');
        while (mcpSessions.size >= MAX_MCP_SESSIONS) {
          const oldest = mcpSessions.keys().next().value;
          if (!oldest) break;
          mcpSessions.delete(oldest);
        }
        mcpSessions.set(sessionId, { createdAt: Date.now() });
      } else if (sessionId && !mcpSessions.has(sessionId)) {
        return sendJson(res, 404, { jsonrpc: '2.0', id: null, error: { code: -32001, message: 'Session not found' } });
      }
      const outs = [];
      for (const m of messages) {
        const out = await handleRpc(m);
        if (out) outs.push(out);
      }
      if (!outs.length) {
        logEvent('MCP', `POST ${methodsLabel} in=${inBytes}B -> 202 ${Date.now() - reqStart}ms`);
        res.writeHead(202);
        return res.end();
      }
      const payload = Array.isArray(parsed) ? outs : outs[0];
      const body = JSON.stringify(payload);
      const rawBuf = Buffer.from(body, 'utf8');
      const acceptEnc = String(req.headers['accept-encoding'] || '');
      let wireBuf = rawBuf;
      const headers = { 'Content-Type': 'application/json', Connection: 'keep-alive', Vary: 'Accept-Encoding' };
      if (rawBuf.length > 1024 && /\bgzip\b/i.test(acceptEnc)) {
        wireBuf = zlib.gzipSync(rawBuf, { level: 3 });
        headers['Content-Encoding'] = 'gzip';
        gzipResponses++;
        gzipRawBytes += rawBuf.length;
        gzipWireBytes += wireBuf.length;
      }
      headers['Content-Length'] = wireBuf.length;
      if (sessionId) headers['Mcp-Session-Id'] = sessionId;
      res.writeHead(200, headers);
      res.end(wireBuf);
      const encTag = headers['Content-Encoding'] ? ` gz=${wireBuf.length}B` : '';
      logEvent('MCP', `POST ${methodsLabel} in=${inBytes}B out=${rawBuf.length}B${encTag} -> 200 ${Date.now() - reqStart}ms`);
      return;
    }

    if (url.pathname === '/mcp' && req.method === 'GET') {
      const accept = req.headers.accept || '';
      if (!accept.includes('text/event-stream')) {
        return sendJson(res, 200, {
          status: 'online',
          service: 'FxckMcp',
          version: VERSION,
          protocolVersion: '2025-03-26',
          toolsCount: toolList().length,
          tools: toolList().map((t) => t.name)
        });
      }
      const mcpSessionId = req.headers['mcp-session-id'];
      if (mcpSessionId && !mcpSessions.has(mcpSessionId)) {
        return sendJson(res, 404, { error: 'Session not found' });
      }
      req.setTimeout(0);
      res.setTimeout(0);
      if (req.socket) { req.socket.setTimeout(0); req.socket.setKeepAlive(true, 10000); req.socket.setNoDelay(true); }
      pruneSseSessions();
      res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache, no-transform', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
      const sseId = mcpSessionId || crypto.randomBytes(16).toString('hex');
      res.write(`: connected\n\n`);
      sseSessions.set(sseId, res);
      let cleaned = false;
      const cleanup = (reason = 'close') => {
        if (cleaned) return;
        cleaned = true;
        clearInterval(ping);
        sseSessions.delete(sseId);
        sseCleanups.delete(sseId);
        try { if (!res.writableEnded) res.end(); } catch {}
        logEvent('SSE', `CLOSE /mcp id=${sseId.slice(0, 8)} reason=${reason} active=${sseSessions.size}`);
      };
      sseCleanups.set(sseId, cleanup);
      const ping = setInterval(() => {
        if (res.writableEnded || res.destroyed) return cleanup('ended');
        try {
          res.write(': ping\n\n');
        } catch { cleanup('ping-err'); }
      }, 15000);
      logEvent('SSE', `OPEN /mcp id=${sseId.slice(0, 8)} active=${sseSessions.size}`);
      req.on('close', () => cleanup('req-close'));
      req.on('aborted', () => cleanup('req-abort'));
      res.on('close', () => cleanup('res-close'));
      res.on('error', () => cleanup('res-err'));
      if (req.socket) req.socket.on('error', () => cleanup('sock-err'));
      return;
    }

    if (url.pathname === '/mcp' && req.method === 'DELETE') {
      const sessionId = req.headers['mcp-session-id'];
      if (sessionId) mcpSessions.delete(sessionId);
      res.writeHead(200);
      return res.end();
    }

    if (req.method === 'GET' && url.pathname === '/sse') {
      req.setTimeout(0);
      res.setTimeout(0);
      if (req.socket) { req.socket.setTimeout(0); req.socket.setKeepAlive(true, 10000); req.socket.setNoDelay(true); }
      pruneSseSessions();
      const sessionId = crypto.randomBytes(8).toString('hex');
      res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache, no-transform', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
      sseSessions.set(sessionId, res);
      const sseToken = crypto.randomBytes(16).toString('hex');
      sseSessionTokens.set(sessionId, sseToken);
      const q = TOKEN ? `?token=${sseToken}&sessionId=${sessionId}` : `?sessionId=${sessionId}`;
      res.write(`event: endpoint\ndata: /messages${q}\n\n`);
      let cleaned = false;
      const cleanup = (reason = 'close') => {
        if (cleaned) return;
        cleaned = true;
        clearInterval(ping);
        sseSessions.delete(sessionId);
        sseSessionTokens.delete(sessionId);
        sseCleanups.delete(sessionId);
        try { if (!res.writableEnded) res.end(); } catch {}
        logEvent('SSE', `CLOSE /sse id=${sessionId} reason=${reason} active=${sseSessions.size}`);
      };
      sseCleanups.set(sessionId, cleanup);
      const ping = setInterval(() => {
        if (res.writableEnded || res.destroyed) return cleanup('ended');
        try { res.write(': ping\n\n'); } catch { cleanup('ping-err'); }
      }, 15000);
      logEvent('SSE', `OPEN /sse id=${sessionId} active=${sseSessions.size}`);
      req.on('close', () => cleanup('req-close'));
      req.on('aborted', () => cleanup('req-abort'));
      res.on('close', () => cleanup('res-close'));
      res.on('error', () => cleanup('res-err'));
      if (req.socket) req.socket.on('error', () => cleanup('sock-err'));
      return;
    }

    if (req.method === 'POST' && url.pathname === '/messages') {
      const sessionId = url.searchParams.get('sessionId');
      const sse = sessionId ? sseSessions.get(sessionId) : null;
      if (!sse) return sendJson(res, 404, { error: 'Unknown or closed SSE sessionId' });
      const msg = await readJsonBody(req);
      const out = await handleRpc(msg);
      if (out) {
        try { sse.write(`event: message\ndata: ${JSON.stringify(out)}\n\n`); }
        catch { const fn = sseCleanups.get(sessionId); if (fn) fn('messages-write-err'); }
      }
      res.writeHead(202);
      return res.end();
    }

    return sendJson(res, 404, { error: 'Not found' });
  } catch (err) {
    const code = (err && err.statusCode >= 400 && err.statusCode < 600) ? err.statusCode : 500;
    logEvent('ERROR', `${req.method} ${url.pathname} -> ${code}: ${err && err.message}`);
    if (err && err.closeConnection) {
      res.setHeader('Connection', 'close');
      sendJson(res, code, { error: err.message || 'Payload too large' });
      try { req.destroy(); } catch {}
      return;
    }
    return sendJson(res, code, { error: err ? err.message : 'Internal server error' });
  }
});

server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') {
    console.error(`Port ${PORT} is already in use — FxckMcp may already be running. Stop the old instance or pass --port <n>.`);
    process.exit(1);
  }
  throw err;
});

server.keepAliveTimeout = 120000;
server.headersTimeout = 125000;
server.requestTimeout = 310000;

function ensureFunnelPeriodic() {
  if (tunnelMode !== 'funnel') return;
  execFile('tailscale', ['funnel', 'status'], { windowsHide: true, timeout: 10000 }, (err, stdout) => {
    const out = String(stdout || '');
    if (err || !out.includes(`127.0.0.1:${PORT}`)) {
      logEvent('WARN', `Funnel check missing 127.0.0.1:${PORT} — re-applying tailscale funnel --bg ${PORT}`);
      execFile('tailscale', ['funnel', '--bg', String(PORT)], { windowsHide: true, timeout: 15000 }, () => {
        execFile('tailscale', ['status', '--json'], { windowsHide: true, timeout: 10000 }, (_e2, stOut) => {
          try {
            const dnsName = JSON.parse(stOut || '{}').Self?.DNSName?.replace(/\.$/, '') || '';
            if (dnsName) {
              publicUrl = 'https://' + dnsName;
              saveConfig({ tunnel: 'funnel', publicUrl });
            }
          } catch {}
        });
      });
    }
  });
}

const shutdown = () => {
  for (const fn of sseCleanups.values()) { try { fn('shutdown'); } catch {} }
  for (const job of jobs.values()) { if (job.status === 'running') killJob(job); }
  stopTunnel();
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 1500).unref();
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

server.listen(PORT, '127.0.0.1', () => {
  logEvent('INFO', `Server listening on 127.0.0.1:${PORT} project=${projectRoot} tunnel=${tunnelMode} publicUrl=${publicUrl || '(pending)'}`);
  console.log(`FxckMcp v${VERSION} listening on http://127.0.0.1:${PORT} — project: ${projectRoot}`);
  startTunnel(tunnelMode).catch((err) => { tunnelError = err.message; logEvent('ERROR', 'startTunnel: ' + err.message); });
  if (tunnelMode === 'funnel') setInterval(ensureFunnelPeriodic, 60000).unref();
  if (SKIP_JAIL) console.log('WARNING: --dangerously-skip-jail is ON. The AI can access the entire machine.');
});
