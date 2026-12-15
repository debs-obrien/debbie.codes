/**
 * Shared eligibility contract for agent-bug-hunt → agent-bug-fix.
 *
 * Hunt files high-confidence reproducible bugs (including minor user-visible
 * ones). Fix picks open issues labelled bug + agent-hunt that match that format.
 * Style opinions and copy preferences are never eligible.
 *
 * Filing is enforced in code via decideFileIssue / file-hunt-issue.mjs
 * (cap, minor gate, classification, route+title dedupe), not prompt prose alone.
 *
 * Run tests: node --test qa/scripts/agent-issue-eligibility.test.mjs
 */

/** CI hunt defaults: file minor user-visible bugs too (cap 5 per run). */
export const HUNT_DEFAULTS = {
  allowMinor: true,
  maxIssues: 5,
}

/** Resolve hunt env for CI (ALLOW_MINOR 0/1, MAX_ISSUES int). */
export function resolveHuntEnv(env = {}) {
  const allowRaw = String(env.SITE_BUG_HUNT_ALLOW_MINOR ?? (HUNT_DEFAULTS.allowMinor ? '1' : '0'))
    .trim()
    .toLowerCase()
  const allowMinor = allowRaw !== '0' && allowRaw !== 'false' && allowRaw !== 'no'
  const maxRaw = Number.parseInt(String(env.SITE_BUG_HUNT_MAX_ISSUES ?? HUNT_DEFAULTS.maxIssues), 10)
  const maxIssues = Number.isFinite(maxRaw) && maxRaw > 0 ? maxRaw : HUNT_DEFAULTS.maxIssues
  return { allowMinor, maxIssues }
}

/** GitHub issue title hard cap (API allows more; keep readable). */
export const MAX_ISSUE_TITLE_LEN = 200

/**
 * Neutralise @mentions so filed issues do not notify users.
 * Inserts a zero-width space after @.
 */
export function neutralizeMentions(text = '') {
  return String(text).replace(/@([a-z0-9](?:[a-z0-9-]{0,38}[a-z0-9])?)/gi, '@\u200B$1')
}

/** Cap length and neutralize mentions for issue titles. */
export function sanitizeIssueTitle(title = '') {
  let t = neutralizeMentions(String(title)).replace(/\s+/g, ' ').trim()
  if (t.length > MAX_ISSUE_TITLE_LEN)
    t = `${t.slice(0, MAX_ISSUE_TITLE_LEN - 3)}...`
  return t
}

