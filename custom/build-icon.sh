#!/usr/bin/env bash
set -euo pipefail

# Compiles custom/assets/icon/Code - SF5.icon into:
#   1. custom/assets/icon/Assets.car  — native macOS 26+ Light, Dark, Clear & Tinted Liquid Glass catalog (via actool)
#   2. custom/assets/icon/code.icns   — full 10-resolution (16px..1024px) macOS HIG fallback icon (via ictool + iconutil)

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ICON_DIR="$SCRIPT_DIR/assets/icon"
ICON_BUNDLE="$ICON_DIR/Code - SF5.icon"
OUT_CAR="$ICON_DIR/Assets.car"
OUT_ICNS="$ICON_DIR/code.icns"

if [ ! -d "$ICON_BUNDLE" ]; then
  echo "ERROR: Missing Icon Composer bundle at $ICON_BUNDLE"
  exit 1
fi

# Locate Xcode developer dir even when xcode-select points to CommandLineTools
if [ -n "${DEVELOPER_DIR:-}" ] && [ -x "$DEVELOPER_DIR/usr/bin/actool" ]; then
  DEV_DIR="$DEVELOPER_DIR"
elif [ -x "/Applications/Xcode.app/Contents/Developer/usr/bin/actool" ]; then
  DEV_DIR="/Applications/Xcode.app/Contents/Developer"
else
  DEV_DIR="$(xcode-select -p 2>/dev/null || true)"
fi

if [ -z "$DEV_DIR" ] || ! DEVELOPER_DIR="$DEV_DIR" xcrun --find actool >/dev/null 2>&1; then
  echo "ERROR: Xcode actool not found. Install Xcode.app to recompile $ICON_BUNDLE."
  exit 1
fi

XCODE_ROOT="$(cd "$DEV_DIR/../.." && pwd)"
ICTOOL="$XCODE_ROOT/Contents/Applications/Icon Composer.app/Contents/Executables/ictool"

TMP_OUT="$(mktemp -d)"
trap 'rm -rf "$TMP_OUT"' EXIT

echo "==> Step 1: Compiling $ICON_BUNDLE into Assets.car via actool..."
DEVELOPER_DIR="$DEV_DIR" xcrun actool "$ICON_BUNDLE" \
  --compile "$TMP_OUT" \
  --platform macosx \
  --minimum-deployment-target 15.0 \
  --target-device mac \
  --app-icon "Code - SF5" \
  --include-all-app-icons \
  --output-partial-info-plist "$TMP_OUT/partial.plist" >/dev/null

if [ ! -f "$TMP_OUT/Assets.car" ]; then
  echo "ERROR: actool did not emit Assets.car"
  ls -la "$TMP_OUT"
  exit 1
fi
cp "$TMP_OUT/Assets.car" "$OUT_CAR"

echo "==> Step 2: Generating full 10-resolution fallback code.icns..."
if [ -x "$ICTOOL" ] && python3 -c "import PIL" >/dev/null 2>&1; then
  "$ICTOOL" "$ICON_BUNDLE" \
    --export-image \
    --output-file "$TMP_OUT/default_full.png" \
    --platform macOS \
    --rendition Default \
    --width 512 --height 512 --scale 2 >/dev/null

  ICONSET_DIR="$TMP_OUT/code.iconset"
  mkdir -p "$ICONSET_DIR"

  python3 - "$TMP_OUT/default_full.png" "$ICONSET_DIR" <<'PYEOF'
import sys
from pathlib import Path
from PIL import Image, ImageFilter

src = Image.open(sys.argv[1]).convert("RGBA")
iconset = Path(sys.argv[2])

# Place full-bleed 1024x1024 squircle into Apple HIG 824x824 safe grid inside 1024x1024 with soft drop shadow
body = src.resize((824, 824), Image.Resampling.LANCZOS)
alpha = body.getchannel("A")

canvas = Image.new("RGBA", (1024, 1024), (0, 0, 0, 0))

# Ambient drop shadow (dy=14, blur=16, opacity=0.22)
amb_mask = Image.new("L", (1024, 1024), 0)
amb_mask.paste(alpha.point(lambda p: int(p * 0.22)), (100, 114))
amb_mask = amb_mask.filter(ImageFilter.GaussianBlur(16))
amb_layer = Image.new("RGBA", (1024, 1024), (18, 17, 15, 255))
amb_layer.putalpha(amb_mask)
canvas = Image.alpha_composite(canvas, amb_layer)

# Contact shadow (dy=3, blur=4, opacity=0.14)
con_mask = Image.new("L", (1024, 1024), 0)
con_mask.paste(alpha.point(lambda p: int(p * 0.14)), (100, 103))
con_mask = con_mask.filter(ImageFilter.GaussianBlur(4))
con_layer = Image.new("RGBA", (1024, 1024), (18, 17, 15, 255))
con_layer.putalpha(con_mask)
canvas = Image.alpha_composite(canvas, con_layer)

# Composite icon body cleanly at (100, 100)
fg = Image.new("RGBA", (1024, 1024), (0, 0, 0, 0))
fg.paste(body, (100, 100))
master = Image.alpha_composite(canvas, fg)

sizes = [
    ("icon_16x16.png", 16),
    ("icon_16x16@2x.png", 32),
    ("icon_32x32.png", 32),
    ("icon_32x32@2x.png", 64),
    ("icon_128x128.png", 128),
    ("icon_128x128@2x.png", 256),
    ("icon_256x256.png", 256),
    ("icon_256x256@2x.png", 512),
    ("icon_512x512.png", 512),
    ("icon_512x512@2x.png", 1024),
]
for name, sz in sizes:
    resized = master if sz == 1024 else master.resize((sz, sz), Image.Resampling.LANCZOS)
    resized.save(iconset / name, "PNG", optimize=True)
PYEOF

  iconutil -c icns "$ICONSET_DIR" -o "$OUT_ICNS"
else
  cp "$TMP_OUT/Code - SF5.icns" "$OUT_ICNS"
fi

echo "  [ok] $OUT_CAR ($(wc -c < "$OUT_CAR" | tr -d ' ') bytes)"
echo "  [ok] $OUT_ICNS ($(wc -c < "$OUT_ICNS" | tr -d ' ') bytes)"
