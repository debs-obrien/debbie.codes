#!/usr/bin/env node
/**
 * Post-hunt gate: fail if this run filed more than SITE_BUG_HUNT_MAX_ISSUES.
 *
 * Prefer the run state file written by file-hunt-issue.mjs. Optionally also
 * count open agent-hunt issues created since SITE_BUG_HUNT_RUN_STARTED_AT
 * (ISO timestamp) via gh, and take the max of the two counts.
 *
 * Usage: node qa/scripts/enforce-hunt-run.mjs
 * Exit 0 when under/at cap; exit 1 when over.
 */
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import process from 'node:process'
import { enforceHuntCap, resolveHuntEnv } from './agent-issue-eligibility.mjs'

function statePath(env) {
  return env.SITE_BUG_HUNT_STATE_FILE || '/tmp/agent-bug-hunt-state.json'
}

function filedFromState(path) {
  if (!existsSync(path))
    return 0
  try {
    const data = JSON.parse(readFileSync(path, 'utf8'))
    return Array.isArray(data.filed) ? data.filed.length : 0
  }
  catch {
    return 0
  }
}

function filedFromGhSince(iso) {
  if (!iso)
    return 0
  try {
    const raw = execFileSync(
      'gh',
      [
        'issue',
        'list',
        '--state',
        'all',
        '--label',
        'agent-hunt',
        '--label',
        'bug',
        '--limit',
        '50',
        '--json',
        'number,createdAt',
      ],
      { encoding: 'utf8' },
    )
    const issues = JSON.parse(raw || '[]')
    const start = Date.parse(iso)
    if (!Number.isFinite(start))
      return 0
    return issues.filter(i => Date.parse(i.createdAt) >= start).length
  }
  catch {
    return 0
  }
}

function main() {
  const { maxIssues } = resolveHuntEnv(process.env)
  const fromState = filedFromState(statePath(process.env))
  const fromGh = filedFromGhSince(process.env.SITE_BUG_HUNT_RUN_STARTED_AT)
  const filed = Math.max(fromState, fromGh)
  const result = enforceHuntCap(filed, maxIssues)

  const line = `enforce-hunt-run: filed=${result.filed} max=${result.maxIssues} state=${fromState} gh=${fromGh} ${result.reason}`
  if (!result.ok) {
    console.error(line)
    process.exit(1)
  }
  console.log(line)
}

main()
