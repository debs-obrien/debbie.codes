/**
 * Trusted publish gate helpers used by publish-merge / publish-smoke.
 *
 * Critical: git diff --raw -z MUST be read as a Buffer (spawnSync encoding
 * null, or redirected to a file). Bash $(...) strips NUL and yields 0 rows.
 *
 * CLI (merge gate):
 *   PUBLISH_GATE_MODE=merge node scripts/publish-gate.mjs
 *
 * Env: REPO, HEAD_SHA, BASE_SHA, AUTHOR, HEAD_BRANCH, HEAD_FULL, CHANGED_FILES,
 *      GH_TOKEN, GITHUB_OUTPUT (optional), ALREADY_MERGED
 */
import { Buffer } from 'node:buffer'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import process from 'node:process'
import {
  evaluateEligibility,
  filesFromGitDiffRaw,
  parseFrontmatter,
  parseGitDiffRaw,
  VIDEO_ID_RE,
} from './publish-eligibility.mjs'

export const PUBLISH_QA_CONTEXT = 'publish-qa'

/**
 * Run `git diff --raw --no-renames -z base...head` and return the raw Buffer
 * (NUL separators intact). Throws on non-zero exit.
 * @param {{ cwd?: string, base: string, head: string, gitBin?: string }} opts
 * @returns {Buffer} raw git diff --raw -z output
 */
export function runGitDiffRaw(opts) {
  const gitBin = opts.gitBin || 'git'
  const res = spawnSync(
    gitBin,
    ['diff', '--raw', '--no-renames', '-z', `${opts.base}...${opts.head}`],
    {
      cwd: opts.cwd || process.cwd(),
      encoding: null,
      maxBuffer: 20 * 1024 * 1024,
    },
  )
  if (res.error)
    throw res.error
  if (res.status !== 0) {
    const msg = (res.stderr && res.stderr.toString('utf8')) || `git diff exited ${res.status}`
    const err = new Error(msg)
    // @ts-expect-error status for callers
    err.status = res.status
    throw err
  }
  return Buffer.from(res.stdout || [])
}

/**
 * @param {Buffer} raw
 * @returns {ReturnType<typeof parseGitDiffRaw>} parsed raw-diff rows
 */
export function rowsFromGitDiffRawBuffer(raw) {
  return parseGitDiffRaw(raw)
}

/**
 * Require a successful publish-qa commit status on the exact head SHA.
 * @param {{ context?: string, state?: string, sha?: string }[]} statuses
 * @param {string} headSha
 * @returns {{ ok: boolean, reason: string }} whether the status binds to headSha
 */
export function requirePublishQaStatus(statuses, headSha) {
  const want = String(headSha || '')
  if (!want)
    return { ok: false, reason: 'missing head SHA for publish-qa check' }
  const matches = (statuses || []).filter(
    s => s && s.context === PUBLISH_QA_CONTEXT && (!s.sha || s.sha === want),
  )
  // Combined /statuses list is newest-first; accept latest matching context.
  const latest = matches[0]
  if (!latest)
    return { ok: false, reason: `missing ${PUBLISH_QA_CONTEXT} status on ${want}` }
  if (latest.state !== 'success')
    return { ok: false, reason: `${PUBLISH_QA_CONTEXT} state is ${latest.state} (want success) on ${want}` }
  return { ok: true, reason: `${PUBLISH_QA_CONTEXT}=success on ${want}` }
}

/**
 * Collect existing video ids from content/videos/*.md on disk (main checkout).
 * @param {string} root
 * @returns {string[]} existing YouTube video ids
 */
export function loadExistingVideoIds(root = process.cwd()) {
  const dir = `${root.replace(/\/$/, '')}/content/videos`
  if (!existsSync(dir))
    return []
  const list = spawnSync('ls', [dir], { encoding: 'utf8' })
  if (list.status !== 0)
    return []
  /** @type {string[]} */
  const ids = []
  for (const name of (list.stdout || '').split('\n')) {
    if (!name.endsWith('.md'))
      continue
    const text = readFileSync(`${dir}/${name}`, 'utf8')
    const parsed = parseFrontmatter(text)
    if (!parsed.ok)
      continue
    const video = parsed.data.video
    if (typeof video === 'string' && VIDEO_ID_RE.test(video.trim()))
      ids.push(video.trim())
  }
  return ids
}

