/**
 * Shared helpers for agent-hunt / agent-fix screenshots.
 *
 * Images live on orphan branch `qa-screenshots` and are referenced by
 * commit-pinned raw.githubusercontent.com URLs (GitHub cannot attach images
 * via the Issues/PR API).
 *
 * Run tests: node --test qa/scripts/qa-screenshots.test.mjs
 */
import { Buffer } from 'node:buffer'
import { createHash } from 'node:crypto'
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { basename, join } from 'node:path'
import { isAllowedPreviewUrl } from '../../scripts/publish-qa-checks.mjs'

/** Orphan branch that holds only PNG screenshots (never main). */
export const SCREENSHOT_BRANCH = 'qa-screenshots'

/** Marker used to upsert a single PR comment in place. */
export const FIX_COMMENT_MARKER = '<!-- agent-fix-screenshots -->'

/**
 * Wrap text in a markdown code span without letting backticks break the span.
 * @param {unknown} value
 */
export function safeCodeSpan(value = '') {
  const text = String(value ?? '').replace(/`+/g, '')
  return `\`${text}\``
}

/** PNG signature (8 bytes). */
export const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A])

/** Soft cap per file (bytes). Keeps the orphan branch small. */
export const MAX_PNG_BYTES = 2 * 1024 * 1024

/** Soft cap per publish batch. */
export const MAX_PNG_COUNT = 20

/** Desktop viewport used for hunt/fix shots. */
export const DESKTOP_VIEWPORT = { width: 1280, height: 800 }

const SAFE_BASENAME_RE = /^[a-z0-9][a-z0-9._-]{0,120}\.png$/

/**
 * Sanitize a free-form label into a safe PNG basename (no path separators).
 * Returns empty string when nothing usable remains.
 * @param {string} input
 * @returns {string} Safe `*.png` basename, or empty string when invalid
 */
export function sanitizeScreenshotBasename(input = '') {
  let name = String(input || '').trim().toLowerCase()
  name = name.replace(/\.png$/i, '')
  name = name.replace(/[^a-z0-9._-]+/g, '-')
  name = name.replace(/-+/g, '-').replace(/^[-.]+|[-.]+$/g, '')
  if (!name)
    return ''
  if (name.length > 120)
    name = name.slice(0, 120).replace(/[-.]+$/g, '')
  const withExt = `${name}.png`
  if (!SAFE_BASENAME_RE.test(withExt))
    return ''
  if (withExt.includes('..'))
    return ''
  return withExt
}

/**
 * True when buffer starts with PNG magic bytes.
 * @param {Buffer} buf
 */
export function isPngBuffer(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < PNG_MAGIC.length)
    return false
  return PNG_MAGIC.compare(buf, 0, PNG_MAGIC.length, 0, PNG_MAGIC.length) === 0
}

/**
 * Validate one PNG on disk: magic, size, safe basename.
 * @param {string} filePath
 * @param {{ maxBytes?: number }} [opts]
 * @returns {{ ok: true, bytes: number, basename: string } | { ok: false, reason: string }} Validation result
 */
export function validatePngFile(filePath, opts = {}) {
  const maxBytes = opts.maxBytes ?? MAX_PNG_BYTES
  const base = basename(String(filePath || ''))
  if (!SAFE_BASENAME_RE.test(base))
    return { ok: false, reason: 'unsafe-basename' }
  if (!existsSync(filePath))
    return { ok: false, reason: 'missing-file' }
  let st
  try {
    st = statSync(filePath)
  }
  catch {
    return { ok: false, reason: 'stat-failed' }
  }
  if (!st.isFile())
    return { ok: false, reason: 'not-a-file' }
  if (st.size <= 0)
    return { ok: false, reason: 'empty-file' }
  if (st.size > maxBytes)
    return { ok: false, reason: 'too-large' }
  const head = readFileSync(filePath).subarray(0, PNG_MAGIC.length)
  if (!isPngBuffer(head))
    return { ok: false, reason: 'not-png' }
  // Reject obvious executable wrappers: shebang after fake rename is already
  // caught by magic check. Extra: refuse mode bits we cannot trust from artifact.
  return { ok: true, bytes: st.size, basename: base }
}

