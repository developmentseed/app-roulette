#!/usr/bin/env bash
# Renders the test sheets into tests/runs/<name>/sheet.png
# "-b"/"-c" runs reuse the same scan to measure run-to-run variance.
set -euo pipefail
cd "$(dirname "$0")/.."
make() { mkdir -p "tests/runs/$1"; node scripts/make-sheet.mjs --id "$2" --sketch "$3" ${4:+--handle "$4"} --png "tests/runs/$1/sheet.png"; }
make pet        SAT-0101 pet   orbit-ola
make nata       SAT-0102 nata  natafan42
make vinyl      SAT-0103 vinyl
make dashboard  SAT-0104 dashboard
make blank      SAT-0105 blank
make pet-b      SAT-0101 pet   orbit-ola
make blank-b    SAT-0105 blank
make blank-c    SAT-0105 blank
node scripts/make-sheet.mjs --id SAT-0001 --pdf sheet/app-roulette-SAT-0001.pdf