/** Neutralize mentions in issue bodies (untrusted candidate text). */
export function sanitizeIssueBody(body = '') {
  return neutralizeMentions(String(body))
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
 * Repo owner login that GitHub co-assigns when inviting Copilot coding agent.
 * Treating this pair as "human-assigned" skips retries incorrectly.
 */
export const COPILOT_OWNER_COASSIGNEE = 'debs-obrien'

/**
 * Exact Copilot bot logins (lowercase). Do not use /copilot/i.
 * Real assignee on this repo is login `Copilot` (seen on #767/#768/#769/#771/#773).
 */
export const COPILOT_BOT_LOGINS = new Set([
  'copilot',
  'copilot-swe-agent[bot]',
  'copilot[bot]',
])

/** GitHub user id for the Copilot coding-agent bot on this repo. */
export const COPILOT_BOT_USER_ID = 198982749

/**
 * @param {string} login
 * @returns {boolean} Whether login is a known Copilot bot
 */
export function isCopilotBotLogin(login = '') {
  return COPILOT_BOT_LOGINS.has(String(login || '').trim().toLowerCase())
}

/**
 * True when an assignee is the Copilot bot (exact login or Bot id).
 * @param {{ login?: string, type?: string, id?: number|string }|string|null|undefined} assignee
 * @returns {boolean} Whether this assignee is Copilot
 */
export function isCopilotAssignee(assignee) {
  if (assignee == null)
    return false
  if (typeof assignee === 'string')
    return isCopilotBotLogin(assignee)
  if (typeof assignee !== 'object')
    return false
  if (isCopilotBotLogin(assignee.login))
    return true
  const type = String(assignee.type || '')
  const id = Number(assignee.id)
  return type === 'Bot' && Number.isFinite(id) && id === COPILOT_BOT_USER_ID
}

/**
 * True when a non-Copilot human blocks fix selection.
 * Copilot + owner co-assignee (debs-obrien) is allowed; any other human is not.
 * @param {{ login?: string, type?: string, id?: number|string }[]|string[]} assignees
 */
export function hasBlockingHumanAssignee(assignees = []) {
  const list = Array.isArray(assignees) ? assignees : []
  if (list.length === 0)
    return false
  const hasCopilot = list.some(a => isCopilotAssignee(a))
  const humans = list.filter(a => !isCopilotAssignee(a))
  if (humans.length === 0)
    return false
  if (hasCopilot) {
    const owner = COPILOT_OWNER_COASSIGNEE.toLowerCase()
    return humans.some((h) => {
      const login = String(h && typeof h === 'object' ? h.login : h || '')
        .trim()
        .toLowerCase()
      return login !== owner
    })
  }
  return true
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
  if (hasBlockingHumanAssignee(assignees)) {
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

/** Pathname only, trailing slashes stripped (root stays `/`). */
export function routeFromUrl(url = '') {
  try {
    const pathname = new URL(String(url)).pathname || '/'
    const trimmed = pathname.replace(/\/+$/, '')
    return trimmed === '' ? '/' : trimmed
  }
  catch {
    const text = String(url)
    const m = text.match(/https?:\/\/[^/]+(\/[^?\s#]*)/i)
    if (!m)
      return ''
    const trimmed = m[1].replace(/\/+$/, '')
    return trimmed === '' ? '/' : trimmed
  }
}

/** Lowercase, strip punctuation, collapse whitespace. */
export function normalizeTitle(title = '') {
  return String(title)
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

/**
 * Deterministic title similarity: Jaccard on tokens length > 2, threshold 0.5.
 * Exact normalized match also counts.
 */
export function titlesSimilar(a, b, threshold = 0.5) {
  const na = normalizeTitle(a)
  const nb = normalizeTitle(b)
  if (!na || !nb)
    return false
  if (na === nb)
    return true
  const ta = new Set(na.split(' ').filter(t => t.length > 2))
  const tb = new Set(nb.split(' ').filter(t => t.length > 2))
  if (ta.size === 0 || tb.size === 0)
    return false
  let inter = 0
  for (const t of ta) {
    if (tb.has(t))
      inter++
  }
  const union = new Set([...ta, ...tb]).size
  return inter / union >= threshold
}

/**
 * Normalize fingerprints for dedupe (case + inner whitespace).
 * @param {string} fingerprint
 * @returns {string} Normalized fingerprint
 */
export function normalizeFingerprint(fingerprint = '') {
  return String(fingerprint || '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
}

function fingerprintFromBody(body = '') {
  const { meta } = parseFrontmatter(body)
  return normalizeFingerprint(meta.fingerprint || '')
}

/**
 * Dedupe against known issues: same fingerprint, or same route + similar title.
 * Used for open issues and for closed not-planned / not-reproduced issues.
 * @returns {{ match: object|null, reason: string }} Match info when a duplicate exists.
 */
export function findDedupeMatch({ title, body, url }, issues = []) {
  const { meta } = parseFrontmatter(body || '')
  const fingerprint = normalizeFingerprint(meta.fingerprint || '')
  const route = routeFromUrl(url || meta.url || '')
  const candidateTitle = title || ''

  for (const issue of issues) {
    const issueBody = issue.body || ''
    const issueFp = fingerprintFromBody(issueBody)
    if (fingerprint && issueFp && fingerprint === issueFp) {
      return { match: issue, reason: 'dedupe-fingerprint' }
    }
    const issueRoute = routeFromUrl(parseFrontmatter(issueBody).meta.url || '')
    if (route && issueRoute && route === issueRoute && titlesSimilar(candidateTitle, issue.title || '')) {
      return { match: issue, reason: 'dedupe-route-title' }
    }
  }
  return { match: null, reason: 'ok' }
}

/**
 * Closed agent-hunt issues that must not be re-filed (not planned / not reproduced).
 * GitHub state_reason is `not_planned` for "not planned" closes.
 * @param {object} issue
 */
export function isClosedNotPlannedHuntIssue(issue = {}) {
  const state = String(issue.state || '').toLowerCase()
  if (state && state !== 'closed')
    return false
  const reason = String(issue.state_reason || issue.stateReason || '').toLowerCase()
  return reason === 'not_planned' || reason === 'notplanned'
}

/**
 * Decide whether to file a hunt issue (enforced gate for CI).
 * Runs evaluateHuntCandidate, open + closed-not-planned dedupe, and per-run cap.
 */
export function decideFileIssue(input = {}, opts = {}) {
  const allowMinor = opts.allowMinor ?? HUNT_DEFAULTS.allowMinor
  const maxIssues = opts.maxIssues ?? HUNT_DEFAULTS.maxIssues
  const filedThisRun = opts.filedThisRun ?? 0
  const openIssues = opts.openIssues ?? []
  const closedNotPlannedIssues = opts.closedNotPlannedIssues ?? []
  const title = input.title || ''
  const body = input.body || ''

  const hunt = evaluateHuntCandidate(
    { body, meta: input.meta },
    { allowMinor },
  )
  if (!hunt.eligible) {
    return { ok: false, reason: hunt.reason, labels: [] }
  }

  const { meta } = Object.keys(input.meta || {}).length
    ? { meta: input.meta }
    : parseFrontmatter(body)
  const openDedupe = findDedupeMatch(
    { title, body, url: meta.url },
    openIssues,
  )
  if (openDedupe.match) {
    return {
      ok: false,
      reason: openDedupe.reason,
      matchedIssue: openDedupe.match.number ?? openDedupe.match,
      labels: [],
    }
  }

  const closedDedupe = findDedupeMatch(
    { title, body, url: meta.url },
    closedNotPlannedIssues,
  )
  if (closedDedupe.match) {
    return {
      ok: false,
      reason: 'dedupe-closed-not-planned',
      matchedIssue: closedDedupe.match.number ?? closedDedupe.match,
      labels: [],
    }
  }

  if (filedThisRun >= maxIssues) {
    return { ok: false, reason: 'cap-exceeded', labels: [], maxIssues, filedThisRun }
  }

  return {
    ok: true,
    reason: 'ok',
    severity: hunt.severity,
    labels: hunt.labels,
  }
}

/**
 * Post-run cap check: fail when filed count exceeds max.
 * @returns {{ ok: boolean, reason: string, filed: number, maxIssues: number }} Cap verdict.
 */
export function enforceHuntCap(filedCount, maxIssues = HUNT_DEFAULTS.maxIssues) {
  const filed = Number(filedCount) || 0
  const max = Number(maxIssues) || HUNT_DEFAULTS.maxIssues
  if (filed > max) {
    return { ok: false, reason: 'cap-exceeded', filed, maxIssues: max }
  }
  return { ok: true, reason: 'ok', filed, maxIssues: max }
}
