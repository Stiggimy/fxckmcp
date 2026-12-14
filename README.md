<p align="center">
  <img src="docs/banner.svg" alt="FxckMcp — Give Claude Web, ChatGPT, and Gemini Web safe, instant access to your PC over MCP" width="100%" />
</p>

<p align="center">
  <a href="https://github.com/zackruce/fxckmcp/releases/latest"><img src="https://img.shields.io/badge/Release-v1.2.0-22c55e.svg?logo=github&logoColor=white" alt="Release v1.2.0"></a>
  <a href="AGENTS.md"><img src="https://img.shields.io/badge/AI%20Ready-AGENTS.md%20%7C%20llms.txt-a855f7.svg" alt="AI Ready"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-7c5cff.svg" alt="MIT License"></a>
  <img src="https://img.shields.io/badge/Node.js-%3E%3D18-10b981.svg" alt="Node.js 18+">
  <img src="https://img.shields.io/badge/Dependencies-Zero-22d3ee.svg" alt="Zero Dependencies">
  <img src="https://img.shields.io/badge/MCP-Streamable%20HTTP%20%2B%20SSE%20%2B%20OAuth%202.1-f59e0b.svg" alt="MCP Protocol">
  <img src="https://img.shields.io/badge/Stress%20Test-1%2C791%20req%2Fs%20%7C%200%20errors-10b981.svg" alt="Benchmarks">
</p>

<p align="center">
  <a href="#download--releases">Download &amp; Releases</a> &bull;
  <a href="#60-second-quick-start">Quick Start</a> &bull;
  <a href="#tailscale-funnel-vs-cloudflare-quick-tunnel-read-this-first">Tailscale vs. Cloudflare</a> &bull;
  <a href="#connecting-your-web-ai-step-by-step">Connect Web AI</a> &bull;
  <a href="#security-model--quick-preset-modes">Security</a> &bull;
  <a href="#stress-test--compression-benchmarks">Benchmarks</a> &bull;
  <a href="AGENTS.md">AGENTS.md</a> &bull;
  <a href="llms.txt">llms.txt</a>
</p>

# FxckMcp

**Give Claude Web, ChatGPT, and Gemini Web safe, instant access to your PC — without installing Claude Code, Codex, or a heavy AI IDE.**

Most people already pay for Claude, ChatGPT, or Gemini in their browser. You shouldn't need another CLI subscription, a complicated IDE setup, or 400 npm packages just to let your AI read your files, edit code, inspect `git diff`, or run tests on your computer.

**FxckMcp** is a single, zero-dependency Node.js bridge with a built-in dark-mode dashboard. Start it in 10 seconds, paste one link into your browser AI, and you're done.

---

## Why FxckMcp?

- **Built for Browser AI Users:** Works out of the box with **Claude Web** (`claude.ai`), **ChatGPT** (`chatgpt.com`), and **Gemini Web** over MCP (Streamable HTTP `/mcp`, legacy `/sse`, and OAuth 2.1 + PKCE).
- **Zero Dependencies:** Pure Node.js 18+ standard library. No `npm install`, no build step, no supply-chain bloat.
- **Safe by Default:** Files are locked inside your chosen **Folder Jail** (symlink and path-traversal hardened), **Shell is OFF by default**, and the **Dashboard is loopback-only** (`127.0.0.1`, never exposed through any tunnel).
- **24x7 Headless Boot Startup:** One command (`fxckmcp install-autostart --funnel`) sets up silent background startup on Windows, macOS, or Linux with automatic crash recovery and zero console windows.
- **Hardened Transport:** Gzip compression (**91% payload reduction**), `TCP_NODELAY`, SSE keep-alives, 50 MB body limit, rotating logs, and a 55-second shell timeout tuned to beat Gemini Web's 60-second `DEADLINE_EXCEEDED` cutoff.

---

## Architecture

<p align="center">
  <img src="docs/architecture.svg" alt="FxckMcp Architecture and Security Boundary" width="100%" />
</p>

<details>
<summary><strong>🗺️ Expand Interactive Mermaid Architecture Flowchart</strong></summary>

<br />