/**
 * Validate a directory of PNGs (non-recursive). Caps count.
 * When `requiredBasenames` is set, the directory must contain exactly those
 * PNG names (nothing more, nothing less).
 * @param {string} dir
 * @param {{ maxBytes?: number, maxCount?: number, requiredBasenames?: string[] }} [opts]
 * @returns {{ ok: boolean, reason: string, files: string[], errors: { file: string, reason: string }[] }} Batch validation result
 */
export function validateScreenshotBatch(dir, opts = {}) {
  const maxCount = opts.maxCount ?? MAX_PNG_COUNT
  const maxBytes = opts.maxBytes ?? MAX_PNG_BYTES
  if (!existsSync(dir)) {
    return { ok: false, reason: 'missing-dir', files: [], errors: [] }
  }
  const names = readdirSync(dir)
    .filter(n => n.toLowerCase().endsWith('.png'))
    .sort()
  if (Array.isArray(opts.requiredBasenames)) {
    const required = [...opts.requiredBasenames].map(String).sort()
    if (names.length !== required.length || names.some((n, i) => n !== required[i])) {
      return {
        ok: false,
        reason: 'unexpected-files',
        files: [],
        errors: [{
          file: dir,
          reason: `expected exactly [${required.join(', ')}] got [${names.join(', ')}]`,
        }],
      }
    }
  }
  if (names.length === 0) {
    return { ok: true, reason: 'empty', files: [], errors: [] }
  }
  if (names.length > maxCount) {
    return {
      ok: false,
      reason: 'too-many',
      files: [],
      errors: [{ file: dir, reason: `count ${names.length} > ${maxCount}` }],
    }
  }
  /** @type {string[]} */
  const files = []
  /** @type {{ file: string, reason: string }[]} */
  const errors = []
  for (const name of names) {
    const full = join(dir, name)
    const result = validatePngFile(full, { maxBytes })
    if (!result.ok) {
      errors.push({ file: name, reason: result.reason })
      continue
    }
    files.push(full)
  }
  if (errors.length) {
    return { ok: false, reason: 'invalid-files', files, errors }
  }
  return { ok: true, reason: 'ok', files, errors: [] }
}

/**
 * Commit-pinned raw URL for a path on the screenshots branch.
 * @param {{ owner: string, repo: string, sha: string, relPath: string }} opts
 */
export function buildRawScreenshotUrl(opts) {
  const owner = String(opts.owner || '').trim()
  const repo = String(opts.repo || '').trim()
  const sha = String(opts.sha || '').trim()
  const relPath = String(opts.relPath || '').replace(/^\/+/, '')
  if (!owner || !repo || !sha || !relPath)
    return ''
  if (relPath.includes('..'))
    return ''
  return `https://raw.githubusercontent.com/${owner}/${repo}/${sha}/${relPath}`
}

/**
 * Should this candidate get a screenshot when filed?
 * Non-visual bugs (dead link, 404 URL) omit `visual` or set visual: false.
 * Also infers visual from fingerprint / body when the agent forgot `visual: true`
 * (e.g. broken on-page images / thumbnails) so HAS_SHOTS is not stuck at 0.
 * @param {Record<string, string>} meta
 * @param {string} [body]
 */
export function isVisualCandidate(meta = {}, body = '') {
  const visual = String(meta.visual || '').trim().toLowerCase()
  if (visual === 'false' || visual === '0' || visual === 'no')
    return false
  if (visual === 'true' || visual === '1' || visual === 'yes')
    return true
  if (String(meta.screenshot || '').trim())
    return true
  const fp = String(meta.fingerprint || '').toLowerCase()
  if (/image|thumb|cdn|overflow|layout|screenshot|visual/.test(fp))
    return true
  if (/\b(?:naturalWidth|broken image|Image CDN|thumbnail|overflow)\b/i.test(String(body || '')))
    return true
  return false
}

/**
 * Inject (or replace) a Screenshot section with an inline image.
 * @param {string} body
 * @param {string} imageUrl
 * @param {{ alt?: string }} [opts]
 */
