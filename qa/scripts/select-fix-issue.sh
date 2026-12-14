#!/usr/bin/env bash
# Select one eligible agent-hunt issue number for the fix workflow.
# Prints the issue number to stdout, or empty if none.
# Body/label rules: qa/scripts/agent-issue-eligibility.mjs
set -euo pipefail

json="$(gh issue list \
  --state open \
  --label agent-hunt \
  --label bug \
  --limit 50 \
  --json number,title,labels,assignees,body)"

if [[ -z "$json" || "$json" == "[]" ]]; then
  exit 0
fi

number="$(printf '%s' "$json" | node qa/scripts/select-fix-issue.mjs)"

if [[ -z "${number}" || "${number}" == "null" ]]; then
  exit 0
fi

closes_count="$(gh pr list --state open --search "Closes #${number} in:body" --json number --jq 'length')"
fixes_count="$(gh pr list --state open --search "Fixes #${number} in:body" --json number --jq 'length')"
if [[ "${closes_count}" != "0" || "${fixes_count}" != "0" ]]; then
  exit 0
fi

echo "$number"
