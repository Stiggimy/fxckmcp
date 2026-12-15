#!/usr/bin/env bash
# FxckMcp One-Line macOS / Linux Installer
# Usage: curl -fsSL https://raw.githubusercontent.com/zackruce/fxckmcp/main/install.sh | bash
set -euo pipefail

echo "Installing FxckMcp..."

if ! command -v node >/dev/null 2>&1; then
  echo "Error: Node.js 18+ is required. Install from https://nodejs.org/" >&2
  exit 1
fi

NODE_MAJOR="$(node -p "process.versions.node.split('.')[0]" 2>/dev/null || echo 0)"
if [ "${NODE_MAJOR:-0}" -lt 18 ]; then
  echo "Error: Node.js 18+ is required (found $(node -v)). Install from https://nodejs.org/" >&2
  exit 1
fi

if ! command -v git >/dev/null 2>&1; then
  echo "Error: git is required. Install git and re-run this script." >&2
  exit 1
fi

INSTALL_DIR="${FXCKMCP_INSTALL_DIR:-$HOME/.fxckmcp-app}"
if [ -d "$INSTALL_DIR/.git" ]; then
  echo "Updating existing install in $INSTALL_DIR..."
  git -C "$INSTALL_DIR" pull --ff-only
elif [ -e "$INSTALL_DIR" ] && [ -n "$(ls -A "$INSTALL_DIR" 2>/dev/null || true)" ]; then
  echo "Error: Target directory '$INSTALL_DIR' already exists and is not a git repository." >&2
  echo "Move or remove it, or set FXCKMCP_INSTALL_DIR to an empty path, then retry." >&2
  exit 1
else
  git clone --depth 1 https://github.com/zackruce/fxckmcp.git "$INSTALL_DIR"
fi

chmod +x "$INSTALL_DIR/fxckmcp.js" "$INSTALL_DIR/server.js"

if command -v cargo >/dev/null 2>&1 && [ -f "$INSTALL_DIR/rust-core/Cargo.toml" ]; then
  echo "Building optional zero-crate Rust acceleration core..."
  if cargo build --release --manifest-path "$INSTALL_DIR/rust-core/Cargo.toml"; then
    echo "Rust acceleration core built."
  else
    echo "Note: Rust core build skipped; FxckMcp will run with its pure Node.js engine."
  fi
else
  echo "Note: cargo not found — FxckMcp will run with its pure Node.js engine (install Rust anytime to enable Rust acceleration)."
fi

echo ""
echo "FxckMcp installed to: $INSTALL_DIR"
echo "Next steps:"
echo "  1. Run diagnostics:   node \"$INSTALL_DIR/fxckmcp.js\" doctor"
echo "  2. Launch FxckMcp:    node \"$INSTALL_DIR/fxckmcp.js\" . --funnel"
echo "  3. Enable 24x7 boot:  node \"$INSTALL_DIR/fxckmcp.js\" install-autostart . --funnel"
