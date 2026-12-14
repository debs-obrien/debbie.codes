/**
 * Missed-run heartbeat for scheduled GitHub Actions workflows.
 *
 * Discovers workflows under .github/workflows that declare a schedule cron,
 * checks the latest event=schedule run via `gh api`, and opens or updates a
 * single ci-alert issue when any watched workflow is overdue or disabled by
 * inactivity. Manually paused workflows are reported but do not fail the job.
 *
 * CLI:
 *   REPO=owner/name node scripts/heartbeat.mjs
 *   REPO=owner/name node scripts/heartbeat.mjs --dry-run
 *
 * Env: GH_TOKEN (or GITHUB_TOKEN), REPO, optional HEARTBEAT_NOW (ISO timestamp)
 */
import { spawnSync } from 'node:child_process'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import process from 'node:process'
import { fileURLToPath } from 'node:url'

export const HEARTBEAT_ISSUE_TITLE = 'Heartbeat: scheduled run missing'
export const HEARTBEAT_MARKER = '<!-- heartbeat-alert -->'
export const HEARTBEAT_STATE_PREFIX = '<!-- heartbeat-state:'
export const CI_ALERT_LABEL = 'ci-alert'
export const GRACE_MS = 12 * 60 * 60 * 1000
export const DAY_MS = 24 * 60 * 60 * 1000
export const WEEK_MS = 7 * DAY_MS
export const HOUR_MS = 60 * 60 * 1000

/** Explicit cron -> expected interval. Keep in sync with scheduled workflows. */
export const INTERVAL_BY_CRON = Object.freeze({
  '0 6 * * 0': WEEK_MS, // Agent bug hunt (Sundays)
  '0 6 * * 1': WEEK_MS, // Endform weekly (Mondays)
  '0 7 * * *': DAY_MS, // Agent bug fix (daily)
})

const SELF_WORKFLOW_PATH = '.github/workflows/heartbeat.yml'
const WORKFLOWS_DIR = '.github/workflows'

/**
 * Resolve a cron to an interval, or mark it unwatched.
 * @param {string} cron
 * @returns {{ ok: true, intervalMs: number } | { ok: false, reason: string }}
 */
export function intervalMsForCron(cron) {
  const key = String(cron || '').trim()
  if (INTERVAL_BY_CRON[key] != null)
    return { ok: true, intervalMs: INTERVAL_BY_CRON[key] }

  const parts = key.split(/\s+/).filter(Boolean)
  if (parts.length < 5) {
    return { ok: false, reason: `unparseable cron (need 5 fields): ${cron}` }
  }
  const [, , dom, month, dow] = parts
  // Monthly/annual need calendar-aware next-fire; leave them unwatched.
  if (dom !== '*' && dom !== '?') {
    return { ok: false, reason: `unwatched cron cadence (day-of-month pinned): ${cron}` }
  }
  if (month !== '*') {
    return { ok: false, reason: `unwatched cron cadence (month pinned): ${cron}` }
  }
  if (dow !== '*' && dow !== '?')
    return { ok: true, intervalMs: WEEK_MS }
  return { ok: true, intervalMs: DAY_MS }
}

/**
 * @param {string} source workflow YAML text
 * @returns {string[]} cron expressions under on.schedule
 */