/**
 * Evaluate eligibility from a real git range (NUL-safe).
 * @param {{
 *   cwd?: string,
 *   base: string,
 *   head: string,
 *   sameRepo: boolean,
 *   authorLogin: string,
 *   headBranch: string,
 *   changedFiles?: number,
 *   existingVideoIds?: string[],
 *   fileContents?: Record<string, string>,
 *   fileSizes?: Record<string, number>,
 *   fileBytes?: Record<string, Buffer>,
 *   treeModes?: Record<string, string>,
 *   treeTruncated?: boolean,
 * }} input
 */
export function evaluateFromGitRange(input) {
  const raw = runGitDiffRaw({
    cwd: input.cwd,
    base: input.base,
    head: input.head,
  })
  const rows = rowsFromGitDiffRawBuffer(raw)
  const files = filesFromGitDiffRaw(rows)
  return {
    raw,
    rows,
    files,
    result: evaluateEligibility({
      sameRepo: input.sameRepo,
      files,
      fileContents: input.fileContents || {},
      fileSizes: input.fileSizes || {},
      fileBytes: input.fileBytes || {},
      authorLogin: input.authorLogin,
      headBranch: input.headBranch,
      changedFiles: input.changedFiles ?? files.length,
      treeModes: input.treeModes || Object.fromEntries(rows.map(r => [r.path, r.newMode])),
      treeTruncated: input.treeTruncated === true,
      strictMeta: true,
      existingVideoIds: input.existingVideoIds || [],
    }),
  }
}

/**
 * @param {string} repo
 * @param {string} sha
 * @param {(args: string[]) => { status: number, stdout: string, stderr: string }} gh
 */
export function fetchTreeModes(repo, sha, gh) {
  const res = gh(['api', `repos/${repo}/git/trees/${sha}?recursive=1`])
  if (res.status !== 0)
    throw new Error(res.stderr || res.stdout || 'tree API failed')
  const tree = JSON.parse(res.stdout || '{}')
  /** @type {Record<string, string>} */
  const treeModes = {}
  for (const entry of tree.tree || []) {
    if (entry.type === 'blob' && entry.path && entry.mode)
      treeModes[entry.path] = entry.mode
  }
  return {
    treeModes,
    truncated: tree.truncated === true,
  }
}

/**
 * Fetch blob content + size for a path at sha via Contents API.
 * @param {string} repo
 * @param {string} sha
 * @param {string} path
 * @param {(args: string[]) => { status: number, stdout: string, stderr: string }} gh
 */
export function fetchContentBlob(repo, sha, path, gh) {
  const pathApi = path.split('/').map(encodeURIComponent).join('/')
  const res = gh(['api', `repos/${repo}/contents/${pathApi}?ref=${sha}`])
  if (res.status !== 0)
    throw new Error(res.stderr || res.stdout || `contents API failed for ${path}`)
  const payload = JSON.parse(res.stdout || '{}')
  const buf = Buffer.from(payload.content || '', 'base64')
  return {
    text: buf.toString('utf8'),
    bytes: buf,
    size: typeof payload.size === 'number' ? payload.size : buf.length,
  }
}

/**
 * Read commit statuses for a SHA (newest first).
 * @param {string} repo
 * @param {string} sha
 * @param {(args: string[]) => { status: number, stdout: string, stderr: string }} gh
 */
export function fetchCommitStatuses(repo, sha, gh) {
  const res = gh(['api', `repos/${repo}/commits/${sha}/statuses`, '--paginate'])
  if (res.status !== 0)
    throw new Error(res.stderr || res.stdout || 'statuses API failed')
  // --paginate may emit multiple arrays
  const parsed = JSON.parse(`[${(res.stdout || '').trim().replace(/\]\s*\[/g, '],[')}]`)
  const flat = Array.isArray(parsed[0]) ? parsed.flat() : parsed
  return flat.map(s => ({
    context: s.context,
    state: s.state,
    sha: s.sha || sha,
    creator: s.creator?.login,
    target_url: s.target_url,
  }))
}

function defaultGh(args) {
  const res = spawnSync('gh', args, {
    encoding: 'utf8',
    maxBuffer: 20 * 1024 * 1024,
    env: process.env,
  })
  return {
    status: res.status ?? 1,
    stdout: res.stdout || '',
    stderr: res.stderr || '',
  }
}

/**
 * Merge-gate CLI entry used by publish-merge.yml.
 * @param {{ gh?: typeof defaultGh, cwd?: string, env?: NodeJS.ProcessEnv }} [opts]
 */
