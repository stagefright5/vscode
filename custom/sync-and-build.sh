#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
TARGET_REF="${1:-upstream/main}"

cd "$REPO_ROOT"

if [ -n "$(git status --porcelain --untracked-files=no)" ]; then
  echo "ERROR: Tracked files are dirty. Clean or stash before syncing."
  git status --short
  exit 1
fi

echo "==> Fetching upstream (microsoft/vscode)..."
if [[ "$TARGET_REF" == upstream/* ]]; then
  BRANCH="${TARGET_REF#upstream/}"
  git fetch --filter=blob:none upstream "$BRANCH"
else
  git fetch --filter=blob:none upstream --tags
fi

echo "==> Rebasing custom/main onto $TARGET_REF..."
git rebase "$TARGET_REF"

echo "==> Pushing custom/main to origin (stagefright5/vscode)..."
git push origin custom/main --force-with-lease

echo "==> Running local de-bloated build..."
bash "$SCRIPT_DIR/build.sh"
