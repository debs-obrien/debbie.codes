/**
 * Shared gh helpers for hunt filing (paginate via gh api, fail-closed).
 *
 * Note: `gh issue list` has no --paginate (gh 2.103+). Use
 * `gh api --paginate --slurp` (array of pages; no regex page join).
 */
import { execFileSync } from 'node:child_process'
import process from 'node:process'

/**
 * Build argv for listing open agent-hunt issues (no PRs).
 * Exported so tests can assert the real argv against a gh stub.
 * @param {string} repository owner/name (GITHUB_REPOSITORY)
 * @returns {string[]} argv after `gh`
 */
export function buildListOpenHuntIssuesArgv(repository) {
  const repo = String(repository || '').trim()
  if (!repo.includes('/'))
    throw new Error('buildListOpenHuntIssuesArgv: expected owner/repo')
  // Issues API also returns PRs (filter client-side). No --limit: paginate all pages.
  const path = `/repos/${repo}/issues?state=open&labels=agent-hunt&per_page=100`
  return ['api', '--paginate', '--slurp', path]
}

/**
 * Build argv for listing closed agent-hunt issues (filter not_planned client-side).
 * @param {string} repository owner/name
 * @returns {string[]} argv after `gh`
 */
export function buildListClosedHuntIssuesArgv(repository) {
  const repo = String(repository || '').trim()
  if (!repo.includes('/'))
    throw new Error('buildListClosedHuntIssuesArgv: expected owner/repo')
  const path = `/repos/${repo}/issues?state=closed&labels=agent-hunt&per_page=100`
  return ['api', '--paginate', '--slurp', path]
}

/**
 * Build argv for listing agent-hunt issues updated since ISO (then filter createdAt).
 * @param {string} repository owner/name
 * @param {string} iso ISO timestamp
 * @returns {string[]} argv after `gh`
 */
export function buildCountHuntIssuesSinceArgv(repository, iso) {
  const repo = String(repository || '').trim()
  if (!repo.includes('/'))
    throw new Error('buildCountHuntIssuesSinceArgv: expected owner/repo')
  if (!iso)
    throw new Error('buildCountHuntIssuesSinceArgv: missing ISO timestamp')
  const since = encodeURIComponent(iso)
  const path = `/repos/${repo}/issues?state=all&labels=agent-hunt&per_page=100&since=${since}`
  return ['api', '--paginate', '--slurp', path]
}

/**
 * Drop pull requests from Issues API payloads (PRs appear as issues with pull_request).
 * Exported so tests fail if this filter is removed.
 * @param {object[]} items Raw Issues API items.
 * @returns {object[]} Items that are not pull requests.
 */
export function filterOutPullRequests(items) {
  return (Array.isArray(items) ? items : []).filter(item => item && !item.pull_request)
}

/**
 * Parse `gh api --paginate --slurp` JSON (array of page payloads).
 * @param {string} raw Slurped JSON text from gh.
 * @returns {object[]} Flat issue objects with PRs removed.
 */
export function parseGhApiIssuePages(raw) {
  const text = String(raw || '').trim()
  if (!text)
    return []
  const parsed = JSON.parse(text)
  // --slurp: [ page0, page1, ... ] where each page is usually an array of issues.
  const pages = Array.isArray(parsed) ? parsed : [parsed]
  const items = pages.flatMap((page) => {
    if (Array.isArray(page))
      return page
    if (page && typeof page === 'object')
      return [page]
    return []
  })
  return filterOutPullRequests(items)
}

function mapIssue(item) {
  return {
    number: item.number,
    title: item.title || '',
    body: item.body || '',
    state: item.state || '',
    stateReason: item.state_reason || item.stateReason || '',
    state_reason: item.state_reason || item.stateReason || '',
    labels: Array.isArray(item.labels)
      ? item.labels.map(l => (typeof l === 'string' ? { name: l } : { name: l.name }))
      : [],
    createdAt: item.created_at || item.createdAt || '',
  }
}

/**
 * List all open agent-hunt issues (paginated). Throws on gh/parse failure.
 * @param {{ repository?: string, execGh?: Function }} [opts]
 * @returns {object[]} Issues with number, title, body, labels.
 */
export function listOpenHuntIssues(opts = {}) {
  const repository = opts.repository || process.env.GITHUB_REPOSITORY
  const execGh = opts.execGh || ((argv) => {
    return execFileSync('gh', argv, { encoding: 'utf8' })
  })
  const argv = buildListOpenHuntIssuesArgv(repository)
  const raw = execGh(argv)
  return parseGhApiIssuePages(raw).map(mapIssue)
}

/**
 * List closed agent-hunt issues with state_reason not_planned (paginated).
 * Used so the hunt does not re-file findings already closed as not reproduced.
 * @param {{ repository?: string, execGh?: Function }} [opts]
 * @returns {object[]} Closed not-planned issues.
 */
export function listClosedNotPlannedHuntIssues(opts = {}) {
  const repository = opts.repository || process.env.GITHUB_REPOSITORY
  const execGh = opts.execGh || ((argv) => {
    return execFileSync('gh', argv, { encoding: 'utf8' })
  })
  const argv = buildListClosedHuntIssuesArgv(repository)
  const raw = execGh(argv)
  return parseGhApiIssuePages(raw)
    .map(mapIssue)
    .filter((issue) => {
      const reason = String(issue.state_reason || issue.stateReason || '').toLowerCase()
      return reason === 'not_planned' || reason === 'notplanned'
    })
}

/**
 * Count agent-hunt issues created at or after iso. Throws on failure.
 * @param {string} iso ISO timestamp
 * @param {{ repository?: string, execGh?: Function }} [opts]
 * @returns {number} Count of matching issues.
 */
export function countHuntIssuesSince(iso, opts = {}) {
  if (!iso)
    throw new Error('countHuntIssuesSince: missing SITE_BUG_HUNT_RUN_STARTED_AT')
  const start = Date.parse(iso)
  if (!Number.isFinite(start))
    throw new Error(`countHuntIssuesSince: invalid timestamp ${iso}`)

  const repository = opts.repository || process.env.GITHUB_REPOSITORY
  const execGh = opts.execGh || ((argv) => {
    return execFileSync('gh', argv, { encoding: 'utf8' })
  })
  const argv = buildCountHuntIssuesSinceArgv(repository, iso)
  const raw = execGh(argv)
  const issues = parseGhApiIssuePages(raw).map(mapIssue)
  return issues.filter(i => Date.parse(i.createdAt) >= start).length
}
