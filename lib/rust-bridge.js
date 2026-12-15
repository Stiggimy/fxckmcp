/*
 * FxckMcp — Rust Core Bridge (lib/rust-bridge.js)
 *
 * Manages a persistent NDJSON worker process for `fxckmcp-core` with
 * sub-millisecond IPC, automatic crash recovery, and zero-friction fallback
 * to pure Node.js when the native binary is unavailable or disabled.
 */
'use strict';

const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const BIN_NAME = process.platform === 'win32' ? 'fxckmcp-core.exe' : 'fxckmcp-core';

function findRustBinary(baseDir) {
  if (process.env.FXCKMCP_NO_RUST === '1') return null;
  const fxckHome = process.env.FXCKMCP_HOME || path.join(os.homedir(), '.fxckmcp');
  const candidates = [
    process.env.FXCKMCP_RUST_BIN,
    path.join(baseDir, 'bin', BIN_NAME),
    path.join(baseDir, 'rust-core', 'target', 'release', BIN_NAME),
    path.join(baseDir, 'rust-core', 'target', 'debug', BIN_NAME),
    path.join(fxckHome, 'bin', BIN_NAME)
  ].filter(Boolean);

  for (const p of candidates) {
    try {
      const st = fs.statSync(p);
      if (st.isFile()) return p;
    } catch {}
  }
  return null;
}

function createRustBridge(baseDir, logEvent = () => {}) {
  let binPath = findRustBinary(baseDir);
  let child = null;
  let lineBuf = '';
  let reqSeq = 0;
  let callsOk = 0;
  let callsFailed = 0;
  let restartCount = 0;
  let shuttingDown = false;
  const pending = new Map();

  function failAll(reason) {
    for (const [id, entry] of pending) {
      clearTimeout(entry.timer);
      entry.reject(new Error(reason));
      pending.delete(id);
    }
  }

  function ensureWorker() {
    if (shuttingDown) return null;
    if (child && !child.killed && child.exitCode === null) return child;
    if (!binPath) binPath = findRustBinary(baseDir);
    if (!binPath) return null;
    try {
      const proc = spawn(binPath, ['--worker'], {
        stdio: ['pipe', 'pipe', 'pipe'],
        windowsHide: true
      });
      lineBuf = '';
      proc.stdout.setEncoding('utf8');
      proc.stdout.on('data', (chunk) => {
        lineBuf += chunk;
        let nl;
        while ((nl = lineBuf.indexOf('\n')) >= 0) {
          const line = lineBuf.slice(0, nl).trim();
          lineBuf = lineBuf.slice(nl + 1);
          if (!line) continue;
          let msg;
          try { msg = JSON.parse(line); } catch { continue; }
          const entry = pending.get(msg.id);
          if (!entry) continue;
          clearTimeout(entry.timer);
          pending.delete(msg.id);
          if (msg.ok) {
            callsOk++;
            entry.resolve(msg.data);
          } else {
            callsFailed++;
            entry.reject(new Error(msg.error || 'Rust core error'));
          }
        }
      });
      proc.stderr.on('data', () => {});
      proc.stdin.on('error', () => {});
      proc.on('exit', (code, signal) => {
        if (child === proc) child = null;
        if (!shuttingDown) {
          restartCount++;
          logEvent('WARN', `Rust core worker exited (code=${code}, signal=${signal})`);
          failAll(`Rust worker exited (code=${code})`);
        }
      });
      proc.on('error', (err) => {
        if (child === proc) child = null;
        logEvent('WARN', `Rust core spawn error: ${err.message}`);
        failAll(`Rust worker error: ${err.message}`);
      });
      child = proc;
      return proc;
    } catch (err) {
      logEvent('WARN', `Rust core unavailable: ${err.message}`);
      return null;
    }
  }

  function call(op, args = {}, timeoutMs = 15000) {
    const proc = ensureWorker();
    if (!proc || !proc.stdin || !proc.stdin.writable) {
      return Promise.reject(new Error('Rust core unavailable'));
    }
    const id = ++reqSeq;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        pending.delete(id);
        callsFailed++;
        // Kill a wedged synchronous worker so subsequent requests restart cleanly
        if (child === proc && !proc.killed) {
          child = null;
          try { proc.kill(); } catch {}
        }
        reject(new Error(`Rust core timeout on ${op} (${timeoutMs}ms)`));
      }, timeoutMs);
      pending.set(id, { resolve, reject, timer });
      try {
        proc.stdin.write(JSON.stringify({ id, op, args }) + '\n');
      } catch (err) {
        clearTimeout(timer);
        pending.delete(id);
        callsFailed++;
        reject(err);
      }
    });
  }

  async function tryCall(op, args = {}, timeoutMs = 15000) {
    if (!binPath && !(binPath = findRustBinary(baseDir))) return null;
    try {
      return await call(op, args, timeoutMs);
    } catch {
      return null;
    }
  }

  function status() {
    if (!binPath) binPath = findRustBinary(baseDir);
    return {
      available: Boolean(binPath),
      active: Boolean(child && !child.killed && child.exitCode === null),
      binary: binPath ? path.basename(binPath) : null,
      callsOk,
      callsFailed,
      restarts: restartCount
    };
  }

  function shutdown() {
    shuttingDown = true;
    failAll('Shutting down');
    if (child && !child.killed) {
      try { child.stdin.end(); } catch {}
      try { child.kill(); } catch {}
    }
    child = null;
  }

  // Warm up eagerly if binary exists so first call has sub-ms latency
  if (binPath) ensureWorker();

  return { call, tryCall, status, shutdown };
}

module.exports = { createRustBridge, findRustBinary };
