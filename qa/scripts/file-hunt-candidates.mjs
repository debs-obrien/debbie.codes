#!/usr/bin/env node
/**
 * Trusted CI step: file eligible qa/bug-candidates/*.md through file-hunt-issue.
 *
 * Scans candidates written by the hunt agent (which has no GH_TOKEN) and files
 * them sequentially via the gate. Skips README and already-filed body paths.
 *
 * Usage: node qa/scripts/file-hunt-candidates.mjs [--dir qa/bug-candidates]
 */
import { spawnSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import process from 'node:process'
import { pathToFileURL } from 'node:url'
import { parseFrontmatter, resolveHuntEnv } from './agent-issue-eligibility.mjs'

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

function main() {
  const dirArg = process.argv.includes('--dir')
    ? process.argv[process.argv.indexOf('--dir') + 1]
    : 'qa/bug-candidates'
  const dir = dirArg || 'qa/bug-candidates'
  if (!existsSync(dir)) {
    console.log(`file-hunt-candidates: no directory ${dir}`)
    return
  }

  const { maxIssues } = resolveHuntEnv(process.env)
  const path = statePath(process.env)
  let state = { filed: [] }
  if (existsSync(path)) {
    state = JSON.parse(readFileSync(path, 'utf8'))
    if (!Array.isArray(state.filed))
      state.filed = []
  }

  const files = readdirSync(dir)
    .filter(f => f.endsWith('.md') && f.toLowerCase() !== 'readme.md')
    .sort()

  let attempted = 0
  let filed = 0
  let skipped = 0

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
    const result = spawnSync(
      process.execPath,
      ['qa/scripts/file-hunt-issue.mjs', '--title', title, '--body-file', bodyFile],
      { encoding: 'utf8', env: process.env },
    )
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

  console.log(JSON.stringify({ attempted, filed, skipped, maxIssues }))
}

const isDirectRun = process.argv[1]
  && import.meta.url === pathToFileURL(process.argv[1]).href
if (isDirectRun)
  main()
