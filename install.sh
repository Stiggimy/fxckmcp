#!/usr/bin/env bash
# FxckMcp One-Line macOS / Linux Installer
# Usage: curl -fsSL https://raw.githubusercontent.com/zackruce/fxckmcp/main/install.sh | bash
set -euo pipefail

echo "Installing FxckMcp..."

if ! command -v node >/dev/null 2>&1; then
  echo "Error: Node.js 18+ is required. Install from https://nodejs.org/" >&2
  exit 1
fi

INSTALL_DIR="${FXCKMCP_INSTALL_DIR:-$HOME/.fxckmcp-app}"
if [ -d "$INSTALL_DIR/.git" ]; then
  echo "Updating existing install in $INSTALL_DIR..."
  git -C "$INSTALL_DIR" pull --ff-only
else
  rm -rf "$INSTALL_DIR"
  git clone --depth 1 https://github.com/zackruce/fxckmcp.git "$INSTALL_DIR"
fi

chmod +x "$INSTALL_DIR/fxckmcp.js" "$INSTALL_DIR/server.js"

echo ""
echo "FxckMcp installed to: $INSTALL_DIR"
echo "Next steps:"
echo "  1. Run diagnostics:   node \"$INSTALL_DIR/fxckmcp.js\" doctor"
echo "  2. Launch FxckMcp:    node \"$INSTALL_DIR/fxckmcp.js\" . --funnel"
echo "  3. Enable 24x7 boot:  node \"$INSTALL_DIR/fxckmcp.js\" install-autostart . --funnel"