```mermaid
flowchart LR
    A[Claude Web / ChatGPT / Gemini Web] -->|HTTPS + Bearer or OAuth 2.1| B{Encrypted Tunnel}
    B -->|Recommended 24x7| C[Tailscale Funnel<br/>Permanent URL Forever]
    B -->|Zero-Account Trial| D[Cloudflare Quick Tunnel<br/>Temporary URL]
    C --> E[FxckMcp Local Server<br/>127.0.0.1:9494]
    D --> E
    E --> F[Security Guardrails<br/>Folder Jail + Shell Opt-In + SSRF Block]
    F --> G[27 Local PC Tools<br/>Files, Tree, Search, Git, Shell, Jobs]
    H[Local Browser Only] -->|Loopback + Admin Secret| I[Dark-Mode Dashboard]
    I --> E
```

</details>

---

## Download & Releases

Download a standalone release archive directly from **[GitHub Releases (v1.2.0)](https://github.com/zackruce/fxckmcp/releases/latest)** (zero npm dependencies, just unzip and run with Node.js 18+):

- **[`v1.2.0` Release & Source Archives](https://github.com/zackruce/fxckmcp/releases/tag/v1.2.0)** (Windows / macOS / Linux)

> **Prefer automated setup?** Give `https://github.com/zackruce/fxckmcp` to your local AI and ask it to clone and set it up on your PC (it will follow [`AGENTS.md`](AGENTS.md)).

---

## 60-Second Quick Start

<p align="center">
  <img src="docs/terminal.svg" alt="FxckMcp CLI Quickstart and 24x7 Headless Startup Showcase" width="100%" />
</p>

### Prerequisite
Install **Node.js 18 or newer** from [nodejs.org](https://nodejs.org/). That's it.

### Option A — One-Line Install

**Windows (PowerShell):**
```powershell
irm https://raw.githubusercontent.com/zackruce/fxckmcp/main/install.ps1 | iex
```

**macOS / Linux:**
```bash
curl -fsSL https://raw.githubusercontent.com/zackruce/fxckmcp/main/install.sh | bash
```

### Option B — Clone & Run Directly

```bash
git clone https://github.com/zackruce/fxckmcp.git
cd fxckmcp
node fxckmcp.js doctor          # Check Node, Git, Tailscale, port availability
node fxckmcp.js . --cloudflare  # Try instantly with zero accounts (or --funnel for permanent URL)
```

Your browser will automatically open the local dark-mode dashboard at `http://127.0.0.1:9494/`. Copy the **MCP URL** at the top and paste it into Claude, ChatGPT, or Gemini.

---

## Tailscale Funnel vs. Cloudflare Quick Tunnel (Read This First!)

FxckMcp supports two free ways to give your browser AI a secure HTTPS link to your PC. **Choose the right one for how you work:**

| Feature | Tailscale Funnel (**Recommended**) | Cloudflare Quick Tunnel (Instant Trial) |
| :--- | :--- | :--- |
| **Account Required?** | Free personal Tailscale account (2-minute setup) | **None** — works in 10 seconds |
| **URL Stability** | **1 Permanent URL Forever** (`https://<pc>.<tailnet>.ts.net/mcp/<token>`) | **New random URL every restart** (`*.trycloudflare.com`) |
| **Re-pasting in Claude / ChatGPT / Gemini** | **Never** — survives restarts & PC reboots | Every single time you restart FxckMcp |
| **AI Provider Reliability** | Rock-solid (no bot challenges) | Cloudflare occasionally blocks AI cloud IPs |
| **24x7 Headless Boot Startup** | **Yes** — true set-and-forget | Not recommended (URL changes after reboot) |
| **Cost** | Free (Tailscale Personal plan) | Free |

> **TL;DR for beginners:** Use `--cloudflare` if you just want to test FxckMcp right now in 10 seconds. As soon as you like it, spend 2 minutes setting up **Tailscale Funnel** so you never have to copy-paste a connector URL again.

<details open>
<summary><strong>🧭 Beginner Step-by-Step: Setting Up Tailscale Funnel (2 Minutes)</strong></summary>

<br />

1. Download and install Tailscale from **[tailscale.com/download](https://tailscale.com/download)** and sign in with Google, GitHub, or Microsoft.
2. Open the **[Tailscale Admin Console -> DNS](https://login.tailscale.com/admin/dns)** and turn on **MagicDNS** and **HTTPS Certificates**.
3. Open a terminal and run:
   ```bash
   tailscale funnel --bg 9494
   ```
   *(If Tailscale prints a link to enable Funnel on your tailnet, click it once and click **Enable**.)*
4. Start FxckMcp in Funnel mode:
   ```bash
   node fxckmcp.js . --funnel
   ```
5. Copy the permanent `https://<your-pc>.<your-tailnet>.ts.net/mcp/<token>` URL from the FxckMcp dashboard. It will **never change again**.

</details>

---

## Connecting Your Web AI (Step-by-Step)

Once FxckMcp is running, open the local dashboard (`http://127.0.0.1:9494/`), click **Copy MCP URL**, and expand the guide for your AI:

<details open>
<summary><strong>🟠 1. Claude Web (<code>claude.ai</code>)</strong></summary>

<br />

1. Go to **claude.ai** -> **Settings** -> **Connectors** -> **Add custom connector**.
2. Set **Name** to `FxckMcp`.
3. Paste your **MCP URL** into the URL box.
4. Leave OAuth Client ID / Secret blank (authentication is already handled via the token in the URL or automatic OAuth 2.1 discovery) and click **Add**.
5. Open a new chat and say: *"List the files in my current project folder."*

</details>

<details>
<summary><strong>🟢 2. ChatGPT (<code>chatgpt.com</code>)</strong></summary>

<br />

1. Go to **chatgpt.com** -> **Settings** -> **Connectors** (enable **Developer Mode** if shown).
2. Click **Create** / **Add MCP Server** and name it `FxckMcp`.
3. Paste your **MCP URL**.
4. Choose **No Auth** (token is in the URL) or **OAuth** (FxckMcp implements full OAuth 2.1 + PKCE dynamic client registration automatically).
5. Enable `FxckMcp` in a chat and ask ChatGPT to inspect your repo.

</details>

<details>
<summary><strong>🔵 3. Gemini Web</strong></summary>

<br />

1. Open your Gemini MCP connector settings and click **Add MCP Server**.
2. Paste your **MCP URL**.
3. Keep **Auto-Approve Hints** enabled in the FxckMcp dashboard so Gemini can chain read/edit/test calls smoothly without stalling on repetitive confirmation prompts.
4. FxckMcp automatically caps shell commands at **55 seconds** and gzip-compresses responses so Gemini never hits its 60-second `DEADLINE_EXCEEDED` timeout.

</details>

---

## 24x7 Headless Auto-Start (Set & Forget)

Want your PC available to Claude, ChatGPT, or Gemini 24x7 — even after a Windows/macOS/Linux reboot — with **zero terminal windows**?

```bash
# Install 24x7 headless startup (uses Tailscale Funnel by default)
node fxckmcp.js install-autostart /path/to/your/projects --funnel

# Optional: also enable shell commands in jailed coding mode
node fxckmcp.js install-autostart /path/to/your/projects --funnel --enable-shell

# Remove auto-start at any time
node fxckmcp.js uninstall-autostart
```

What this installs per platform:
- **Windows:** A silent `FxckMcp.vbs` entry in your Startup folder launching `scripts/fxckmcp-watchdog.ps1` with a single-instance mutex, zero console windows, local `/health` checks every 15s, and automatic Tailscale Funnel recovery.
- **macOS:** A user `LaunchAgent` (`~/Library/LaunchAgents/com.fxckmcp.agent.plist`) managed by `launchd` with `RunAtLoad` + `KeepAlive`.
- **Linux:** A `systemd --user` service (`~/.config/systemd/user/fxckmcp.service`) with `Restart=always`.

---

## Security Model & Quick Preset Modes

Switch security posture with one click in the dark-mode dashboard (or via CLI flags):

| Preset | File Reads | File Writes / Edits | Shell & Jobs | Folder Jail | Best For |
| :--- | :---: | :---: | :---: | :---: | :--- |
| **Safe Read-Only** | Yes | Blocked | Blocked | **Enforced** | Code reviews, Q&A, exploring unfamiliar repos |
| **Jailed Coding** | Yes | Inside project only | Inside project only | **Enforced** | Day-to-day coding, debugging, running unit tests |
| **Full PC Mode** | Anywhere | Anywhere | Anywhere | Disabled | Power users automating across drives (`--dangerously-skip-jail`) |

<details>
<summary><strong>🛡️ Built-in Security Hardening Details</strong></summary>

<br />

- **Loopback-Only Dashboard:** `/` and `/api/*` reject any request with tunnel/proxy headers (`X-Forwarded-For`, `CF-Ray`, `Tailscale-User-Login`) and require a per-process 256-bit `x-fxckmcp-admin` secret.
- **Symlink & Null-Byte Jail:** `resolveInProject()` resolves real paths and blocks `../`, absolute escapes, symlinks pointing outside the project, and null bytes.
- **Git Internal Write Guard:** When shell is disabled, writes to `.git/config`, `.git/hooks/*`, and `.gitmodules` are blocked to prevent command-execution smuggling.
- **SSRF Protection:** `fetch_url` only allows `https://` and blocks localhost, private RFC1918 IPv4, link-local (`169.254.x.x`), and private IPv6 after DNS resolution.
- **Browser Hardening:** Blocks Private Network Access (PNA) preflights, DNS-rebinding `Host` headers, and cross-site loopback POSTs.

</details>

---

## All 27 Built-In Tools & CLI Reference

<details>
<summary><strong>🧰 Expand All 27 Built-In PC Tools</strong></summary>

<br />

| Category | Tool | Description |
| :--- | :--- | :--- |
| **Files** | `read_file` | Read UTF-8 text file with line numbers + optional `start_line`/`end_line` slicing |
| | `read_files` | Batch-read multiple files in a single round-trip |
| | `write_file` | Create or overwrite a text file (blocked in Read-Only mode) |
| | `write_files` | Batch-write multiple files in one call |
| | `edit_file` | Exact unique snippet replacement (safe diff-style edits) |
| | `multi_edit_file` | Atomic multi-hunk file editor (validates all edits before writing so files are never left half-edited) |
| | `delete_file` | Delete a jailed file or folder (respects Read-Only & git internal guard) |
| | `move_file` | Move or rename a jailed file or folder (respects Read-Only & git internal guard) |
| | `list_directory` | List files and folders with byte sizes |
| | `directory_tree` | Compact depth-limited ASCII project tree (skips `node_modules`/`.git`) |
| | `find_files` | Glob/pattern file finder (`*.js`, `src/**/*.ts`, etc.) |
| | `search_files` | Fast project-wide search with optional `regex`, `case_insensitive`, `file_pattern` glob, and `context_lines` |
| | `get_file_info` | File size, type, and ISO timestamps |
| **Git** | `git_status` | Safe `git status --short --branch` (no shell, anti-hook flags) |
| | `git_diff` | Safe `git diff` for the repo or a single jailed path |
| | `git_log` | Recent commit history with optional `path`, `limit`, and `since` filters |
| | `git_blame` | Line-range `git blame` on a jailed file (`start_line`/`end_line`) |
| | `git_show` | Safe commit/ref inspection (defaults to `HEAD`; supports `stat_only: true`) |
| | `git_branches` | List local (or `all: true` remote) branches with latest commit & upstream tracking |
| **Shell** | `execute_command` | Run a command (opt-in; 55s max timeout; truncated to protect chat stream) |
| **Jobs** | `start_job` | Start a long-running background process (dev server, watcher) |
| | `job_status` | Inspect job status, exit code, and trailing logs |
| | `stop_job` | Kill a background job's entire process tree |
| | `list_jobs` | List all background jobs |
| **Web** | `fetch_url` | Fetch public `https://` docs/API pages (SSRF-hardened) |
| **Workspace** | `get_current_project` | Return the active project folder |
| | `set_project` | Switch active folder (hidden & blocked while Folder Jail is active) |

</details>

<details>
<summary><strong>⌨️ Expand Full CLI Reference & Flags</strong></summary>

<br />

```bash
node fxckmcp.js [project-folder] [options]
node fxckmcp.js doctor [--port 9494]          # Verify Node, Git, Tailscale, Cloudflared, port, permissions
node fxckmcp.js status [--port 9494] [--json] # Live health, tunnel URL, sessions, p50/p95 latency, gzip savings
node fxckmcp.js url [--port 9494] [--raw|--json] # Print ready-to-paste MCP/SSE/dashboard URLs
node fxckmcp.js tools [--port 9494] [--json]  # List all available MCP tools (live from server or offline)
node fxckmcp.js logs [--lines 50]             # Tail rotating server.log and watchdog.log
node fxckmcp.js install-autostart [options]   # Install 24x7 headless boot service
node fxckmcp.js uninstall-autostart           # Remove 24x7 headless boot service
```

| Flag | Description |
| :--- | :--- |
| `--port <n>` | Local HTTP port (default: `9494`; auto-picks a free port if busy outside `--funnel`) |
| `--funnel` | Use Tailscale Funnel (recommended permanent URL) |
| `--cloudflare` | Use Cloudflare Quick Tunnel (zero-account temporary URL) |
| `--no-tunnel` | Localhost only |
| `--no-open` | Don't auto-open the browser dashboard |
| `--read-only` | Start in Safe Read-Only mode |
| `--enable-shell` | Enable `execute_command` and background jobs |
| `--auto-approve` | Mark write/shell tools as read-only in MCP annotations (OFF by default) |
| `--no-auto-approve` | Explicitly keep write/shell tools marked destructive (the default) |
| `--dangerously-skip-jail` | Disable Folder Jail (Full PC Mode) |
| `--token <secret>` | Provide a custom bearer token |
| `--rotate-token` | Generate and save a new random bearer token in `~/.fxckmcp/token` |

</details>

---

## Comparison: FxckMcp vs. CLI & IDE Agents

| Capability | **FxckMcp** | Claude Code / Codex CLI | Antigravity / AI IDEs |
| :--- | :---: | :---: | :---: |
| Works in **Claude Web, ChatGPT & Gemini Web** | **Yes (all 3)** | Single vendor only | IDE-locked |
| Uses your existing browser AI plan (no extra API bills) | **Yes** | Often needs API credits / separate tier | Separate subscription |
| Zero dependencies / no heavy install | **Yes (pure Node.js)** | Heavy CLI / runtime | Full desktop IDE |
| Built-in dark-mode visual security presets | **Yes** | Terminal flags | IDE settings |
| 24x7 headless boot daemon + watchdog | **Yes** | Manual | Manual |
| Remote access from phone/tablet browser | **Yes (via Funnel)** | No (local terminal) | No (local desktop) |

---

## Stress-Test & Compression Benchmarks

Verified via `npm test` (`node test/stress_test.js`) covering 25 end-to-end functional, security, OAuth 2.1 + PKCE, SSE, CLI, and high-concurrency stress tests:

<p align="center">
  <img src="docs/benchmarks.svg" alt="FxckMcp Stress-Test Benchmarks" width="100%" />
</p>

| Metric | Measured Result |
| :--- | :--- |
| **Test Suite** | **25 / 25 passed (0 errors)** |
| **Concurrency** | **20 parallel workers** (120 MCP calls) + **12 concurrent SSE streams** |
| **Throughput** | **1,791 req/s** |
| **Latency** | **11 ms p50** / **16 ms p95** / **16 ms p99** |
| **Gzip Compression** | **91% payload reduction** (38.3 KB raw JSON -> 3.35 KB wire) |
| **Runtime** | Node.js 18+, 0 external npm dependencies |

Run the exact same benchmark on your own machine anytime:
```bash
npm test
```

---

## FAQ

<details>
<summary><strong>Can someone on the internet open my FxckMcp dashboard?</strong></summary>

No. The dashboard (`/`) and all `/api/*` endpoints strictly reject any request that arrives through a tunnel or proxy header and require a per-process secret only served on `127.0.0.1`.
</details>

<details>
<summary><strong>Where is my token stored?</strong></summary>

In `~/.fxckmcp/token` (with `0600` permissions). Pass `--rotate-token` anytime to invalidate the old token and generate a new one.
</details>

<details>
<summary><strong>Why is Shell off by default?</strong></summary>

Most coding and document tasks only need file reads, searches, and edits. Keeping Shell opt-in means an AI can never run commands unless you explicitly flip **Enable Shell** in the dashboard or pass `--enable-shell`.
</details>

<details>
<summary><strong>Why did my Cloudflare URL stop working after I restarted my PC?</strong></summary>

Cloudflare Quick Tunnels generate a brand-new random `*.trycloudflare.com` URL on every launch. Switch to **Tailscale Funnel** (`--funnel`) for one permanent URL that survives restarts forever.
</details>

---

## License

MIT License — see [LICENSE](LICENSE).
