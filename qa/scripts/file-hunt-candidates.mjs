#!/usr/bin/env node
/**
 * Trusted CI step: file eligible qa/bug-candidates/*.md through file-hunt-issue.
 *
 * Scans candidates written by the hunt agent (which has no GH_TOKEN), re-verifies
 * each one against the live base URL, and files only when the claim still fails.
 * Skips README, already-filed body paths, stale missing-file refs, and
 * not-reproduced findings (listed in the run summary JSON).
 *
 * Usage: node qa/scripts/file-hunt-candidates.mjs [--dir qa/bug-candidates]
 */
import { spawnSync } from 'node:child_process'
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from 'node:fs'
import { dirname, join } from 'node:path'
import process from 'node:process'
import { pathToFileURL } from 'node:url'
import { parseFrontmatter, resolveHuntEnv } from './agent-issue-eligibility.mjs'
import {
  formatProbeEvidence,
  injectReproEvidence,
  verifyHuntCandidate,
} from './verify-hunt-candidate.mjs'

function statePath(env) {
  return env.SITE_BUG_HUNT_STATE_FILE || '/tmp/agent-bug-hunt-state.json'
}

function titleFromCandidate(body, fallback) {
  const { rest } = parseFrontmatter(body)
  for (const line of String(rest).split('\n')) {
    if (line.startsWith('# '))
      return line.slice(2).trim()
  }
  return fallback
}

function alreadyFiled(state, bodyFile) {
  return (state.filed || []).some(f => f.bodyFile === bodyFile)
}

/**
 * Process candidates: verify then file. Exported for unit tests.
 * @param {{
 *   dir: string,
 *   env?: NodeJS.ProcessEnv,
 *   verifyFn?: typeof verifyHuntCandidate,
 *   fileIssueFn?: (args: { title: string, bodyFile: string, body: string }) => { status: number, stderr?: string, stdout?: string },
 *   cwd?: string,
 *   existsFn?: (p: string) => boolean,
 *   fetchFn?: Function,
 *   stagingDir?: string,
 *   summaryPath?: string,
 * }} opts
 */