export async function runMergeGateCli(opts = {}) {
  const env = opts.env || process.env
  const gh = opts.gh || defaultGh
  const cwd = opts.cwd || process.cwd()
  const repo = env.REPO || ''
  const headSha = env.HEAD_SHA || ''
  const baseSha = env.BASE_SHA || ''
  const author = env.AUTHOR || ''
  const headBranch = env.HEAD_BRANCH || ''
  const headFull = env.HEAD_FULL || ''
  const changedFiles = Number(env.CHANGED_FILES || '0')
  const alreadyMerged = env.ALREADY_MERGED === 'true'
  const outDir = '/tmp/publish-gate'
  mkdirSync(outDir, { recursive: true })

  if (alreadyMerged) {
    const payload = {
      eligible: false,
      already_merged: true,
      reason: 'already merged',
      entries: [],
    }
    writeFileSync(`${outDir}/result.json`, JSON.stringify(payload, null, 2))
    writeFileSync(`${outDir}/entries.json`, '[]')
    appendOutput(env, {
      eligible: 'false',
      already_merged: 'true',
      entries_json: '[]',
    })
    return payload
  }

  // B3: require publish-qa success on this exact head before eligibility work.
  const statuses = fetchCommitStatuses(repo, headSha, gh)
  const qa = requirePublishQaStatus(statuses, headSha)
  if (!qa.ok) {
    const payload = {
      eligible: false,
      already_merged: false,
      reason: qa.reason,
      entries: [],
    }
    writeFileSync(`${outDir}/result.json`, JSON.stringify(payload, null, 2))
    writeFileSync(`${outDir}/entries.json`, '[]')
    appendOutput(env, {
      eligible: 'false',
      already_merged: 'false',
      entries_json: '[]',
      reason: qa.reason,
    })
    return payload
  }

  const sameRepo = headFull === repo
  const tree = fetchTreeModes(repo, headSha, gh)

  // NUL-safe: write git output straight to a file via spawn Buffer, not $(...).
  const raw = runGitDiffRaw({ cwd, base: baseSha, head: headSha })
  writeFileSync(`${outDir}/raw.bin`, raw)
  const rows = rowsFromGitDiffRawBuffer(raw)
  const files = filesFromGitDiffRaw(rows)

  /** @type {Record<string, string>} */
  const fileContents = {}
  /** @type {Record<string, number>} */
  const fileSizes = {}
  /** @type {Record<string, Buffer>} */
  const fileBytes = {}

  for (const f of files) {
    if (f.status !== 'added')
      continue
    const blob = fetchContentBlob(repo, headSha, f.filename, gh)
    fileSizes[f.filename] = blob.size
    fileBytes[f.filename] = blob.bytes
    if (f.filename.endsWith('.md'))
      fileContents[f.filename] = blob.text
  }

  const existingVideoIds = loadExistingVideoIds(cwd)
  // Exclude ids that are only in the PR head (added files) so we compare against base tree.
  // loadExistingVideoIds reads working tree (main checkout) — correct for merge job.

  const result = evaluateEligibility({
    sameRepo,
    files,
    fileContents,
    fileSizes,
    fileBytes,
    authorLogin: author,
    headBranch,
    changedFiles,
    treeModes: tree.treeModes,
    treeTruncated: tree.truncated,
    strictMeta: true,
    existingVideoIds,
  })

  writeFileSync(`${outDir}/result.json`, JSON.stringify(result, null, 2))
  writeFileSync(`${outDir}/entries.json`, JSON.stringify(result.entries || []))
  appendOutput(env, {
    eligible: result.eligible ? 'true' : 'false',
    already_merged: 'false',
    entries_json: JSON.stringify(result.entries || []),
    reason: result.reason,
  })
  return result
}

/**
 * @param {NodeJS.ProcessEnv} env
 * @param {Record<string, string>} values
 */
function appendOutput(env, values) {
  const path = env.GITHUB_OUTPUT
  if (!path)
    return
  const lines = []
  for (const [k, v] of Object.entries(values)) {
    if (k === 'entries_json' || (v && v.includes('\n'))) {
      lines.push(`${k}<<EOF`, v, 'EOF')
    }
    else {
      lines.push(`${k}=${v}`)
    }
  }
  writeFileSync(path, `${lines.join('\n')}\n`, { flag: 'a' })
}

const isMain = process.argv[1] && process.argv[1].endsWith('publish-gate.mjs')
if (isMain && process.env.PUBLISH_GATE_MODE === 'merge') {
  runMergeGateCli().catch((err) => {
    console.error(err)
    process.exit(1)
  })
}
