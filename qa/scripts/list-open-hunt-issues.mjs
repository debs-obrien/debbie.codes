/**
 * Shared gh helpers for hunt filing (paginate via gh api, fail-closed).
 *
 * Note: `gh issue list` has no --paginate (gh 2.103+). Use `gh api --paginate`.
 */
import { execFileSync } from 'node:child_process'
import process from 'node:process'

/**
 * Build argv for listing open agent-hunt+bug issues (no PRs).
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
  return ['api', '--paginate', path]
}

/**
 * Build argv for listing agent-hunt+bug issues updated since ISO (then filter createdAt).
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
  return ['api', '--paginate', path]
}

function parseGhApiIssuePages(raw) {
  const text = String(raw || '').trim()
  if (!text)
    return []
  // gh api --paginate concatenates JSON arrays as `][`.
  const normalized = text.replace(/\]\s*\[/g, ',')
  const parsed = JSON.parse(normalized.startsWith('[') ? normalized : `[${normalized}]`)
  if (!Array.isArray(parsed))
    throw new Error('parseGhApiIssuePages: expected JSON array')
  return parsed.filter(item => item && !item.pull_request)
}

function mapIssue(item) {
  return {
    number: item.number,
    title: item.title || '',
    body: item.body || '',
    labels: Array.isArray(item.labels)
      ? item.labels.map(l => (typeof l === 'string' ? { name: l } : { name: l.name }))
      : [],
    createdAt: item.created_at || item.createdAt || '',
  }
}

/**
 * List all open agent-hunt+bug issues (paginated). Throws on gh/parse failure.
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
 * Count agent-hunt+bug issues created at or after iso. Throws on failure.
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
