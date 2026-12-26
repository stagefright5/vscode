#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
BUILD_OUT_DIR="$(dirname "$REPO_ROOT")/VSCode-darwin-arm64"
APP_NAME="Code - OSS.app"
TARGET_APP="/Applications/$APP_NAME"
CLI_LINK="$HOME/.local/bin/code"

cd "$REPO_ROOT"

# Activate Node 24.x (>=24.23.0) via fnm if available
if command -v fnm >/dev/null 2>&1; then
  eval "$(fnm env --shell bash)"
  if fnm list | grep -q "24\.24\.0"; then
    fnm use 24.24.0
  fi
fi

# Use Apple Python 3.9 (/usr/bin/python3) which ships setuptools + distutils for node-gyp
export PYTHON="/usr/bin/python3"
export npm_config_python="/usr/bin/python3"
export NODE_OPTIONS="--max-old-space-size=8192"

echo "==> Environment"
echo "    node:   $(node -v)"
echo "    pnpm:   $(pnpm --version)"
echo "    python: $PYTHON ($($PYTHON --version 2>&1))"
echo "    repo:   $REPO_ROOT ($(git rev-parse --short HEAD))"

# Always restore tracked upstream files on exit so `custom/main` stays 100% conflict-free
cleanup_tracked_files() {
  echo "==> Restoring tracked upstream files to keep working tree clean..."
  cd "$REPO_ROOT"
  git checkout -- ':!custom/' 2>/dev/null || true
}
trap cleanup_tracked_files EXIT

echo "==> Step 1: Applying build-time de-bloat pipeline (custom/strip.mts)"
node "$SCRIPT_DIR/strip.mts"

echo "==> Step 2: Installing dependencies (frozen lockfile)"
pnpm install --frozen-lockfile

echo "==> Step 3: Building minified darwin-arm64 production bundle"
pnpm run gulp vscode-darwin-arm64-min

BUILT_APP="$BUILD_OUT_DIR/$APP_NAME"
if [ ! -d "$BUILT_APP" ]; then
  echo "ERROR: Expected built app at $BUILT_APP not found."
  ls -la "$BUILD_OUT_DIR" || true
  exit 1
fi

echo "==> Step 4: Ad-hoc signing $BUILT_APP for macOS Apple Silicon"
codesign --force --deep --sign - "$BUILT_APP"

echo "==> Step 5: Installing to $TARGET_APP"
rm -rf "$TARGET_APP"
ditto "$BUILT_APP" "$TARGET_APP"

echo "==> Step 6: Wiring CLI symlink -> $CLI_LINK"
mkdir -p "$(dirname "$CLI_LINK")"
ln -sf "$TARGET_APP/Contents/Resources/app/bin/code" "$CLI_LINK"

echo "==> Step 7: Running static bundle audit (custom/verify.sh)"
bash "$SCRIPT_DIR/verify.sh" "$TARGET_APP"

echo "==> Step 8: Pruning intermediate build artifacts to conserve disk space"
rm -rf "$BUILD_OUT_DIR" "$REPO_ROOT/out-build" "$REPO_ROOT/out-vscode-min" "$REPO_ROOT/.build/extensions" "$REPO_ROOT/.build/electron"

echo "==> Build & install complete! Installed at $TARGET_APP (CLI: $CLI_LINK)"
