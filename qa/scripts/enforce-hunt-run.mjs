#!/usr/bin/env node
/**
 * Post-hunt gate: fail if this run filed more than SITE_BUG_HUNT_MAX_ISSUES.
 *
 * Prefer the run state file written by file-hunt-issue.mjs. Also count
 * agent-hunt issues created since SITE_BUG_HUNT_RUN_STARTED_AT via gh
 * (paginated, fail-closed) and take the max of the two counts.
 *
 * Usage: node qa/scripts/enforce-hunt-run.mjs
 * Exit 0 when under/at cap; exit 1 when over or when the live count cannot be verified.
 */
import { existsSync, readFileSync } from 'node:fs'
import process from 'node:process'
import { pathToFileURL } from 'node:url'
import { enforceHuntCap, resolveHuntEnv } from './agent-issue-eligibility.mjs'
import { countHuntIssuesSince } from './list-open-hunt-issues.mjs'

function statePath(env) {
  return env.SITE_BUG_HUNT_STATE_FILE || '/tmp/agent-bug-hunt-state.json'
}

function filedFromState(path) {
  if (!existsSync(path))
    return 0
  const data = JSON.parse(readFileSync(path, 'utf8'))
  if (!Array.isArray(data.filed))
    throw new Error('enforce-hunt-run: state.filed is not an array')
  return data.filed.length
}

function main() {
  const { maxIssues } = resolveHuntEnv(process.env)
  const fromState = filedFromState(statePath(process.env))
  // Fail closed: gh/query errors propagate (no silent zero).
  const fromGh = countHuntIssuesSince(process.env.SITE_BUG_HUNT_RUN_STARTED_AT)
  const filed = Math.max(fromState, fromGh)
  const result = enforceHuntCap(filed, maxIssues)

  const line = `enforce-hunt-run: filed=${result.filed} max=${result.maxIssues} state=${fromState} gh=${fromGh} ${result.reason}`
  if (!result.ok) {
    console.error(line)
    process.exit(1)
  }
  console.log(line)
}

const isDirectRun = process.argv[1]
  && import.meta.url === pathToFileURL(process.argv[1]).href
if (isDirectRun)
  main()
