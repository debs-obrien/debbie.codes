#!/usr/bin/env node
/**
 * File one agent-hunt issue only if decideFileIssue allows it.
 *
 * Usage:
 *   node qa/scripts/file-hunt-issue.mjs --title "..." --body-file path.md
 *   node qa/scripts/file-hunt-issue.mjs --title "..." --body-file path.md --dry-run
 *
 * Env:
 *   SITE_BUG_HUNT_ALLOW_MINOR (0|1)
 *   SITE_BUG_HUNT_MAX_ISSUES (default 5)
 *   SITE_BUG_HUNT_STATE_FILE (default /tmp/agent-bug-hunt-state.json)
 *   GH_TOKEN (for gh)
 *
 * Does not interpolate untrusted text into a shell: passes title/body to gh argv.
 */
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import process from 'node:process'
import {
  decideFileIssue,
  resolveHuntEnv,
} from './agent-issue-eligibility.mjs'

function parseArgs(argv) {
  const out = { title: '', bodyFile: '', dryRun: false, help: false }
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (a === '--help' || a === '-h')
      out.help = true
    else if (a === '--dry-run')
      out.dryRun = true
    else if (a === '--title')
      out.title = argv[++i] || ''
    else if (a === '--body-file')
      out.bodyFile = argv[++i] || ''
  }
  return out
}

function statePath(env) {
  return env.SITE_BUG_HUNT_STATE_FILE || '/tmp/agent-bug-hunt-state.json'
}

function readState(path) {
  if (!existsSync(path))
    return { filed: [] }
  try {
    const data = JSON.parse(readFileSync(path, 'utf8'))
    return { filed: Array.isArray(data.filed) ? data.filed : [] }
  }
  catch {
    return { filed: [] }
  }
}

function writeState(path, state) {
  writeFileSync(path, `${JSON.stringify(state, null, 2)}\n`, 'utf8')
}

function listOpenHuntIssues() {
  const raw = execFileSync(
    'gh',
    [
      'issue',
      'list',
      '--state',
      'open',
      '--label',
      'agent-hunt',
      '--label',
      'bug',
      '--limit',
      '100',
      '--json',
      'number,title,body,labels',
    ],
    { encoding: 'utf8' },
  )
  return JSON.parse(raw || '[]')
}

function main() {
  const args = parseArgs(process.argv.slice(2))
  if (args.help || !args.title || !args.bodyFile) {
    console.error('Usage: node qa/scripts/file-hunt-issue.mjs --title "..." --body-file path.md [--dry-run]')
    process.exit(args.help ? 0 : 2)
  }

  const body = readFileSync(args.bodyFile, 'utf8')
  const { allowMinor, maxIssues } = resolveHuntEnv(process.env)
  const path = statePath(process.env)
  const state = readState(path)

  let openIssues = []
  if (!args.dryRun || process.env.SITE_BUG_HUNT_DEDUPE_FIXTURE) {
    if (process.env.SITE_BUG_HUNT_DEDUPE_FIXTURE) {
      openIssues = JSON.parse(readFileSync(process.env.SITE_BUG_HUNT_DEDUPE_FIXTURE, 'utf8'))
    }
    else {
      openIssues = listOpenHuntIssues()
    }
  }

  const decision = decideFileIssue(
    { title: args.title, body },
    {
      allowMinor,
      maxIssues,
      filedThisRun: state.filed.length,
      openIssues,
    },
  )

  if (!decision.ok) {
    console.error(`file-hunt-issue: refused (${decision.reason})`)
    process.exit(1)
  }

  if (args.dryRun) {
    console.log(JSON.stringify({ ok: true, dryRun: true, labels: decision.labels, reason: decision.reason }))
    process.exit(0)
  }

  const labelArgs = decision.labels.flatMap(l => ['--label', l])
  const created = execFileSync(
    'gh',
    ['issue', 'create', '--title', args.title, '--body-file', args.bodyFile, ...labelArgs],
    { encoding: 'utf8' },
  ).trim()

  state.filed.push({ title: args.title, url: created, at: new Date().toISOString() })
  writeState(path, state)
  console.log(created)
}

main()
