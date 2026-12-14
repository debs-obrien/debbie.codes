/**
 * Shared gh helpers for hunt filing (paginate, fail-closed).
 */
import { execFileSync } from 'node:child_process'

/**
 * List all open agent-hunt+bug issues (paginated). Throws on gh/parse failure.
 * @returns {object[]} Issues with number, title, body, labels.
 */
export function listOpenHuntIssues() {
  const raw = execFileSync(
    'gh',
    [
      'issue',
      'list',
      '--state',
      'open',
      '--label',
      'agent-hunt',
      '--label',
      'bug',
      '--limit',
      '100',
      '--json',
      'number,title,body,labels',
      '--paginate',
    ],
    { encoding: 'utf8' },
  )
  // --paginate may concatenate JSON arrays; normalize.
  const text = String(raw || '').trim()
  if (!text)
    return []
  if (text.startsWith('[')) {
    // Single array or concatenated arrays "]["
    const chunks = text
      .replace(/\]\s*\[/g, ',')
      .replace(/^\[/, '[')
    const parsed = JSON.parse(chunks.startsWith('[') ? chunks : `[${chunks}]`)
    if (!Array.isArray(parsed))
      throw new Error('listOpenHuntIssues: expected JSON array')
    return parsed
  }
  throw new Error('listOpenHuntIssues: unexpected gh output')
}

/**
 * Count agent-hunt+bug issues created at or after iso. Throws on failure.
 * @param {string} iso ISO timestamp
 * @returns {number} Count of matching issues.
 */
export function countHuntIssuesSince(iso) {
  if (!iso)
    throw new Error('countHuntIssuesSince: missing SITE_BUG_HUNT_RUN_STARTED_AT')
  const start = Date.parse(iso)
  if (!Number.isFinite(start))
    throw new Error(`countHuntIssuesSince: invalid timestamp ${iso}`)

  const raw = execFileSync(
    'gh',
    [
      'issue',
      'list',
      '--state',
      'all',
      '--label',
      'agent-hunt',
      '--label',
      'bug',
      '--limit',
      '100',
      '--json',
      'number,createdAt',
      '--paginate',
    ],
    { encoding: 'utf8' },
  )
  const text = String(raw || '').trim()
  let issues = []
  if (text) {
    const chunks = text.replace(/\]\s*\[/g, ',')
    issues = JSON.parse(chunks.startsWith('[') ? chunks : `[${chunks}]`)
  }
  if (!Array.isArray(issues))
    throw new Error('countHuntIssuesSince: expected JSON array')
  return issues.filter(i => Date.parse(i.createdAt) >= start).length
}
