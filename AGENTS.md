# AGENTS.md — Guide for AI Coding Agents Working on FxckMcp

## Project Overview
**FxckMcp** (`zackruce/fxckmcp`) is a zero-dependency Node.js (>= 18) MCP server and local dark-mode web dashboard that gives browser-based AI clients (**Claude Web**, **ChatGPT**, **Gemini Web**) safe, controlled access to a local PC over MCP (Streamable HTTP + legacy SSE + OAuth 2.1 with PKCE).

## Repository Layout
- `fxckmcp.js` — CLI entrypoint & launcher (`fxckmcp [folder]`, `doctor`, `status`, `url`, `tools`, `logs`, `install-autostart`, `uninstall-autostart`).
- `server.js` — Hardened HTTP/MCP server, 27 built-in tools, folder jail, SSRF guard, OAuth 2.1 + PKCE, gzip compression, rotating logs, `/api/diagnostics`, Tailscale Funnel & Cloudflare Quick Tunnel manager.
- `dashboard.js` — Embedded dark-mode HTML/CSS/JS web dashboard (loopback-only, strict nonce CSP, 3-step onboarding strip, Connect Your AI wizard for Claude Web / ChatGPT / Gemini Web & Stitch / Tailscale Funnel, category-filterable MCP tools, and one-click diagnostics).
- `scripts/` — Windows `.bat`, PowerShell 24x7 watchdog (`fxckmcp-watchdog.ps1`), and silent `.vbs` launcher.
- `install.ps1` / `install.sh` — One-line installers for Windows and macOS/Linux.
- `test/stress_test.js` — End-to-end functional, security, OAuth, SSE, and high-concurrency stress-test suite.
- `docs/` — Custom SVG banner, architecture diagram, and benchmark chart.

## Non-Negotiable Constraints
1. **Zero npm runtime dependencies.** Everything must run on pure Node.js 18+ built-in modules (`http`, `https`, `fs`, `path`, `child_process`, `os`, `crypto`, `dns`, `zlib`, `net`).
2. **Fail closed on auth & admin plane.** Never run unauthenticated; never expose `/` or `/api/*` through a tunnel (must require loopback Host + no proxy headers + per-process `x-fxckmcp-admin` secret).
3. **Shell OFF by default, Folder Jail ON by default.** Never weaken default safety postures.
4. **Verify every change** by running `npm test` (`node test/stress_test.js`) and ensuring 100% pass with 0 errors.
