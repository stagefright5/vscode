#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
BUILD_OUT_DIR="$(dirname "$REPO_ROOT")/VSCode-darwin-arm64"
APP_NAME="Code - SF5.app"
TARGET_APP="/Applications/$APP_NAME"
CLI_LINK="$HOME/.local/bin/code"

cd "$REPO_ROOT"

# Activate Node 24.x (>=24.23.0) via fnm if available
if command -v fnm >/dev/null 2>&1; then
  eval "$(fnm env --shell bash)"
  fnm use 24.24.0 || fnm use --install-if-missing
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

EDITOR_VIEW_VERSION="0.0.8"
EDITOR_VIEW_DIR="$REPO_ROOT/node_modules/@vscode/editor-view"
if [ ! -f "$EDITOR_VIEW_DIR/package.json" ] || ! jq -e --arg v "$EDITOR_VIEW_VERSION" '.version == $v' "$EDITOR_VIEW_DIR/package.json" >/dev/null 2>&1; then
  echo "==> Step 2b: Fetching @vscode/editor-view@$EDITOR_VIEW_VERSION (Rust/WASM WebGPU renderer)"
  TMP_EV=$(mktemp -d)
  npm pack "@vscode/editor-view@$EDITOR_VIEW_VERSION" --pack-destination "$TMP_EV" >/dev/null
  rm -rf "$EDITOR_VIEW_DIR"
  mkdir -p "$EDITOR_VIEW_DIR"
  tar -xzf "$TMP_EV"/vscode-editor-view-*.tgz -C "$EDITOR_VIEW_DIR" --strip-components=1
  rm -rf "$TMP_EV"
fi

echo "==> Step 3: Building minified darwin-arm64 production bundle"
pnpm run gulp vscode-darwin-arm64-min

BUILT_APP="$BUILD_OUT_DIR/$APP_NAME"
if [ ! -d "$BUILT_APP" ]; then
  echo "ERROR: Expected built app at $BUILT_APP not found."
  ls -la "$BUILD_OUT_DIR" || true
  exit 1
fi

echo "==> Step 3b: Installing native macOS Light/Dark/Clear/Tinted Assets.car"
ASSETS_CAR="$SCRIPT_DIR/assets/icon/Assets.car"
if [ ! -f "$ASSETS_CAR" ]; then
  bash "$SCRIPT_DIR/build-icon.sh"
fi
cp "$ASSETS_CAR" "$BUILT_APP/Contents/Resources/Assets.car"
if ! /usr/libexec/PlistBuddy -c "Print :CFBundleIconName" "$BUILT_APP/Contents/Info.plist" >/dev/null 2>&1; then
  /usr/libexec/PlistBuddy -c "Add :CFBundleIconName string Code - SF5" "$BUILT_APP/Contents/Info.plist"
else
  /usr/libexec/PlistBuddy -c "Set :CFBundleIconName Code - SF5" "$BUILT_APP/Contents/Info.plist"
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
