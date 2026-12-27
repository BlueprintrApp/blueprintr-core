#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."

git config --local core.hooksPath .githooks
printf '%s\n' 'Git hooks are on: commit messages, secret files, and all checks before a push.'