export function injectScreenshotMarkdown(body = '', imageUrl = '', opts = {}) {
  const url = String(imageUrl || '').trim()
  if (!url)
    return String(body)
  const alt = String(opts.alt || 'Bug screenshot').replace(/[[\]]/g, '')
  const section = `## Screenshot\n\n![${alt}](${url})\n`
  const text = String(body)
  if (/^## Screenshot\b/m.test(text)) {
    return text.replace(/^## Screenshot\b[^\n]*\n(?:(?!^## )[\s\S])*/m, `${section}\n`)
  }
  // Prefer before Suggested next step; else append.
  if (/^## Suggested next step\b/m.test(text)) {
    return text.replace(/^## Suggested next step\b/m, `${section}\n## Suggested next step`)
  }
  return `${text.trimEnd()}\n\n${section}`
}

/**
 * Build the upserted PR comment body (before/after).
 * @param {{ beforeUrl?: string, afterUrl?: string, productionUrl?: string, previewUrl?: string, issueNumber?: number|string, pages?: { label: string, beforeUrl?: string, afterUrl?: string }[] }} input
 */
export function buildFixScreenshotComment(input = {}) {
  const pages = Array.isArray(input.pages) && input.pages.length
    ? input.pages
    : [{
        label: 'Affected page',
        beforeUrl: input.beforeUrl,
        afterUrl: input.afterUrl,
      }]

  const lines = [
    FIX_COMMENT_MARKER,
    '## Agent fix screenshots',
    '',
    'Desktop (1280x800) before/after for the agent-hunt issue this PR closes.',
    '',
  ]
  if (input.issueNumber) {
    lines.push(`- Issue: #${input.issueNumber}`)
  }
  if (input.productionUrl) {
    lines.push(`- Before host: ${safeCodeSpan(input.productionUrl)}`)
  }
  if (input.previewUrl) {
    lines.push(`- After host: ${safeCodeSpan(input.previewUrl)}`)
  }
  lines.push('')

  for (const page of pages) {
    lines.push(`### ${page.label || 'Page'}`)
    lines.push('')
    lines.push('| Before (production) | After (deploy preview) |')
    lines.push('| --- | --- |')
    const before = page.beforeUrl
      ? `![before](${page.beforeUrl})`
      : '_no image_'
    const after = page.afterUrl
      ? `![after](${page.afterUrl})`
      : '_no image_'
    lines.push(`| ${before} | ${after} |`)
    lines.push('')
  }

  lines.push('_Updated in place on each push; images are commit-pinned on the `qa-screenshots` branch._')
  lines.push('')
  return lines.join('\n')
}

/** github-actions[bot] identity for GITHUB_TOKEN comments. */
export const SCREENSHOT_BOT_LOGIN = 'github-actions[bot]'
export const SCREENSHOT_BOT_ID = 41898282

/**
 * True when the comment author is github-actions[bot] (login + Bot + id).
 * @param {{ login?: string, type?: string, id?: number|string } | null | undefined} user
 */
export function isScreenshotBotUser(user) {
  if (!user || typeof user !== 'object')
    return false
  if (String(user.login || '') !== SCREENSHOT_BOT_LOGIN)
    return false
  if (String(user.type || '') !== 'Bot')
    return false
  return Number(user.id) === SCREENSHOT_BOT_ID
}

/**
 * Find the existing bot comment to update (by marker + bot author).
 * Ignores human comments that merely quote the marker.
 * @param {{ id?: number|string, body?: string, user?: { login?: string, type?: string, id?: number|string } }[]} comments
 */
export function findFixScreenshotComment(comments = []) {
  for (const c of comments) {
    if (!isScreenshotBotUser(c?.user))
      continue
    const body = String(c?.body || '')
    if (body.includes(FIX_COMMENT_MARKER))
      return c
  }
  return null
}

/**
 * Pathname-only site path. Strips protocol-relative and absolute URL tricks.
 * @param {string} route
 * @returns {string} Path beginning with `/`
 */
export function normalizeSitePath(route = '/') {
  let p = String(route || '/')
  try {
    if (/^https?:\/\//i.test(p))
      p = new URL(p).pathname || '/'
  }
  catch {
    // keep p
  }
  p = p.split(/[?#]/)[0] || '/'
  while (p.startsWith('//'))
    p = p.slice(1)
  if (!p.startsWith('/'))
    p = `/${p}`
  p = p.replace(/\/{2,}/g, '/')
  if (p.length > 1)
    p = p.replace(/\/+$/, '')
  return p || '/'
}

/**
 * Join a path onto a verified deploy-preview origin without host overrides.
 * @param {string} previewBase
 * @param {string} route
 * @returns {string} Absolute URL on the preview origin, or empty when invalid
 */
export function joinPreviewPath(previewBase, route = '/') {
  const base = String(previewBase || '').trim()
  if (!isAllowedPreviewUrl(base) && !isAllowedPreviewUrl(`${base}/`))
    return ''
  let origin
  try {
    origin = new URL(base).origin
  }
  catch {
    return ''
  }
  const path = normalizeSitePath(route)
  const out = new URL(origin)
  out.pathname = path
  out.search = ''
  out.hash = ''
  return out.href
}

/**
 * Only capture production (debbie.codes) or allowed Netlify deploy-preview hosts.
 * @param {string} url
 * @param {{ productionHosts?: string[] }} [opts]
 */
export function isAllowedCaptureUrl(url, opts = {}) {
  const hosts = opts.productionHosts || ['debbie.codes']
  let u
  try {
    u = new URL(String(url || ''))
  }
  catch {
    return false
  }
  if (u.protocol !== 'https:')
    return false
  if (hosts.includes(u.hostname))
    return true
  return isAllowedPreviewUrl(u.origin) || isAllowedPreviewUrl(`${u.origin}/`)
}

/**
 * Parse issue numbers this PR claims to close/fix.
 * @param {string} text
 * @returns {number[]} Sorted unique issue numbers
 */
export function parseClosingIssueNumbers(text = '') {
  const re = /\b(?:close[sd]?|fix(?:e[sd])?|resolve[sd]?)\s+#(\d+)\b/gi
  /** @type {Set<number>} */
  const out = new Set()
  for (const m of String(text).matchAll(re)) {
    const n = Number.parseInt(m[1], 10)
    if (Number.isFinite(n) && n > 0)
      out.add(n)
  }
  return [...out].sort((a, b) => a - b)
}

/**
 * Find `gh ... --jq EXPR` calls where EXPR is not a single quoted argv token.
 * Catches `--jq .head.repo.full_name // empty` (shell splits into 3 args).
 * @param {string} script
 * @returns {string[]} Offending lines / markers
 */
export function findUnquotedGhJqArgs(script) {
  /** @type {string[]} */
  const bad = []
  const lines = String(script || '').split('\n')
  for (const line of lines) {
    if (!/\bgh\b/.test(line) || !/--jq\b/.test(line))
      continue
    const m = line.match(/--jq\s+(\S+)/)
    if (!m)
      continue
    const arg = m[1]
    if (!(arg.startsWith('\'') || arg.startsWith('"')))
      bad.push(line.trim())
  }
  // Unquoted jq with `//` is always wrong (shell word-splits).
  if (script.includes('--jq') && /--jq\s+\.\S*\s+\/\//.test(script))
    bad.push('unquoted --jq expression containing //')
  return bad
}

/**
 * Parse a pull request number: digits only (rejects "772abc").
 * @param {unknown} value
 * @returns {number} Positive int, or 0 when invalid
 */
export function parsePrNumber(value) {
  const raw = String(value ?? '').trim()
  if (!/^\d+$/.test(raw))
    return 0
  const n = Number.parseInt(raw, 10)
  if (!Number.isFinite(n) || n <= 0)
    return 0
  return n
}

/**
 * Canonical Netlify deploy-preview URL for this site.
 * @param {number|string} prNumber
 */
export function deployPreviewUrl(prNumber) {
  const n = parsePrNumber(prNumber)
  if (!n)
    return ''
  return `https://deploy-preview-${n}--debbiecodes.netlify.app`
}

/**
 * Stable short id for a run folder (not secret).
 * @param {string} seed
 */
export function shortRunId(seed = '') {
  const h = createHash('sha256').update(String(seed || Date.now())).digest('hex')
  return h.slice(0, 12)
}

/**
 * Relative path on the screenshots branch for a hunt image.
 * @param {{ runId: string, basename: string }} opts
 */
export function huntRelPath(opts) {
  const runId = sanitizeScreenshotBasename(opts.runId).replace(/\.png$/, '') || 'run'
  const base = sanitizeScreenshotBasename(opts.basename)
  if (!base)
    return ''
  return `hunt/${runId}/${base}`
}

/**
 * Relative path on the screenshots branch for a fix image.
 * @param {{ prNumber: number|string, basename: string }} opts
 */
export function fixRelPath(opts) {
  const pr = parsePrNumber(opts.prNumber)
  if (!pr)
    return ''
  const base = sanitizeScreenshotBasename(opts.basename)
  if (!base)
    return ''
  return `fix/pr-${pr}/${base}`
}
