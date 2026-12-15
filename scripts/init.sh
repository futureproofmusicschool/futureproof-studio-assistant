#!/bin/bash
# First-run setup: install the studio tools, initialize or reconnect the
# external private-data directory, and install the personal-data pre-commit
# guard. Safe to re-run any time, and after every pull.
set -euo pipefail
cd "$(dirname "$0")/.."

npm install --prefix tools --no-audit --no-fund
node scripts/init-data.mjs "$@"

if [ -d .git ]; then
  cp scripts/pre-commit-guard.sh .git/hooks/pre-commit
  chmod +x .git/hooks/pre-commit
  echo "installed pre-commit personal-data guard"
fi

echo "done. Open this folder in Claude Code or Antigravity and say hello."
