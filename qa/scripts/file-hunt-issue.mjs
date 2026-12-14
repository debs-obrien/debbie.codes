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
 * Holds an exclusive lock for the whole check+create+persist critical section.
 * Does not interpolate untrusted text into a shell: passes title/body to gh argv.
 */
import { execFileSync } from 'node:child_process'
import {
  closeSync,
  existsSync,
  mkdtempSync,
  openSync,
  readFileSync,
  rmSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'
import process from 'node:process'
import { pathToFileURL } from 'node:url'
import {
  decideFileIssue,
  resolveHuntEnv,
  sanitizeIssueBody,
  sanitizeIssueTitle,
} from './agent-issue-eligibility.mjs'
import {
  listClosedNotPlannedHuntIssues,
  listOpenHuntIssues,
} from './list-open-hunt-issues.mjs'

/** Lock mode must stay exclusive ('wx'). Mutation tests assert this literal. */
export const HUNT_LOCK_OPEN_MODE = 'wx'

function parseArgs(argv) {
  const out = { title: '', bodyFile: '', candidate: '', dryRun: false, help: false }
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
    else if (a === '--candidate')
      out.candidate = argv[++i] || ''
  }
  return out
}

function statePath(env) {
  return env.SITE_BUG_HUNT_STATE_FILE || '/tmp/agent-bug-hunt-state.json'
}

function lockPathFor(stateFile) {
  return `${stateFile}.lock`
}

/** Exclusive lock via O_EXCL create; retries briefly. */
export function withHuntLock(stateFile, fn) {
  const lockPath = lockPathFor(stateFile)
  const started = Date.now()
  let fd
  while (true) {
    try {
      fd = openSync(lockPath, HUNT_LOCK_OPEN_MODE)
      break
    }
    catch (err) {
      if (err && err.code === 'EEXIST' && Date.now() - started < 30_000) {
        execFileSync('sleep', ['0.05'])
        continue
      }
      throw err
    }
  }
  try {
    return fn()
  }
  finally {
    try {
      closeSync(fd)
    }
    catch {
      // ignore
    }
    try {
      unlinkSync(lockPath)
    }
    catch {
      // ignore
    }
  }
}

function readState(path) {
  if (!existsSync(path))
    return { filed: [] }
  const data = JSON.parse(readFileSync(path, 'utf8'))
  return { filed: Array.isArray(data.filed) ? data.filed : [] }
}

function writeState(path, state) {
  writeFileSync(path, `${JSON.stringify(state, null, 2)}\n`, 'utf8')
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

  const run = () => {
    const state = readState(path)

    let openIssues = []
    let closedNotPlannedIssues = []
    if (process.env.SITE_BUG_HUNT_DEDUPE_FIXTURE) {
      openIssues = JSON.parse(readFileSync(process.env.SITE_BUG_HUNT_DEDUPE_FIXTURE, 'utf8'))
    }
    else if (!args.dryRun) {
      openIssues = listOpenHuntIssues()
    }
    if (process.env.SITE_BUG_HUNT_CLOSED_DEDUPE_FIXTURE) {
      closedNotPlannedIssues = JSON.parse(
        readFileSync(process.env.SITE_BUG_HUNT_CLOSED_DEDUPE_FIXTURE, 'utf8'),
      )
    }
    else if (!args.dryRun) {
      closedNotPlannedIssues = listClosedNotPlannedHuntIssues()
    }

    const decision = decideFileIssue(
      { title: args.title, body },
      {
        allowMinor,
        maxIssues,
        filedThisRun: state.filed.length,
        openIssues,
        closedNotPlannedIssues,
      },
    )

    if (!decision.ok) {
      console.error(`file-hunt-issue: refused (${decision.reason})`)
      process.exitCode = 1
      return
    }

    const safeTitle = sanitizeIssueTitle(args.title)
    const safeBody = sanitizeIssueBody(body)

    if (args.dryRun) {
      console.log(JSON.stringify({
        ok: true,
        dryRun: true,
        labels: decision.labels,
        reason: decision.reason,
        title: safeTitle,
      }))
      return
    }

    const tmpDir = mkdtempSync(join(tmpdir(), 'hunt-body-'))
    const safeBodyFile = join(tmpDir, 'body.md')
    writeFileSync(safeBodyFile, safeBody, 'utf8')
    try {
      const labelArgs = decision.labels.flatMap(l => ['--label', l])
      const created = execFileSync(
        'gh',
        ['issue', 'create', '--title', safeTitle, '--body-file', safeBodyFile, ...labelArgs],
        { encoding: 'utf8' },
      ).trim()

      state.filed.push({
        title: safeTitle,
        url: created,
        at: new Date().toISOString(),
        bodyFile: args.bodyFile,
        candidate: args.candidate || basename(args.bodyFile),
      })
      writeState(path, state)
      console.log(created)
    }
    finally {
      rmSync(tmpDir, { recursive: true, force: true })
    }
  }

  withHuntLock(path, run)
  if (process.exitCode)
    process.exit(process.exitCode)
}

const isDirectRun = process.argv[1]
  && import.meta.url === pathToFileURL(process.argv[1]).href
if (isDirectRun)
  main()
