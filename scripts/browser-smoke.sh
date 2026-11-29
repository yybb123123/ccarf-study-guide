#!/usr/bin/env bash
set -euo pipefail
if [ "${GITHUB_ACTIONS:-}" = true ]; then
  export CCARF_PLAYWRIGHT_DIR="${RUNNER_TEMP:-/tmp}/ccarf-playwright"
  npm install --prefix "$CCARF_PLAYWRIGHT_DIR" --no-package-lock --no-audit --no-fund playwright@1.57.0
  if ! command -v google-chrome >/dev/null && ! command -v google-chrome-stable >/dev/null && ! command -v chromium >/dev/null && ! command -v chromium-browser >/dev/null; then
    node "$CCARF_PLAYWRIGHT_DIR/node_modules/playwright/cli.js" install --with-deps chromium
  fi
  node scripts/browser-smoke.mjs
else
  if node -e 'require.resolve("playwright")' >/dev/null 2>&1; then
    node scripts/browser-smoke.mjs
  else
    echo 'Browser smoke not run locally: Playwright not installed. Required and executed in CI.'
  fi
fi
