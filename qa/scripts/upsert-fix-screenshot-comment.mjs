#!/usr/bin/env node
/**
 * Upsert a single PR comment with before/after screenshots.
 *
 * Usage:
 *   node qa/scripts/upsert-fix-screenshot-comment.mjs \
 *     --pr 123 \
 *     --body-file /tmp/comment.md
 *   node qa/scripts/upsert-fix-screenshot-comment.mjs --pr 123 --body-file /tmp/comment.md --dry-run
 *
 * Env: GH_TOKEN / GITHUB_TOKEN, GITHUB_REPOSITORY
 *
 * Finds an existing comment containing FIX_COMMENT_MARKER and PATCHes it;
 * otherwise POSTs a new comment. Never creates a second marker comment.
 */
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import process from 'node:process'
import { pathToFileURL } from 'node:url'
import {
  findFixScreenshotComment,
  FIX_COMMENT_MARKER,
} from './qa-screenshots.mjs'

function parseArgs(argv) {
  const out = { pr: '', bodyFile: '', body: '', dryRun: false, help: false, repo: '' }
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (a === '--help' || a === '-h')
      out.help = true
    else if (a === '--dry-run')
      out.dryRun = true
    else if (a === '--pr')
      out.pr = argv[++i] || ''
    else if (a === '--body-file')
      out.bodyFile = argv[++i] || ''
    else if (a === '--body')
      out.body = argv[++i] || ''
    else if (a === '--repo')
      out.repo = argv[++i] || ''
  }
  return out
}

/**
 * Pure decision: create vs update.
 * @param {{ id?: number|string, body?: string }[]} comments
 * @param {string} body
 */
export function planFixScreenshotCommentUpsert(comments, body) {
  const text = String(body || '')
  if (!text.includes(FIX_COMMENT_MARKER)) {
    return { ok: false, reason: 'missing-marker', action: 'none' }
  }
  const existing = findFixScreenshotComment(comments)
  if (existing && existing.id != null) {
    return {
      ok: true,
      action: 'update',
      commentId: existing.id,
      reason: 'found-marker',
    }
  }
  return { ok: true, action: 'create', commentId: null, reason: 'no-existing' }
}

function defaultListComments(repo, pr) {
  const raw = execFileSync(
    'gh',
    [
      'api',
      '--paginate',
      '--slurp',
      `repos/${repo}/issues/${pr}/comments`,
    ],
    { encoding: 'utf8', maxBuffer: 5 * 1024 * 1024, env: process.env },
  )
  const pages = JSON.parse(raw)
  if (!Array.isArray(pages))
    return []
  // --slurp yields an array of page arrays
  if (pages.length && Array.isArray(pages[0]))
    return pages.flat()
  return pages
}

function defaultWriteComment(method, path, body) {
  return execFileSync(
    'gh',
    ['api', '--method', method, path, '--input', '-'],
    {
      encoding: 'utf8',
      input: JSON.stringify({ body }),
      env: process.env,
      maxBuffer: 5 * 1024 * 1024,
    },
  )
}

/**
 * @param {{
 *   repo: string,
 *   pr: number|string,
 *   body: string,
 *   dryRun?: boolean,
 *   listComments?: () => object[],
 *   createComment?: (body: string) => { id?: number|string },
 *   updateComment?: (id: number|string, body: string) => void,
 * }} opts
 */
export function upsertFixScreenshotComment(opts) {
  const repo = String(opts.repo || '').trim()
  const pr = Number.parseInt(String(opts.pr), 10)
  const body = String(opts.body || '')
  if (!repo || !Number.isFinite(pr) || pr <= 0) {
    return { ok: false, reason: 'bad-args' }
  }
  if (!body.includes(FIX_COMMENT_MARKER)) {
    return { ok: false, reason: 'missing-marker' }
  }

  const comments = opts.listComments
    ? opts.listComments()
    : defaultListComments(repo, pr)
  const plan = planFixScreenshotCommentUpsert(comments, body)
  if (!plan.ok)
    return plan

  if (opts.dryRun) {
    return { ok: true, dryRun: true, action: plan.action, commentId: plan.commentId }
  }

  if (plan.action === 'update') {
    if (opts.updateComment) {
      opts.updateComment(plan.commentId, body)
    }
    else {
      defaultWriteComment('PATCH', `repos/${repo}/issues/comments/${plan.commentId}`, body)
    }
    return { ok: true, action: 'update', commentId: plan.commentId }
  }

  if (opts.createComment) {
    const created = opts.createComment(body)
    return { ok: true, action: 'create', commentId: created?.id ?? null }
  }

  const createdRaw = defaultWriteComment('POST', `repos/${repo}/issues/${pr}/comments`, body)
  let createdId = null
  try {
    createdId = JSON.parse(createdRaw).id ?? null
  }
  catch {
    createdId = null
  }
  return { ok: true, action: 'create', commentId: createdId }
}

function main() {
  const args = parseArgs(process.argv.slice(2))
  if (args.help || !args.pr || (!args.bodyFile && !args.body)) {
    console.error('Usage: node qa/scripts/upsert-fix-screenshot-comment.mjs --pr N --body-file FILE [--dry-run]')
    process.exit(args.help ? 0 : 2)
  }
  const body = args.bodyFile ? readFileSync(args.bodyFile, 'utf8') : args.body
  const repo = args.repo || process.env.GITHUB_REPOSITORY || ''
  const result = upsertFixScreenshotComment({
    repo,
    pr: args.pr,
    body,
    dryRun: args.dryRun,
  })
  console.log(JSON.stringify(result))
  if (!result.ok)
    process.exit(1)
}

const isDirectRun = process.argv[1]
  && import.meta.url === pathToFileURL(process.argv[1]).href
if (isDirectRun)
  main()
