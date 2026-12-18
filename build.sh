#!/usr/bin/env bash
# Build locally. Never installs, signs with an Apple account or publishes.
set -euo pipefail
cd "$(dirname "$0")"
target="${1:-all}"
case "$target" in
  check|all|android|ios) ;;
  *) echo 'Usage: ./build.sh [all|android|ios|check]' >&2; exit 2 ;;
esac
node tools/check.cjs
node tests/plans.cjs
node tools/motion/validate.mjs
if [[ "$target" == all || "$target" == android ]]; then ./android/build.sh; fi
if [[ "$target" == all || "$target" == ios ]]; then
  if [[ "$(uname -s)" != Darwin ]]; then
    echo 'For iOS Simulator, run ./build.sh ios on a Mac with Xcode.' >&2
    if [[ "$target" == ios ]]; then exit 1; fi
  else
    ./ios/build.sh
  fi
fi
