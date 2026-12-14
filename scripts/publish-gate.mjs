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
import { randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import process from 'node:process'
import {
  evaluateEligibility,
  filesFromGitDiffRaw,
  parseFrontmatter,
  parseGitDiffRaw,
  sanitizeLogReason,
  VIDEO_ID_RE,
} from './publish-eligibility.mjs'

export { LOG_REASON_MAX, sanitizeLogReason } from './publish-eligibility.mjs'

export {
  assertPublishEnvironment,
  fetchEnvironmentPolicy,
  PUBLISH_ENVIRONMENT,
} from './publish-env.mjs'

export const PUBLISH_QA_CONTEXT = 'publish-qa'
export const PUBLISH_CHECK_WORKFLOW_PATH = '.github/workflows/publish-check.yml'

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
 * Convenience-only: successful publish-qa commit status on the exact head SHA.
 * Not authoritative: anyone with write can forge this (see requirePublishCheckQaRun).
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
 * Describe a workflow-run pull_requests[].base.repo for logs (ids/names/urls only).
 * @param {{ id?: number | string, name?: string, url?: string, full_name?: string } | null | undefined} repo
 * @returns {string} safe short description
 */
export function describeWorkflowRunBaseRepo(repo) {
  if (!repo || typeof repo !== 'object')
    return '(empty)'
  const parts = []
  if (repo.id != null && String(repo.id) !== '')
    parts.push(`id=${repo.id}`)
  if (repo.name != null && String(repo.name) !== '')
    parts.push(`name=${repo.name}`)
  if (repo.full_name != null && String(repo.full_name) !== '')
    parts.push(`full_name=${repo.full_name}`)
  if (repo.url != null && String(repo.url) !== '')
    parts.push(`url=${repo.url}`)
  return parts.length ? parts.join(' ') : '(empty)'
}

/**
 * Match pull_requests[].base.repo to the expected base repo (fail-closed).
 *
 * The workflow-run API returns `{id, name, url}` without `full_name`. Require
 * numeric `base.repo.id` === `run.repository.id`. If `base.repo.url` is present,
 * it must also equal the expected API URL. Missing ids reject.
 *
 * @param {{ id?: number | string, name?: string, url?: string, full_name?: string } | null | undefined} baseRepoObj
 * @param {string} expectedFullName owner/name
 * @param {{ id?: number | string, name?: string, url?: string, full_name?: string } | null | undefined} runRepository
 * @returns {boolean} whether base repo matches expected
 */
export function matchesWorkflowRunBaseRepo(baseRepoObj, expectedFullName, runRepository) {
  const want = String(expectedFullName || '')
  if (!want || !baseRepoObj || typeof baseRepoObj !== 'object')
    return false

  const runRepo = runRepository && typeof runRepository === 'object' ? runRepository : null
  if (!runRepo)
    return false

  const runFull = String(runRepo.full_name || '')
  // If the run itself is not on the expected base repo, never trust its PR list.
  if (runFull && runFull !== want)
    return false

  const baseId = baseRepoObj.id
  const runId = runRepo.id
  if (
    typeof baseId !== 'number'
    || typeof runId !== 'number'
    || !Number.isSafeInteger(baseId)
    || !Number.isSafeInteger(runId)
    || baseId <= 0
    || runId <= 0
    || baseId !== runId
  ) {
    return false
  }

  // Secondary assert only: when url is present it must match expected.
  if (baseRepoObj.url != null && String(baseRepoObj.url) !== '') {
    const wantUrl = `https://api.github.com/repos/${want}`
    if (String(baseRepoObj.url) !== wantUrl)
      return false
  }

  return true
}

/**
 * N3 + M2: require a real publish-check.yml run with a successful (non-skipped)
 * qa job, bound to this PR number and base ref main on the base repo.
 * Commit status alone is not trusted.
 * @param {{
 *   run?: {
 *     path?: string,
 *     event?: string,
 *     head_sha?: string,
 *     conclusion?: string,
 *     status?: string,
 *     name?: string,
 *     display_title?: string,
 *     id?: number | string,
 *     repository?: { id?: number | string, name?: string, url?: string, full_name?: string },
 *     head_repository?: { full_name?: string } | null,
 *     pull_requests?: {
 *       number?: number,
 *       base?: { ref?: string, repo?: { id?: number | string, name?: string, url?: string, full_name?: string } },
 *     }[],
 *   } | null,
 *   jobs?: { name?: string, conclusion?: string, status?: string }[],
 *   headSha: string,
 *   prNumber?: number | string,
 *   baseRef?: string,
 *   baseRepo?: string,
 * }} input
 * @returns {{ ok: boolean, reason: string }} whether the publish-check qa job binds
 */
export function requirePublishCheckQaRun(input) {
  const want = String(input.headSha || '')
  if (!want)
    return { ok: false, reason: 'missing head SHA for publish-check QA binding' }
  const run = input.run
  if (!run)
    return { ok: false, reason: `no publish-check workflow run for ${want}` }
  const path = String(run.path || '')
  if (path !== PUBLISH_CHECK_WORKFLOW_PATH) {
    return {
      ok: false,
      reason: `workflow path is ${path || '(empty)'} (want ${PUBLISH_CHECK_WORKFLOW_PATH})`,
    }
  }
  const event = String(run.event || '')
  // workflow_dispatch is QA-only: its head_sha is main, not the PR head, so it
  // must never satisfy the merge gate. Close/reopen or push for a real PR run.
  if (event !== 'pull_request') {
    return {
      ok: false,
      reason: `workflow event is ${event || '(empty)'} (want pull_request; workflow_dispatch is QA-only)`,
    }
  }
  if (String(run.head_sha || '') !== want) {
    return {
      ok: false,
      reason: `run head_sha ${run.head_sha || '(empty)'} != PR head ${want}`,
    }
  }
  if (String(run.conclusion || '') !== 'success') {
    return {
      ok: false,
      reason: `publish-check conclusion is ${run.conclusion || '(empty)'} (want success)`,
    }
  }

  const baseRepo = String(input.baseRepo || '')
  if (baseRepo) {
    const runRepo = String(run.repository?.full_name || '')
    if (runRepo && runRepo !== baseRepo) {
      return {
        ok: false,
        reason: `publish-check ran on ${runRepo} (want base repo ${baseRepo})`,
      }
    }
    const headRepo = run.head_repository?.full_name
    if (headRepo && String(headRepo) !== baseRepo) {
      return {
        ok: false,
        reason: `publish-check head_repository is ${headRepo} (fork runs are not trusted)`,
      }
    }
  }

  const wantPr = input.prNumber != null && String(input.prNumber) !== ''
    ? Number(input.prNumber)
    : null
  const wantBase = String(input.baseRef || 'main')
  if (wantBase !== 'main') {
    return {
      ok: false,
      reason: `base ref must be main (got ${wantBase})`,
    }
  }
  if (wantPr != null && Number.isFinite(wantPr)) {
    const prs = Array.isArray(run.pull_requests) ? run.pull_requests : []
    // run.pull_requests can list every open PR sharing the head; require exactly one.
    if (prs.length !== 1) {
      return {
        ok: false,
        reason: `publish-check run.pull_requests length is ${prs.length} (want exactly 1)`,
      }
    }
    const only = prs[0]
    if (Number(only?.number) !== wantPr) {
      return {
        ok: false,
        reason: `publish-check run.pull_requests[0] is #${only?.number} (want #${wantPr})`,
      }
    }
    if (String(only?.base?.ref || '') !== 'main') {
      return {
        ok: false,
        reason: `publish-check run.pull_requests[0] base is '${only?.base?.ref || ''}' (want main)`,
      }
    }
    // Workflow-run pull_requests[].base.repo is {id,name,url} (no full_name).
    if (baseRepo && !matchesWorkflowRunBaseRepo(only?.base?.repo, baseRepo, run.repository)) {
      return {
        ok: false,
        reason: `publish-check run.pull_requests[0] base repo is ${describeWorkflowRunBaseRepo(only?.base?.repo)} (want ${baseRepo})`,
      }
    }
  }

  const jobs = Array.isArray(input.jobs) ? input.jobs : []
  const qa = jobs.find(j => j && j.name === 'qa')
  if (!qa)
    return { ok: false, reason: 'publish-check run has no qa job' }
  if (String(qa.conclusion || '') === 'skipped') {
    return { ok: false, reason: 'publish-check qa job was skipped (not a real QA pass)' }
  }
  if (String(qa.conclusion || '') !== 'success') {
    return {
      ok: false,
      reason: `publish-check qa conclusion is ${qa.conclusion || '(empty)'} (want success)`,
    }
  }
  return {
    ok: true,
    reason: `publish-check.yml ${event} run ${run.id || ''} qa=success on ${want} for PR #${wantPr ?? '?'}`,
  }
}

/**
 * M2 belt: commits/{sha}/pulls must list exactly one open PR, and it must be
 * this PR into main on the base repo. run.pull_requests alone is forgeable
 * because it lists every open PR sharing the head SHA/branch.
 * @param {{
 *   pulls?: {
 *     number?: number,
 *     state?: string,
 *     base?: { ref?: string, repo?: { full_name?: string } },
 *     head?: { repo?: { full_name?: string } },
 *   }[],
 *   prNumber: number | string,
 *   baseRepo?: string,
 *   headSha?: string,
 * }} input
 * @returns {{ ok: boolean, reason: string }} sole-open-PR check result
 */
export function requireSoleOpenPrForHead(input) {
  const wantPr = Number(input.prNumber)
  if (!Number.isFinite(wantPr))
    return { ok: false, reason: 'missing PR number for sole-open-PR check' }
  const pulls = Array.isArray(input.pulls) ? input.pulls : []
  const open = pulls.filter((p) => {
    const state = String(p?.state || 'open').toLowerCase()
    return state === 'open'
  })
  const headLabel = input.headSha ? ` for head ${input.headSha}` : ''
  if (open.length !== 1) {
    return {
      ok: false,
      reason: `expected exactly one open PR${headLabel} (got ${open.length})`,
    }
  }
  const only = open[0]
  if (Number(only.number) !== wantPr) {
    return {
      ok: false,
      reason: `sole open PR is #${only.number} (want #${wantPr})`,
    }
  }
  if (String(only.base?.ref || '') !== 'main') {
    return {
      ok: false,
      reason: `sole open PR #${wantPr} base is '${only.base?.ref || ''}' (want main)`,
    }
  }
  const baseRepo = String(input.baseRepo || '')
  if (baseRepo) {
    const baseFull = only.base?.repo?.full_name
    if (baseFull && String(baseFull) !== baseRepo) {
      return {
        ok: false,
        reason: `sole open PR base repo is ${baseFull} (want ${baseRepo})`,
      }
    }
    const headFull = only.head?.repo?.full_name
    if (headFull && String(headFull) !== baseRepo) {
      return {
        ok: false,
        reason: `sole open PR head repo is ${headFull} (forks are not trusted)`,
      }
    }
  }
  return {
    ok: true,
    reason: `sole open PR #${wantPr} into main${headLabel}`,
  }
}

/**
 * List PRs for a commit (groot preview).
 * @param {string} repo
 * @param {string} headSha
 * @param {(args: string[]) => { status: number, stdout: string, stderr: string }} gh
 * @returns {object[]} pull request objects
 */
export function fetchCommitPulls(repo, headSha, gh) {
  const res = gh([
    'api',
    `repos/${repo}/commits/${encodeURIComponent(headSha)}/pulls`,
    '-H',
    'Accept: application/vnd.github.groot-preview+json',
  ])
  if (res.status !== 0)
    throw new Error(res.stderr || res.stdout || 'list commit pulls failed')
  const payload = JSON.parse(res.stdout || '[]')
  return Array.isArray(payload) ? payload : []
}

/**
 * Collect existing video ids from content/videos/*.md on disk.
 *
 * On publish-check pull_request jobs the checkout is the PR merge ref, so the
 * PR's own added video file is already on disk. Pass those paths in
 * `excludePaths` so we only treat base (main) ids as existing. publish-merge
 * checks out main only, so excludePaths is unnecessary there.
 *
 * Podcasts have no parallel existing-id scan (no url/id duplicate gate).
 *
 * @param {string} root
 * @param {{ excludePaths?: string[] }} [opts]
 * @returns {string[]} existing YouTube video ids
 */
export function loadExistingVideoIds(root = process.cwd(), opts = {}) {
  const dir = `${root.replace(/\/$/, '')}/content/videos`
  if (!existsSync(dir))
    return []
  const exclude = new Set(
    (opts.excludePaths || [])
      .map(p => String(p || '').replace(/^\.\//, ''))
      .filter(Boolean),
  )
  const list = spawnSync('ls', [dir], { encoding: 'utf8' })
  if (list.status !== 0)
    return []
  /** @type {string[]} */
  const ids = []
  for (const name of (list.stdout || '').split('\n')) {
    if (!name.endsWith('.md'))
      continue
    const rel = `content/videos/${name}`
    if (exclude.has(rel))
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
 * Read commit statuses for a SHA (newest first). Convenience only: not proof of QA.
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

/**
 * Fetch one workflow run by id.
 * @param {string} repo
 * @param {string | number} runId
 * @param {(args: string[]) => { status: number, stdout: string, stderr: string }} gh
 */
export function fetchWorkflowRun(repo, runId, gh) {
  const res = gh(['api', `repos/${repo}/actions/runs/${runId}`])
  if (res.status !== 0)
    throw new Error(res.stderr || res.stdout || `workflow run ${runId} fetch failed`)
  return JSON.parse(res.stdout || '{}')
}

/**
 * Fetch jobs for a workflow run.
 * @param {string} repo
 * @param {string | number} runId
 * @param {(args: string[]) => { status: number, stdout: string, stderr: string }} gh
 */
export function fetchWorkflowRunJobs(repo, runId, gh) {
  const res = gh(['api', `repos/${repo}/actions/runs/${runId}/jobs`, '--paginate'])
  if (res.status !== 0)
    throw new Error(res.stderr || res.stdout || `workflow jobs ${runId} fetch failed`)
  const parsed = JSON.parse(`[${(res.stdout || '').trim().replace(/\}\s*\{/g, '},{')}]`)
  // paginate may return {jobs:[...]} objects or a single object
  const objs = Array.isArray(parsed) ? parsed : [parsed]
  /** @type {{ name?: string, conclusion?: string, status?: string }[]} */
  const jobs = []
  for (const obj of objs) {
    if (obj && Array.isArray(obj.jobs))
      jobs.push(...obj.jobs)
    else if (obj && Array.isArray(obj))
      jobs.push(...obj)
  }
  return jobs
}

/**
 * Find the latest completed publish-check.yml pull_request run for a head SHA.
 * Prefer runs bound to prNumber with base main when provided (M2).
 * workflow_dispatch runs are ignored (QA-only; never merge).
 * @param {string} repo
 * @param {string} headSha
 * @param {(args: string[]) => { status: number, stdout: string, stderr: string }} gh
 * @param {{ prNumber?: number | string, baseRef?: string, baseRepo?: string }} [opts]
 */
export function findLatestPublishCheckRun(repo, headSha, gh, opts = {}) {
  const res = gh([
    'api',
    `repos/${repo}/actions/workflows/publish-check.yml/runs?head_sha=${encodeURIComponent(headSha)}&status=completed&per_page=20`,
  ])
  if (res.status !== 0)
    throw new Error(res.stderr || res.stdout || 'list publish-check runs failed')
  const payload = JSON.parse(res.stdout || '{}')
  const runs = Array.isArray(payload.workflow_runs) ? payload.workflow_runs : []
  const wantPr = opts.prNumber != null && String(opts.prNumber) !== ''
    ? Number(opts.prNumber)
    : null
  const wantBase = String(opts.baseRef || 'main')
  const wantRepo = String(opts.baseRepo || repo || '')
  const candidates = runs.filter((r) => {
    const pathOk = String(r.path || '') === PUBLISH_CHECK_WORKFLOW_PATH
    const eventOk = r.event === 'pull_request'
    if (!pathOk || !eventOk || String(r.head_sha || '') !== headSha)
      return false
    if (wantRepo) {
      const runRepo = String(r.repository?.full_name || '')
      if (runRepo && runRepo !== wantRepo)
        return false
      const headRepo = r.head_repository?.full_name
      if (headRepo && String(headRepo) !== wantRepo)
        return false
    }
    return true
  })
  if (wantPr != null && Number.isFinite(wantPr)) {
    const bound = candidates.find((r) => {
      const prs = Array.isArray(r.pull_requests) ? r.pull_requests : []
      if (prs.length !== 1)
        return false
      const only = prs[0]
      if (Number(only?.number) !== wantPr)
        return false
      if (String(only?.base?.ref || '') !== wantBase)
        return false
      // Same truncated shape as GET /actions/runs/{id} pull_requests[].base.repo.
      if (wantRepo && !matchesWorkflowRunBaseRepo(only?.base?.repo, wantRepo, r.repository))
        return false
      return true
    })
    return bound || null
  }
  return candidates[0] || null
}

/**
 * Whether a workflow_run is a successful Publish check trigger.
 * `run.name` follows `run-name:` (e.g. "Publish check (#758)"), so match by
 * prefix + path, not exact equality with the workflow's static name.
 * @param {{ name?: string, conclusion?: string, path?: string }} run
 * @returns {{ ok: boolean, reason: string }} trigger check result
 */
export function isSuccessfulPublishCheckTrigger(run) {
  const name = String(run?.name || '')
  const conclusion = String(run?.conclusion || '')
  const path = String(run?.path || '')
  if (!name.startsWith('Publish check')) {
    return {
      ok: false,
      reason: sanitizeLogReason(
        `trigger name is '${name || '(empty)'}' (want name starting with "Publish check")`,
      ),
    }
  }
  if (conclusion !== 'success') {
    return {
      ok: false,
      reason: sanitizeLogReason(
        `trigger conclusion is '${conclusion || '(empty)'}' (want success)`,
      ),
    }
  }
  if (path !== PUBLISH_CHECK_WORKFLOW_PATH) {
    return {
      ok: false,
      reason: sanitizeLogReason(
        `trigger path is '${path || '(empty)'}' (want ${PUBLISH_CHECK_WORKFLOW_PATH})`,
      ),
    }
  }
  return {
    ok: true,
    reason: sanitizeLogReason(`successful Publish check trigger (${name})`),
  }
}

/**
 * Merge-path decision after a successful Publish check workflow_run.
 * Non-eligible triggers skip (no merge, no failure). Eligible PRs continue
 * into the fail-closed merge guards (trusted QA, env policy, checks, etc.).
 * @param {{
 *   triggerRun?: { name?: string, conclusion?: string, path?: string } | null,
 *   eligible?: boolean,
 *   alreadyMerged?: boolean,
 *   eligibleReason?: string,
 * }} input
 * @returns {{ action: 'fail' | 'skip' | 'continue', merge: boolean, reason: string }} whether to fail, soft-skip, or continue into merge
 */
export function decidePublishMergeGate(input) {
  const trigger = isSuccessfulPublishCheckTrigger(input.triggerRun || {})
  if (!trigger.ok) {
    return { action: 'fail', merge: false, reason: trigger.reason }
  }
  if (input.alreadyMerged) {
    return {
      action: 'skip',
      merge: false,
      reason: sanitizeLogReason('already merged (idempotent skip)'),
    }
  }
  if (!input.eligible) {
    const detail = sanitizeLogReason(input.eligibleReason || '')
    return {
      action: 'skip',
      merge: false,
      // Surface the gate reason so logs show why (not only "not eligible").
      reason: sanitizeLogReason(
        detail
          ? `not eligible: ${detail}`
          : 'not eligible (skip merge, no failure alert)',
      ),
    }
  }
  return {
    action: 'continue',
    merge: true,
    reason: sanitizeLogReason('eligible (continue fail-closed merge)'),
  }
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

  // N3 + M2: require publish-check.yml pull_request run + qa=success bound to
  // this PR number with base main on the base repo. Status alone is forgeable.
  // workflow_dispatch is QA-only and never satisfies this gate.
  const prNumber = env.PR_NUMBER || ''
  const baseRef = env.BASE_REF || 'main'
  if (baseRef !== 'main') {
    const payload = {
      eligible: false,
      already_merged: false,
      reason: `PR base ref is '${baseRef}' (want main)`,
      entries: [],
    }
    writeFileSync(`${outDir}/result.json`, JSON.stringify(payload, null, 2))
    writeFileSync(`${outDir}/entries.json`, '[]')
    appendOutput(env, {
      eligible: 'false',
      already_merged: 'false',
      entries_json: '[]',
      reason: payload.reason,
    })
    return payload
  }
  if (!prNumber) {
    const payload = {
      eligible: false,
      already_merged: false,
      reason: 'missing PR_NUMBER for publish-check QA binding',
      entries: [],
    }
    writeFileSync(`${outDir}/result.json`, JSON.stringify(payload, null, 2))
    writeFileSync(`${outDir}/entries.json`, '[]')
    appendOutput(env, {
      eligible: 'false',
      already_merged: 'false',
      entries_json: '[]',
      reason: payload.reason,
    })
    return payload
  }

  // M2 belt: exactly one open PR for this head, and it must be this PR → main.
  const commitPulls = fetchCommitPulls(repo, headSha, gh)
  const sole = requireSoleOpenPrForHead({
    pulls: commitPulls,
    prNumber,
    baseRepo: repo,
    headSha,
  })
  if (!sole.ok) {
    const payload = {
      eligible: false,
      already_merged: false,
      reason: sole.reason,
      entries: [],
    }
    writeFileSync(`${outDir}/result.json`, JSON.stringify(payload, null, 2))
    writeFileSync(`${outDir}/entries.json`, '[]')
    appendOutput(env, {
      eligible: 'false',
      already_merged: 'false',
      entries_json: '[]',
      reason: sole.reason,
    })
    return payload
  }

  const triggerRunId = env.TRIGGER_RUN_ID || env.RUN_ID || ''
  let run = null
  if (triggerRunId) {
    run = fetchWorkflowRun(repo, triggerRunId, gh)
  }
  else {
    run = findLatestPublishCheckRun(repo, headSha, gh, { prNumber, baseRef, baseRepo: repo })
  }
  // Stale trigger: prefer the latest matching pull_request run for head+PR.
  if (run && String(run.head_sha || '') !== headSha) {
    run = findLatestPublishCheckRun(repo, headSha, gh, { prNumber, baseRef, baseRepo: repo })
  }
  if (!run && !triggerRunId) {
    run = findLatestPublishCheckRun(repo, headSha, gh, { prNumber, baseRef, baseRepo: repo })
  }
  const jobs = run?.id != null ? fetchWorkflowRunJobs(repo, run.id, gh) : []
  // Trigger proof only: real QA proof is trusted publish-qa from main in gate.
  const qa = requirePublishCheckQaRun({
    run,
    jobs,
    headSha,
    prNumber,
    baseRef,
    baseRepo: repo,
  })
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

  // Main checkout only (publish-merge never checks out the PR merge ref).
  const existingVideoIds = loadExistingVideoIds(cwd)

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
 * Append key=value (or multiline) lines to GITHUB_OUTPUT.
 * Multiline values use a random per-call delimiter so a reason containing
 * a line `EOF` cannot close the block early.
 * Consumers of eligibility must read `/tmp/publish-gate/result.json`, not
 * these outputs, for the authoritative `eligible` flag.
 * @param {NodeJS.ProcessEnv} env
 * @param {Record<string, string>} values
 */
export function appendOutput(env, values) {
  const path = env.GITHUB_OUTPUT
  if (!path)
    return
  const delim = `ghadelim_${randomUUID().replace(/-/g, '')}`
  const lines = []
  for (const [k, v] of Object.entries(values)) {
    const str = v == null ? '' : String(v)
    if (k === 'entries_json' || k === 'reason' || str.includes('\n')) {
      lines.push(`${k}<<${delim}`, str, delim)
    }
    else {
      lines.push(`${k}=${str}`)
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
