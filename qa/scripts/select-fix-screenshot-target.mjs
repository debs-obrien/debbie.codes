#!/usr/bin/env node
/**
 * Decide whether a PR should get before/after screenshots.
 *
 * A PR qualifies when it closes/fixes an open or recently referenced issue that
 * has labels `bug` + `agent-hunt`. Uses issue body `url:` for the page path.
 *
 * Usage:
 *   node qa/scripts/select-fix-screenshot-target.mjs --pr 123
 *   node qa/scripts/select-fix-screenshot-target.mjs --pr-body-file pr.md --issues-file issues.json
 *
 * Prints JSON: { ok, skip?, reason, issueNumber, pageUrl, route }
 */
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import process from 'node:process'
import { pathToFileURL } from 'node:url'
import { parseFrontmatter, routeFromUrl } from './agent-issue-eligibility.mjs'
import { parseClosingIssueNumbers } from './qa-screenshots.mjs'

function parseArgs(argv) {
  const out = {
    pr: '',
    prBodyFile: '',
    prBody: '',
    issuesFile: '',
    repo: '',
    productionBase: 'https://debbie.codes',
    help: false,
  }
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (a === '--help' || a === '-h')
      out.help = true
    else if (a === '--pr')
      out.pr = argv[++i] || ''
    else if (a === '--pr-body-file')
      out.prBodyFile = argv[++i] || ''
    else if (a === '--pr-body')
      out.prBody = argv[++i] || ''
    else if (a === '--issues-file')
      out.issuesFile = argv[++i] || ''
    else if (a === '--repo')
      out.repo = argv[++i] || ''
    else if (a === '--production-base')
      out.productionBase = argv[++i] || out.productionBase
  }
  return out
}

function labelNames(issue) {
  return (issue.labels || [])
    .map(l => (typeof l === 'string' ? l : l.name))
    .filter(Boolean)
}

/**
 * @param {{ body: string, issues: object[], productionBase?: string }} input
 */
export function selectFixScreenshotTarget(input) {
  const numbers = parseClosingIssueNumbers(input.body || '')
  if (numbers.length === 0) {
    return { ok: false, skip: true, reason: 'no-closing-ref' }
  }
  const byNumber = new Map(
    (input.issues || []).map(i => [Number(i.number), i]),
  )
  for (const n of numbers) {
    const issue = byNumber.get(n)
    if (!issue)
      continue
    const names = labelNames(issue)
    if (!names.includes('bug') || !names.includes('agent-hunt'))
      continue
    const { meta } = parseFrontmatter(issue.body || '')
    const route = routeFromUrl(meta.url || '')
    if (!route) {
      return {
        ok: false,
        skip: true,
        reason: 'issue-missing-url',
        issueNumber: n,
      }
    }
    const base = String(input.productionBase || 'https://debbie.codes').replace(/\/+$/, '')
    const pageUrl = `${base}${route === '/' ? '/' : route}`
    return {
      ok: true,
      skip: false,
      reason: 'ok',
      issueNumber: n,
      pageUrl,
      route,
      fingerprint: String(meta.fingerprint || ''),
      visual: String(meta.visual || ''),
    }
  }
  return { ok: false, skip: true, reason: 'no-agent-hunt-issue' }
}

function fetchPrBody(repo, pr) {
  return execFileSync(
    'gh',
    ['api', `repos/${repo}/pulls/${pr}`, '--jq', '.body // ""'],
    { encoding: 'utf8', env: process.env },
  )
}

function fetchIssue(repo, number) {
  const raw = execFileSync(
    'gh',
    [
      'api',
      `repos/${repo}/issues/${number}`,
      '--jq',
      '{number,title,body,labels}',
    ],
    { encoding: 'utf8', env: process.env },
  )
  return JSON.parse(raw)
}

function main() {
  const args = parseArgs(process.argv.slice(2))
  if (args.help) {
    console.error('Usage: node qa/scripts/select-fix-screenshot-target.mjs --pr N')
    process.exit(0)
  }

  const repo = args.repo || process.env.GITHUB_REPOSITORY || ''
  let body = args.prBody
  if (args.prBodyFile)
    body = readFileSync(args.prBodyFile, 'utf8')
  if (!body && args.pr) {
    if (!repo) {
      console.log(JSON.stringify({ ok: false, skip: true, reason: 'missing-repo' }))
      process.exit(0)
    }
    body = fetchPrBody(repo, args.pr)
  }

  /** @type {object[]} */
  let issues = []
  if (args.issuesFile) {
    issues = JSON.parse(readFileSync(args.issuesFile, 'utf8'))
  }
  else {
    const numbers = parseClosingIssueNumbers(body || '')
    if (!repo || numbers.length === 0) {
      const result = selectFixScreenshotTarget({ body, issues: [], productionBase: args.productionBase })
      console.log(JSON.stringify(result))
      process.exit(0)
    }
    for (const n of numbers) {
      try {
        issues.push(fetchIssue(repo, n))
      }
      catch {
        // Issue may be missing; continue
      }
    }
  }

  const result = selectFixScreenshotTarget({
    body,
    issues,
    productionBase: args.productionBase,
  })
  console.log(JSON.stringify(result))
}

const isDirectRun = process.argv[1]
  && import.meta.url === pathToFileURL(process.argv[1]).href
if (isDirectRun)
  main()