export function extractScheduleCrons(source) {
  const text = String(source || '')
  if (!/\bon\s*:/.test(text) || !/\bschedule\s*:/.test(text))
    return []

  const crons = []
  // Allow trailing YAML comments after the quoted cron value.
  const re = /^\s*-\s*cron\s*:\s*['"]([^'"]+)['"](?:\s+#.*)?$/gm
  let match = re.exec(text)
  while (match) {
    crons.push(match[1].trim())
    match = re.exec(text)
  }
  return crons
}

/**
 * @param {string} workflowsDir
 * @param {{ readFile?: (path: string) => string, readdir?: (path: string) => string[] }} [io]
 * @returns {{
 *   path: string,
 *   nameHint: string,
 *   crons: string[],
 *   intervalMs: number | null,
 *   unwatchedCrons: { cron: string, reason: string }[],
 * }[]}
 */
export function discoverScheduledWorkflows(workflowsDir, io = {}) {
  const readdir = io.readdir || (dir => readdirSync(dir))
  const readFile = io.readFile || (path => readFileSync(path, 'utf8'))
  const files = readdir(workflowsDir).filter(f => /\.ya?ml$/i.test(f))
  const found = []

  for (const file of files) {
    const path = `${WORKFLOWS_DIR}/${file}`.replace(/\\/g, '/')
    if (path === SELF_WORKFLOW_PATH)
      continue
    const source = readFile(join(workflowsDir, file))
    const crons = extractScheduleCrons(source)
    if (crons.length === 0)
      continue

    /** @type {number[]} */
    const intervals = []
    /** @type {{ cron: string, reason: string }[]} */
    const unwatchedCrons = []
    for (const cron of crons) {
      const resolved = intervalMsForCron(cron)
      if (resolved.ok)
        intervals.push(resolved.intervalMs)
      else
        unwatchedCrons.push({ cron, reason: resolved.reason })
    }

    // Shortest watched interval so a daily+weekly workflow cannot hide a
    // missed daily run behind the weekly gap.
    const intervalMs = intervals.length > 0 ? Math.min(...intervals) : null

    let nameHint = file
    for (const line of source.split('\n')) {
      if (!line.startsWith('name:'))
        continue
      nameHint = line.slice('name:'.length).trim().replace(/^['"]|['"]$/g, '')
      break
    }
    found.push({
      path,
      nameHint,
      crons,
      intervalMs,
      unwatchedCrons,
    })
  }

  return found.sort((a, b) => a.path.localeCompare(b.path))
}

/**
 * Stable fingerprint of flagged workflows for state-change detection.
 * Uses path + reason kind only so overdue age text does not re-comment twice a day.
 * @param {{ path: string, code?: string, reason?: string }[]} flags
 */
export function flagsFingerprint(flags) {
  return (flags || [])
    .map(f => `${f.path}\t${f.code || 'flag'}`)
    .sort()
    .join('\n')
}

/**
 * @param {string} fingerprint
 */
export function stateMarker(fingerprint) {
  return `${HEARTBEAT_STATE_PREFIX}${fingerprint.replace(/\n/g, '|')} -->`
}

/**
 * @param {string | null | undefined} body
 */
export function extractStateMarker(body) {
  const text = String(body || '')
  const start = text.indexOf(HEARTBEAT_STATE_PREFIX)
  if (start < 0)
    return null
  const end = text.indexOf(' -->', start)
  if (end < 0)
    return null
  return text.slice(start, end + 4)
}

/**
 * @param {{
 *   workflow: { id?: number, name?: string, path?: string, state?: string, created_at?: string },
 *   latestScheduleRun: { id?: number, created_at?: string, run_started_at?: string, html_url?: string } | null,
 *   now: Date,
 *   intervalMs: number,
 *   graceMs?: number,
 * }} args
 * @returns {{
 *   ok: boolean,
 *   kind: 'healthy' | 'paused' | 'flag' | 'not_due',
 *   code: string,
 *   reason: string,
 *   ageMs: number | null,
 * }}
 */
export function evaluateWorkflow(args) {
  const graceMs = args.graceMs ?? GRACE_MS
  const { workflow, latestScheduleRun, now, intervalMs } = args
  const state = String(workflow.state || '')
  const maxAge = intervalMs + graceMs

  // Manually paused: report as paused, do not fail the heartbeat.
  if (state === 'disabled_manually') {
    return {
      ok: true,
      kind: 'paused',
      code: 'paused',
      reason: 'paused (disabled_manually)',
      ageMs: null,
    }
  }

  // Inactivity auto-disable is exactly the silent failure mode we alarm on.
  if (state === 'disabled_inactivity') {
    return {
      ok: false,
      kind: 'flag',
      code: 'disabled_inactivity',
      reason: 'disabled_inactivity (GitHub disabled the schedule after inactivity)',
      ageMs: null,
    }
  }

  if (state && state !== 'active') {
    return {
      ok: false,
      kind: 'flag',
      code: 'state',
      reason: `workflow state is ${state}`,
      ageMs: null,
    }
  }

  if (!latestScheduleRun) {
    const createdAt = workflow.created_at
    if (createdAt) {
      const ageMs = now.getTime() - Date.parse(createdAt)
      if (Number.isFinite(ageMs) && ageMs >= 0 && ageMs <= maxAge) {
        return {
          ok: true,
          kind: 'not_due',
          code: 'not_due',
          reason: `no schedule run yet; workflow created ${formatDuration(ageMs)} ago (limit ${formatDuration(maxAge)})`,
          ageMs,
        }
      }
    }
    return {
      ok: false,
      kind: 'flag',
      code: 'missing',
      reason: 'no schedule run found',
      ageMs: null,
    }
  }

  const started = latestScheduleRun.run_started_at || latestScheduleRun.created_at
  if (!started) {
    return {
      ok: false,
      kind: 'flag',
      code: 'missing_timestamps',
      reason: 'schedule run missing timestamps',
      ageMs: null,
    }
  }

  const ageMs = now.getTime() - Date.parse(started)
  if (!Number.isFinite(ageMs) || ageMs < 0) {
    return {
      ok: false,
      kind: 'flag',
      code: 'unreadable_timestamp',
      reason: `unreadable schedule run timestamp ${started}`,
      ageMs: null,
    }
  }
  // Exactly at the limit is still ok; only past the limit alarms.
  if (ageMs > maxAge) {
    return {
      ok: false,
      kind: 'flag',
      code: 'overdue',
      reason: `last schedule run is ${formatDuration(ageMs)} old (limit ${formatDuration(maxAge)})`,
      ageMs,
    }
  }
  return {
    ok: true,
    kind: 'healthy',
    code: 'healthy',
    reason: `last schedule run ${formatDuration(ageMs)} ago (limit ${formatDuration(maxAge)})`,
    ageMs,
  }
}

/**
 * @param {number} ms
 */
export function formatDuration(ms) {
  const hoursExact = ms / HOUR_MS
  if (hoursExact < 48) {
    const hours = Math.round(hoursExact)
    return `${hours}h`
  }
  const daysExact = ms / DAY_MS
  const roundedTenth = Math.round(daysExact * 10) / 10
  if (Number.isInteger(roundedTenth))
    return `${roundedTenth}d`
  return `${roundedTenth}d`
}

/**
 * @param {(args: string[], opts?: { input?: string }) => { status: number, stdout: string, stderr: string }} gh
 * @param {string[]} args
 * @param {{ input?: string }} [opts]
 */
export function ghJson(gh, args, opts = {}) {
  const res = gh(args, opts)
  if (res.status !== 0) {
    const err = new Error(res.stderr || res.stdout || `gh exited ${res.status}`)
    // @ts-expect-error status for callers
    err.status = res.status
    throw err
  }
  const text = (res.stdout || '').trim()
  if (!text)
    return null
  return JSON.parse(text)
}

/**
 * POST/PATCH JSON body via `gh api --input -` (safe for multiline issue bodies).
 * @param {(args: string[], opts?: { input?: string }) => { status: number, stdout: string, stderr: string }} gh
 * @param {string} method
 * @param {string} path
 * @param {Record<string, unknown>} body
 */
export function ghApiJson(gh, method, path, body) {
  return ghJson(
    gh,
    ['api', '--method', method, path, '--input', '-'],
    { input: JSON.stringify(body) },
  )
}

/**
 * Default gh runner using the gh CLI.
 * @param {string[]} args
 * @param {{ input?: string }} [opts]
 */
export function defaultGh(args, opts = {}) {
  const res = spawnSync('gh', args, {
    encoding: 'utf8',
    maxBuffer: 10 * 1024 * 1024,
    env: process.env,
    input: opts.input,
  })
  return {
    status: res.status ?? 1,
    stdout: res.stdout || '',
    stderr: res.stderr || '',
  }
}

/**
 * @param {unknown} issue
 * @returns {boolean}
 */
export function isHeartbeatIssue(issue) {
  if (!issue || typeof issue !== 'object')
    return false
  // GitHub's issues list includes pull requests; skip them.
  if ('pull_request' in issue && issue.pull_request)
    return false
  const body = /** @type {{ body?: string, title?: string }} */ (issue).body || ''
  const title = /** @type {{ title?: string }} */ (issue).title || ''
  return body.includes(HEARTBEAT_MARKER) || title === HEARTBEAT_ISSUE_TITLE
}

/**
 * @param {{
 *   flags: { path: string, name: string, reason: string, runUrl?: string | null }[],
 *   healthy: { path: string, name: string, reason: string }[],
 *   paused?: { path: string, name: string, reason: string }[],
 *   checkedAt: string,
 * }} report
 */
export function buildIssueBody(report) {
  const fingerprint = flagsFingerprint(report.flags)
  const lines = [
    HEARTBEAT_MARKER,
    stateMarker(fingerprint),
    '',
    `**Checked at:** ${report.checkedAt}`,
    '',
    '**Flagged:**',
  ]
  if (report.flags.length === 0) {
    lines.push('- (none)')
  }
  else {
    for (const flag of report.flags) {
      const run = flag.runUrl ? ` ([run](${flag.runUrl}))` : ''
      lines.push(`- ${flag.name} (\`${flag.path}\`): ${flag.reason}${run}`)
    }
  }
  lines.push('', '**Healthy:**')
  if (report.healthy.length === 0) {
    lines.push('- (none)')
  }
  else {
    for (const ok of report.healthy) {
      lines.push(`- ${ok.name} (\`${ok.path}\`): ${ok.reason}`)
    }
  }
  if (report.paused && report.paused.length > 0) {
    lines.push('', '**Paused:**')
    for (const p of report.paused) {
      lines.push(`- ${p.name} (\`${p.path}\`): ${p.reason}`)
    }
  }
  lines.push(
    '',
    '_Opened by `heartbeat` so silent schedule gaps are not silent._',
  )
  return lines.join('\n')
}

/**
 * Ensure the ci-alert label exists (same label as scheduled-failure-alert).
 * @param {{ gh: Function, repo: string }} ctx
 */
export function ensureCiAlertLabel(ctx) {
  const { gh, repo } = ctx
  const get = gh([
    'api',
    `repos/${repo}/labels/${encodeURIComponent(CI_ALERT_LABEL)}`,
  ])
  if (get.status === 0)
    return { created: false }
  ghApiJson(gh, 'POST', `repos/${repo}/labels`, {
    name: CI_ALERT_LABEL,
    color: 'd73a4a',
    description: 'Scheduled or manually dispatched workflow failure',
  })
  return { created: true }
}

/**
 * @param {{
 *   gh: (args: string[], opts?: { input?: string }) => { status: number, stdout: string, stderr: string },
 *   repo: string,
 *   now?: Date,
 *   dryRun?: boolean,
 *   workflowsDir?: string,
 *   io?: { readFile?: Function, readdir?: Function },
 *   log?: (...args: unknown[]) => void,
 * }} opts
 */
export function runHeartbeat(opts) {
  const gh = opts.gh
  const repo = opts.repo
  const now = opts.now || new Date()
  const dryRun = Boolean(opts.dryRun)
  const log = opts.log || ((...args) => console.log(...args))
  const workflowsDir = opts.workflowsDir || join(process.cwd(), WORKFLOWS_DIR)

  const discovered = discoverScheduledWorkflows(workflowsDir, opts.io)
  if (discovered.length === 0) {
    throw new Error(`no scheduled workflows found under ${workflowsDir}`)
  }

  const listed = ghJson(gh, [
    'api',
    `repos/${repo}/actions/workflows?per_page=100`,
  ])
  const byPath = new Map(
    (listed?.workflows || []).map(w => [w.path, w]),
  )

  /** @type {{ path: string, name: string, reason: string, runUrl?: string | null }[]} */
  const flags = []
  /** @type {{ path: string, name: string, reason: string }[]} */
  const healthy = []
  /** @type {{ path: string, name: string, reason: string }[]} */
  const paused = []
  /** @type {string[]} */
  const warnings = []

  for (const item of discovered) {
    for (const u of item.unwatchedCrons) {
      warnings.push(`${item.path}: ${u.reason}`)
      log(`  warn ${item.path}: ${u.reason}`)
    }

    if (item.intervalMs == null) {
      warnings.push(`${item.path}: no watched crons`)
      log(`  warn ${item.path}: no watched crons (unwatched)`)
      continue
    }

    const workflow = byPath.get(item.path)
    if (!workflow) {
      flags.push({
        path: item.path,
        name: item.nameHint,
        code: 'api_missing',
        reason: 'workflow not returned by GitHub API',
        runUrl: null,
      })
      continue
    }

    const runs = ghJson(gh, [
      'api',
      `repos/${repo}/actions/workflows/${workflow.id}/runs?event=schedule&per_page=1`,
    ])
    const latest = (runs?.workflow_runs && runs.workflow_runs[0]) || null
    const result = evaluateWorkflow({
      workflow,
      latestScheduleRun: latest,
      now,
      intervalMs: item.intervalMs,
    })
    const entry = {
      path: item.path,
      name: workflow.name || item.nameHint,
      code: result.code,
      reason: result.reason,
      runUrl: latest?.html_url || null,
    }
    if (result.kind === 'paused')
      paused.push(entry)
    else if (result.ok)
      healthy.push(entry)
    else
      flags.push(entry)
  }

  const checkedAt = now.toISOString()
  const report = { flags, healthy, paused, warnings, checkedAt, dryRun }

  log(`Heartbeat checked ${discovered.length} scheduled workflow(s) at ${checkedAt}`)
  for (const p of paused)
    log(`  pause ${p.name}: ${p.reason}`)
  for (const h of healthy)
    log(`  ok  ${h.name}: ${h.reason}`)
  for (const f of flags)
    log(`  BAD ${f.name}: ${f.reason}`)

  if (flags.length === 0) {
    const closed = resolveOpenHeartbeatIssue({
      gh,
      repo,
      dryRun,
      log,
      checkedAt,
      paused,
    })
    report.issueAction = closed
    report.ok = true
    return report
  }

  const opened = openOrUpdateHeartbeatIssue({
    gh,
    repo,
    dryRun,
    log,
    report: { flags, healthy, paused, checkedAt },
  })
  report.issueAction = opened
  report.ok = false
  return report
}

/**
 * @param {{ gh: Function, repo: string, dryRun: boolean, log: Function, report: object }} ctx
 */
export function openOrUpdateHeartbeatIssue(ctx) {
  const { gh, repo, dryRun, log, report } = ctx
  const body = buildIssueBody(report)
  const fingerprint = flagsFingerprint(report.flags)
  const marker = stateMarker(fingerprint)

  if (!dryRun)
    ensureCiAlertLabel({ gh, repo })

  const openIssues = listOpenHeartbeatIssues({ gh, repo })
  if (openIssues.length > 0) {
    const [canonical, ...dupes] = openIssues.sort((a, b) => a.number - b.number)
    const previous = extractStateMarker(canonical.body)
    const stateChanged = previous !== marker

    if (dryRun) {
      log(`[dry-run] would update issue #${canonical.number}${stateChanged ? ' (state changed)' : ' (no comment)'}`)
      for (const dupe of dupes)
        log(`[dry-run] would close duplicate #${dupe.number}`)
      return {
        action: stateChanged ? 'update' : 'noop',
        number: canonical.number,
        dryRun: true,
        commented: stateChanged,
      }
    }

    ghApiJson(gh, 'PATCH', `repos/${repo}/issues/${canonical.number}`, {
      title: HEARTBEAT_ISSUE_TITLE,
      body,
    })
    // Comment only when the flagged set changes (not on every twice-daily check).
    if (stateChanged) {
      ghApiJson(gh, 'POST', `repos/${repo}/issues/${canonical.number}/comments`, {
        body,
      })
      log(`Updated heartbeat issue #${canonical.number} (state changed)`)
    }
    else {
      log(`Refreshed heartbeat issue #${canonical.number} body (no state change; skipped comment)`)
    }

    for (const dupe of dupes) {
      ghApiJson(gh, 'POST', `repos/${repo}/issues/${dupe.number}/comments`, {
        body: `${HEARTBEAT_MARKER}\n\nDuplicate of #${canonical.number}; closing.`,
      })
      ghApiJson(gh, 'PATCH', `repos/${repo}/issues/${dupe.number}`, {
        state: 'closed',
      })
      log(`Closed duplicate heartbeat issue #${dupe.number}`)
    }
    return {
      action: stateChanged ? 'update' : 'noop',
      number: canonical.number,
      commented: stateChanged,
    }
  }

  if (dryRun) {
    log('[dry-run] would open heartbeat issue')
    return { action: 'create', number: null, dryRun: true, commented: true }
  }

  const created = ghApiJson(gh, 'POST', `repos/${repo}/issues`, {
    title: HEARTBEAT_ISSUE_TITLE,
    body,
    labels: [CI_ALERT_LABEL],
  })
  log(`Opened heartbeat issue #${created.number}`)
  return { action: 'create', number: created.number, commented: true }
}

/**
 * @param {{
 *   gh: Function,
 *   repo: string,
 *   dryRun: boolean,
 *   log: Function,
 *   checkedAt: string,
 *   paused?: { path: string, name: string, reason: string }[],
 * }} ctx
 */
export function resolveOpenHeartbeatIssue(ctx) {
  const { gh, repo, dryRun, log, checkedAt } = ctx
  const paused = ctx.paused || []
  const openIssues = listOpenHeartbeatIssues({ gh, repo })
  if (openIssues.length === 0) {
    log('No open heartbeat issue to close')
    return { action: 'none' }
  }

  const statusLine = paused.length > 0
    ? `Watched schedules look clear again as of ${checkedAt} (${paused.map(p => p.name).join(', ')} paused).`
    : `All watched scheduled workflows look healthy again as of ${checkedAt}.`

  const comment = [
    HEARTBEAT_MARKER,
    '',
    statusLine,
    '',
    '_Closing this alert automatically._',
  ].join('\n')

  for (const issue of openIssues) {
    if (dryRun) {
      log(`[dry-run] would close heartbeat issue #${issue.number}`)
      continue
    }
    ghApiJson(gh, 'POST', `repos/${repo}/issues/${issue.number}/comments`, {
      body: comment,
    })
    ghApiJson(gh, 'PATCH', `repos/${repo}/issues/${issue.number}`, {
      state: 'closed',
    })
    log(`Closed heartbeat issue #${issue.number}`)
  }
  return {
    action: dryRun ? 'close-dry-run' : 'close',
    numbers: openIssues.map(i => i.number),
  }
}

/**
 * List open ci-alert issues that belong to heartbeat, paginating and skipping PRs.
 * @param {{ gh: Function, repo: string }} ctx
 */
export function listOpenHeartbeatIssues(ctx) {
  const { gh, repo } = ctx
  /** @type {object[]} */
  const collected = []
  let page = 1
  while (true) {
    const path = `repos/${repo}/issues?state=open&labels=${encodeURIComponent(CI_ALERT_LABEL)}&per_page=100&page=${page}`
    const issues = ghJson(gh, ['api', path])
    const batch = Array.isArray(issues) ? issues : []
    if (batch.length === 0)
      break
    collected.push(...batch)
    if (batch.length < 100)
      break
    page += 1
  }
  return collected.filter(isHeartbeatIssue)
}

function parseArgs(argv) {
  return {
    dryRun: argv.includes('--dry-run'),
  }
}

function main() {
  const repo = process.env.REPO || process.env.GITHUB_REPOSITORY
  if (!repo) {
    console.error('REPO or GITHUB_REPOSITORY is required')
    process.exit(2)
  }
  if (!process.env.GH_TOKEN && process.env.GITHUB_TOKEN)
    process.env.GH_TOKEN = process.env.GITHUB_TOKEN

  const { dryRun } = parseArgs(process.argv.slice(2))
  const now = process.env.HEARTBEAT_NOW
    ? new Date(process.env.HEARTBEAT_NOW)
    : new Date()

  const report = runHeartbeat({
    gh: defaultGh,
    repo,
    now,
    dryRun,
  })

  if (!report.ok)
    process.exit(1)
}

const isMain = process.argv[1]
  && fileURLToPath(import.meta.url) === process.argv[1]

if (isMain) {
  try {
    main()
  }
  catch (err) {
    console.error(err instanceof Error ? err.message : err)
    process.exit(1)
  }
}
