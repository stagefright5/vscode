#!/usr/bin/env bash
set -euo pipefail

APP_PATH="${1:-/Applications/Code - SF5.app}"
RES_APP="$APP_PATH/Contents/Resources/app"

echo "==> Verifying built app bundle at: $APP_PATH"
if [ ! -d "$RES_APP" ]; then
  echo "FAIL: Missing $RES_APP"
  exit 1
fi

FAIL=0

# 1. Forbidden built-in extensions must not exist
echo "--- 1. Checking excluded built-in extensions ---"
for ext in copilot github github-authentication microsoft-authentication tunnel-forwarding prompt-basics; do
  if [ -d "$RES_APP/extensions/$ext" ]; then
    echo "FAIL: Forbidden extension still present: $RES_APP/extensions/$ext"
    FAIL=1
  else
    echo "  [ok] absent: extensions/$ext"
  fi
done

# 2. product.json audit
echo "--- 2. Auditing product.json ---"
PRODUCT_JSON="$RES_APP/product.json"
if ! jq -e '.extensionsGallery.serviceUrl == "https://open-vsx.org/vscode/gallery"' "$PRODUCT_JSON" >/dev/null; then
  echo "FAIL: Open VSX gallery missing in $PRODUCT_JSON"
  FAIL=1
else
  echo "  [ok] Open VSX gallery configured"
fi

for forbidden in copilot vscode-cdn.net falcon-caas.mai.microsoft.com api.github.com vortex.data.microsoft.com raw.githubusercontent.com defaultChatAgent trustedExtensionAuthAccess voiceWsUrl; do
  if rg -qi --fixed-strings "$forbidden" "$PRODUCT_JSON"; then
    echo "FAIL: Forbidden string '$forbidden' found in $PRODUCT_JSON"
    FAIL=1
  else
    echo "  [ok] clean of '$forbidden'"
  fi
done

# 3. Forbidden runtime packages in node_modules.asar / unpacked
echo "--- 3. Auditing node_modules.asar & unpacked ---"
UNPACKED="$RES_APP/node_modules.asar.unpacked"
for pkg in "@microsoft/1ds-core-js" "@microsoft/1ds-post-js" "@microsoft/copilot-sdk" "@microsoft/dev-tunnels-connections" "foundry-local-sdk" "tas-client" "@vscode/copilot-api"; do
  if [ -e "$UNPACKED/$pkg" ]; then
    echo "FAIL: Forbidden unpacked package present: $UNPACKED/$pkg"
    FAIL=1
  fi
done

# Check inside node_modules.asar using node (via @electron/asar or asar package in repo)
if [ -f "$RES_APP/node_modules.asar" ]; then
  ASAR_HITS=$(node -e '
    const fs = require("fs");
    const buf = fs.readFileSync(process.argv[1]);
    // ASAR header JSON starts at offset 16, length at uint32LE(12)
    const headerLen = buf.readUInt32LE(12);
    const headerStr = buf.subarray(16, 16 + headerLen).toString("utf8");
    const forbidden = ["1ds-core-js", "1ds-post-js", "copilot-sdk", "dev-tunnels", "foundry-local-sdk", "tas-client", "copilot-api"];
    const found = forbidden.filter(f => headerStr.includes(f));
    console.log(found.join("\n"));
  ' "$RES_APP/node_modules.asar")
  if [ -n "$ASAR_HITS" ]; then
    echo "FAIL: Forbidden packages found in node_modules.asar:"
    echo "$ASAR_HITS"
    FAIL=1
  else
    echo "  [ok] node_modules.asar clean of MS telemetry/Copilot/tunnel/TAS packages"
  fi
fi

# 4. Node compile cache & Rust/WASM GPU renderer check
echo "--- 4. Checking pre-baked V8 Node compile cache & @vscode/editor-view GPU renderer ---"
if [ -d "$RES_APP/node-compile-cache" ]; then
  echo "  [ok] node-compile-cache present: $(ls -1 "$RES_APP/node-compile-cache" | tr '\n' ' ')"
else
  echo "  [warn] node-compile-cache not present"
fi
if ls "$UNPACKED/@vscode/editor-view/dist/"*.wasm >/dev/null 2>&1; then
  echo "  [ok] @vscode/editor-view Rust/WASM GPU renderer present"
else
  echo "FAIL: @vscode/editor-view WASM missing in $UNPACKED/@vscode/editor-view/dist/"
  FAIL=1
fi

# 5. CLI check
echo "--- 5. Checking CLI binary ---"
CLI_BIN="$RES_APP/bin/code"
if [ -x "$CLI_BIN" ]; then
  echo "  [ok] CLI executable at $CLI_BIN"
else
  echo "FAIL: CLI binary missing or not executable at $CLI_BIN"
  FAIL=1
fi

if [ "$FAIL" -ne 0 ]; then
  echo "VERIFICATION FAILED"
  exit 1
fi
echo "==> ALL STATIC BUNDLE AUDITS PASSED"
