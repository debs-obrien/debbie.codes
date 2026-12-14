#!/usr/bin/env node
/**
 * Pick one eligible agent-hunt issue from `gh issue list --json ...` on stdin.
 * Prints the issue number, or nothing if none are eligible.
 *
 * Eligibility lives in agent-issue-eligibility.mjs (shared with unit tests).
 */
import { Buffer } from 'node:buffer'
import process from 'node:process'
import { pickFixIssue } from './agent-issue-eligibility.mjs'

const chunks = []
for await (const chunk of process.stdin) {
  chunks.push(chunk)
}
const raw = Buffer.concat(chunks).toString('utf8').trim()
if (!raw || raw === '[]') {
  process.exit(0)
}

let issues
try {
  issues = JSON.parse(raw)
}
catch {
  console.error('select-fix-issue.mjs: invalid JSON on stdin')
  process.exit(1)
}

const picked = pickFixIssue(Array.isArray(issues) ? issues : [])
if (picked?.number != null) {
  process.stdout.write(String(picked.number))
}
