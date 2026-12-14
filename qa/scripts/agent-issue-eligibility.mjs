/**
 * Shared eligibility contract for agent-bug-hunt → agent-bug-fix.
 *
 * Hunt files high-confidence reproducible bugs (including minor user-visible
 * ones). Fix picks open issues labelled bug + agent-hunt that match that format.
 * Style opinions and copy preferences are never eligible.
 *
 * Run tests: node --test qa/scripts/agent-issue-eligibility.test.mjs
 */

/** CI hunt defaults: file minor user-visible bugs too (cap 5 per run). */
export const HUNT_DEFAULTS = {
  allowMinor: true,
  maxIssues: 5,
}

const FILEABLE_SEVERITIES = new Set(['blocker', 'major', 'minor'])
const FIX_RANK = {
  'severity:blocker': 0,
  'severity:major': 1,
  'severity:minor': 2,
}

/**
 * Parse YAML-ish frontmatter from an issue/candidate markdown body.
 * Only handles flat `key: value` lines (enough for hunt template).
 */
export function parseFrontmatter(body = '') {
  const text = String(body)
  if (!text.startsWith('---')) {
    return { meta: {}, rest: text }
  }
  const end = text.indexOf('\n---', 3)
  if (end === -1) {
    return { meta: {}, rest: text }
  }
  const raw = text.slice(4, end).trim()
  const rest = text.slice(end + 4).replace(/^\n/, '')
  const meta = {}
  for (const line of raw.split('\n')) {
    const colon = line.indexOf(':')
    if (colon <= 0)
      continue
    const key = line.slice(0, colon)
    if (!/^\w+$/.test(key))
      continue
    meta[key] = unquoteYamlScalar(line.slice(colon + 1).trim())
  }
  return { meta, rest }
}

/** Strip matching single/double quotes from a YAML scalar value. */
export function unquoteYamlScalar(value = '') {
  const text = String(value)
  if (
    (text.startsWith('"') && text.endsWith('"') && text.length >= 2)
    || (text.startsWith('\'') && text.endsWith('\'') && text.length >= 2)
  ) {
    return text.slice(1, -1)
  }
  return text
}

function hasRequiredSections(rest = '') {
  const lower = rest.toLowerCase()
  return (
    lower.includes('## repro')
    && lower.includes('## expected')
    && lower.includes('## actual')
  )
}

/**
 * Non-bug classifications (style / UX taste / inconclusive) are never eligible.
 * Body text is ignored: a bug that says "not a style opinion" stays eligible.
 */
function isNonBugClassification(meta = {}) {
  const classification = String(meta.classification || '').toLowerCase()
  return Boolean(classification) && classification !== 'bug'
}

/**
 * Should the hunt file this finding as a GitHub issue?
 */
export function evaluateHuntCandidate(input = {}, opts = {}) {
  const allowMinor = opts.allowMinor ?? HUNT_DEFAULTS.allowMinor
  const body = input.body || ''
  const { meta, rest } = Object.keys(input.meta || {}).length
    ? { meta: input.meta, rest: body }
    : parseFrontmatter(body)

  const classification = String(meta.classification || '').toLowerCase()
  const confidence = String(meta.confidence || '').toLowerCase()
  const severity = String(meta.severity || '').toLowerCase()

  if (isNonBugClassification(meta) || classification !== 'bug') {
    return { eligible: false, reason: 'classification-not-bug' }
  }
  if (confidence !== 'high') {
    return { eligible: false, reason: 'confidence-not-high' }
  }
  if (severity === 'nit') {
    return { eligible: false, reason: 'severity-nit' }
  }
  if (!FILEABLE_SEVERITIES.has(severity)) {
    return { eligible: false, reason: 'severity-unknown' }
  }
  if (severity === 'minor' && !allowMinor) {
    return { eligible: false, reason: 'minor-not-allowed' }
  }
  if (!meta.url) {
    return { eligible: false, reason: 'missing-url' }
  }
  if (!meta.fingerprint) {
    return { eligible: false, reason: 'missing-fingerprint' }
  }
  if (!hasRequiredSections(rest || body)) {
    return { eligible: false, reason: 'missing-repro-expected-actual' }
  }

  return {
    eligible: true,
    reason: 'ok',
    severity,
    labels: ['bug', 'agent-hunt', `severity:${severity}`],
  }
}

function labelNames(issue) {
  const labels = issue.labels || []
  return labels.map(l => (typeof l === 'string' ? l : l.name)).filter(Boolean)
}

/**
 * Is an open GitHub issue eligible for the fix workflow?
 */
export function evaluateFixIssue(issue = {}) {
  const names = labelNames(issue)
  if (!names.includes('bug') || !names.includes('agent-hunt')) {
    return { eligible: false, reason: 'missing-bug-or-agent-hunt-label' }
  }
  if (names.includes('needs-human')) {
    return { eligible: false, reason: 'needs-human' }
  }

  const assignees = issue.assignees || []
  const humanAssigned = assignees.some((a) => {
    const login = String(a.login || a || '')
    return login && !/copilot/i.test(login)
  })
  if (humanAssigned) {
    return { eligible: false, reason: 'human-assigned' }
  }

  const { meta } = parseFrontmatter(issue.body || '')
  if (isNonBugClassification(meta)) {
    return { eligible: false, reason: 'classification-not-bug' }
  }

  const hunt = evaluateHuntCandidate(
    { meta, body: issue.body || '' },
    { allowMinor: true },
  )
  if (!hunt.eligible) {
    return { eligible: false, reason: `body-not-hunt-format:${hunt.reason}` }
  }

  let rank = 3
  for (const [label, value] of Object.entries(FIX_RANK)) {
    if (names.includes(label)) {
      rank = Math.min(rank, value)
    }
  }

  return { eligible: true, reason: 'ok', rank, severity: hunt.severity }
}

/**
 * Pick one eligible issue: blocker > major > minor > other, oldest number.
 * @param {object[]} issues Open GitHub issues (gh --json shape).
 * @returns {object|null} The chosen issue, or null when none are eligible.
 */
export function pickFixIssue(issues = []) {
  const eligible = []
  for (const issue of issues) {
    const result = evaluateFixIssue(issue)
    if (result.eligible) {
      eligible.push({ issue, rank: result.rank })
    }
  }
  if (eligible.length === 0)
    return null
  eligible.sort((a, b) => {
    if (a.rank !== b.rank)
      return a.rank - b.rank
    return Number(a.issue.number) - Number(b.issue.number)
  })
  return eligible[0].issue
}