export async function fileHuntCandidates(opts) {
  const dir = opts.dir
  const env = opts.env || process.env
  const verifyFn = opts.verifyFn || verifyHuntCandidate
  const cwd = opts.cwd || process.cwd()
  const stagingDir = opts.stagingDir || join(env.RUNNER_TEMP || '/tmp', 'hunt-repro-staging')
  const summaryPath = opts.summaryPath || join(env.RUNNER_TEMP || '/tmp', 'hunt-file-summary.json')

  if (!existsSync(dir)) {
    const empty = {
      attempted: 0,
      filed: 0,
      skipped: 0,
      notReproduced: [],
      stale: [],
      unsupported: [],
      maxIssues: resolveHuntEnv(env).maxIssues,
    }
    writeSummary(summaryPath, empty)
    console.log(`file-hunt-candidates: no directory ${dir}`)
    return empty
  }

  const { maxIssues } = resolveHuntEnv(env)
  const path = statePath(env)
  let state = { filed: [] }
  if (existsSync(path)) {
    state = JSON.parse(readFileSync(path, 'utf8'))
    if (!Array.isArray(state.filed))
      state.filed = []
  }

  const files = readdirSync(dir)
    .filter(f => f.endsWith('.md') && f.toLowerCase() !== 'readme.md')
    .sort()

  mkdirSync(stagingDir, { recursive: true })

  let attempted = 0
  let filed = 0
  let skipped = 0
  /** @type {{ name: string, reason: string, evidence?: string }[]} */
  const notReproduced = []
  /** @type {{ name: string, reason: string, missing?: string[] }[]} */
  const stale = []
  /** @type {{ name: string, reason: string, evidence?: string }[]} */
  const unsupported = []

  const fileIssueFn = opts.fileIssueFn || (({ title, bodyFile }) => {
    const result = spawnSync(
      process.execPath,
      ['qa/scripts/file-hunt-issue.mjs', '--title', title, '--body-file', bodyFile],
      { encoding: 'utf8', env },
    )
    return {
      status: result.status ?? 1,
      stderr: result.stderr || '',
      stdout: result.stdout || '',
    }
  })

  for (const name of files) {
    if ((state.filed || []).length >= maxIssues) {
      console.log(`file-hunt-candidates: cap ${maxIssues} reached; stopping`)
      break
    }
    const bodyFile = join(dir, name)
    if (alreadyFiled(state, bodyFile)) {
      skipped++
      continue
    }
    const body = readFileSync(bodyFile, 'utf8')
    const title = titleFromCandidate(body, name.replace(/\.md$/, ''))
    attempted++

    const verification = await verifyFn(
      {
        body,
        title,
        baseUrl: env.SITE_BUG_HUNT_BASE_URL || 'https://debbie.codes',
      },
      {
        cwd,
        existsFn: opts.existsFn,
        fetchFn: opts.fetchFn,
      },
    )

    if (verification.status === 'stale') {
      skipped++
      stale.push({
        name,
        reason: verification.reason,
        missing: verification.missing || [],
      })
      console.log(`stale: ${name} (${verification.reason}: ${(verification.missing || []).join(', ')})`)
      continue
    }

    if (verification.status === 'not-reproduced') {
      skipped++
      const evidence = formatProbeEvidence(verification.evidence || [])
      notReproduced.push({
        name,
        reason: verification.reason,
        evidence,
      })
      console.log(`not-reproduced: ${name} (${verification.reason})`)
      continue
    }

    if (verification.status === 'unsupported') {
      skipped++
      const evidence = formatProbeEvidence(verification.evidence || [])
      unsupported.push({
        name,
        reason: verification.reason,
        evidence,
      })
      console.log(`unsupported: ${name} (${verification.reason})`)
      continue
    }

    if (verification.status !== 'reproduced') {
      skipped++
      console.log(`skipped: ${name} (unknown verification status ${verification.status})`)
      continue
    }

    // reproduced: stage body with evidence, then file through the existing gate.
    const evidenceLines = formatProbeEvidence(verification.evidence || [])
    const stagedBody = injectReproEvidence(body, {
      status: verification.status,
      reason: verification.reason,
      evidenceLines,
    })
    const stagedFile = join(stagingDir, name)
    writeFileSync(stagedFile, stagedBody, 'utf8')

    const result = fileIssueFn({ title, bodyFile: stagedFile, body: stagedBody })
    if (result.status === 0) {
      filed++
      console.log(`filed: ${title}`)
      if (existsSync(path))
        state = JSON.parse(readFileSync(path, 'utf8'))
    }
    else {
      skipped++
      const err = (result.stderr || result.stdout || '').trim()
      console.log(`skipped: ${name} (${err.split('\n').pop() || `exit ${result.status}`})`)
    }
  }

  const summary = {
    attempted,
    filed,
    skipped,
    notReproduced,
    stale,
    unsupported,
    maxIssues,
  }
  writeSummary(summaryPath, summary)
  console.log(JSON.stringify(summary))
  return summary
}

function writeSummary(summaryPath, summary) {
  try {
    mkdirSync(dirname(summaryPath), { recursive: true })
    writeFileSync(summaryPath, `${JSON.stringify(summary, null, 2)}\n`, 'utf8')
  }
  catch {
    // Summary is best-effort for GITHUB_STEP_SUMMARY consumers.
  }
}

async function main() {
  const dirArg = process.argv.includes('--dir')
    ? process.argv[process.argv.indexOf('--dir') + 1]
    : 'qa/bug-candidates'
  const dir = dirArg || 'qa/bug-candidates'
  await fileHuntCandidates({ dir })
}

const isDirectRun = process.argv[1]
  && import.meta.url === pathToFileURL(process.argv[1]).href
if (isDirectRun) {
  main().catch((err) => {
    console.error(String(err && err.message ? err.message : err))
    process.exit(1)
  })
}
