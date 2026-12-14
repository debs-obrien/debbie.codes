/**
 * Fresh repro gate for hunt candidates before filing.
 *
 * Never file blind from a stale markdown file: re-check against the live base
 * URL (and referenced repo paths) in the same run. File only when the claim
 * still fails with an exact reproducing 4xx from an allowlisted host.
 *
 * Run tests: node --test qa/scripts/verify-hunt-candidate.test.mjs
 */
import { existsSync } from 'node:fs'
import { join, posix } from 'node:path'
import process from 'node:process'
import { parseFrontmatter } from './agent-issue-eligibility.mjs'
import { isVisualCandidate } from './qa-screenshots.mjs'

/** Soft cap for gate fetches (ms). */
export const FETCH_TIMEOUT_MS = 10_000

/** Extra hosts the filing job may probe (beyond the hunt base URL host). */
export const EXTRA_FETCH_HOSTS = new Set([
  'i.ytimg.com',
  'img.youtube.com',
])

/** Repo-relative paths that may appear in candidate bodies as evidence. */
const REPO_PATH_RE
  = /(?:^|[\s`"'(])((?:content|components|pages|layouts|composables|server|public)\/[\w./-]+\.\w{1,12})/g

/**
 * Extract repo-relative file paths cited in a candidate body.
 * Drops `..`, absolute, and other unsafe path shapes.
 * @param {string} body
 * @returns {string[]} Unique safe paths
 */
export function extractReferencedRepoPaths(body = '') {
  /** @type {string[]} */
  const out = []
  const seen = new Set()
  for (const m of String(body).matchAll(REPO_PATH_RE)) {
    const p = m[1]
    if (!isSafeRepoRelativePath(p))
      continue
    if (!seen.has(p)) {
      seen.add(p)
      out.push(p)
    }
  }
  return out
}

/**
 * True when a cited path is a safe repo-relative file reference.
 * @param {string} rel
 * @returns {boolean} Whether the path is safe to check on disk
 */
export function isSafeRepoRelativePath(rel = '') {
  const p = String(rel || '').replace(/\\/g, '/')
  if (!p || p.startsWith('/') || /^[a-z]:/i.test(p))
    return false
  if (p.includes('\0') || p.includes('..'))
    return false
  const norm = posix.normalize(p)
  if (norm.startsWith('../') || norm === '..' || norm.startsWith('/'))
    return false
  if (!/^(?:content|components|pages|layouts|composables|server|public)\//.test(norm))
    return false
  return true
}

/**
 * Missing cited files (ignores unsafe path citations).
 * @param {string} body
 * @param {{ cwd?: string, existsFn?: (p: string) => boolean }} [opts]
 * @returns {string[]} Missing paths
 */
export function findMissingReferencedFiles(body, opts = {}) {
  const cwd = opts.cwd || process.cwd()
  const existsFn = opts.existsFn || ((p) => {
    return existsSync(join(cwd, p))
  })
  return extractReferencedRepoPaths(body).filter(p => !existsFn(p))
}

/**
 * Decode common HTML entities in attribute/URL fragments from page HTML.
 * @param {string} value
 * @returns {string} Decoded string
 */
export function decodeHtmlEntities(value = '') {
  return String(value)
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/g, '\'')
    .replace(/&apos;/gi, '\'')
}

/**
 * URLs that still look fetchable (skip truncated `...` placeholders).
 * @param {string} url
 * @returns {boolean} Whether the URL is syntactically probeable
 */
export function isProbeableUrl(url = '') {
  const u = String(url || '').trim()
  if (!/^https:\/\//i.test(u))
    return false
  if (u.includes('...') || u.includes('\u2026'))
    return false
  return true
}

/**
 * Host allowlist for the filing job (holds issues:write).
 * Base host plus EXTRA_FETCH_HOSTS (YouTube thumbs).
 * @param {string} url
 * @param {string} baseUrl
 * @returns {boolean} Whether the gate may fetch this URL
 */
export function isAllowedGateFetchUrl(url, baseUrl) {
  let u
  let base
  try {
    u = new URL(String(url || ''))
    base = new URL(String(baseUrl || 'https://debbie.codes'))
  }
  catch {
    return false
  }
  if (u.protocol !== 'https:')
    return false
  // Reject credentials and non-default ports (default https port is empty string).
  if (u.username || u.password)
    return false
  if (u.port && u.port !== '443')
    return false
  if (u.hostname === base.hostname)
    return true
  return EXTRA_FETCH_HOSTS.has(u.hostname)
}

/**
 * True when next is https and shares the same origin as current (scheme+host+port).
 * @param {string|URL} current
 * @param {string|URL} next
 * @returns {boolean} Whether the redirect stays on the same https origin
 */
export function isSameHttpsOrigin(current, next) {
  let a
  let b
  try {
    a = current instanceof URL ? current : new URL(String(current))
    b = next instanceof URL ? next : new URL(String(next))
  }
  catch {
    return false
  }
  if (a.protocol !== 'https:' || b.protocol !== 'https:')
    return false
  return a.origin === b.origin
}

/**
 * Pull claimed failing URLs from Actual/Evidence (near 404/400/broken).
 * @param {string} body
 * @returns {{ url: string, claimedStatus: number|'error' }[]} Claimed failures
 */
export function extractClaimedHttpFailures(body = '') {
  const text = String(body)
  /** @type {{ url: string, claimedStatus: number|'error' }[]} */
  const out = []
  const seen = new Set()
  for (const m of text.matchAll(/https?:\/\/[^\s)`"'<>]+/gi)) {
    const url = m[0].replace(/[.,;:]+$/g, '')
    if (!isProbeableUrl(url))
      continue
    if (seen.has(url))
      continue
    const idx = m.index ?? text.indexOf(url)
    const window = text.slice(Math.max(0, idx - 100), idx + url.length + 100)
    let claimedStatus = /** @type {number|'error'|null} */ (null)
    const statusMatch = window.match(/\b(404|400|403|500|502|503)\b/)
    if (statusMatch) {
      claimedStatus = Number(statusMatch[1])
    }
    else if (/broken|fail(?:ed|ure)?|error|not allowed|naturalWidth\s*:\s*0|dead link/i.test(window)) {
      claimedStatus = 'error'
    }
    if (claimedStatus == null)
      continue
    seen.add(url)
    out.push({ url, claimedStatus })
  }
  return out
}

/**
 * True when a probe result is a transport/network failure (no HTTP response).
 * @param {{ status?: number, error?: string, ok?: boolean }|null|undefined} probe
 * @returns {boolean} Whether this is a transport error
 */
export function isTransportError(probe) {
  if (!probe)
    return true
  if (probe.error)
    return true
  return Number(probe.status) === 0
}

/**
 * Client errors that can prove a bug (exact 4xx, excluding auth/rate-limit walls).
 * @param {number} status
 * @returns {boolean} Whether this status may count as reproduced
 */
export function isReproducingClientError(status) {
  const s = Number(status)
  if (!Number.isFinite(s) || s < 400 || s >= 500)
    return false
  if (s === 401 || s === 403 || s === 429)
    return false
  return true
}

/**
 * Transient / blocked statuses that must not file (5xx, auth, rate limit).
 * @param {number} status
 * @returns {boolean} Whether the probe is unverified rather than reproduced
 */
export function isUnverifiedHttpStatus(status) {
  const s = Number(status)
  if (!Number.isFinite(s))
    return true
  if (s === 401 || s === 403 || s === 429)
    return true
  if (s >= 500 && s < 600)
    return true
  return false
}

/**
 * @param {number|'error'} claimed
 * @param {{ status: number, ok: boolean, error?: string, finalHost?: string }} probe
 * @param {{ expectedHost?: string }} [opts]
 * @returns {boolean} Whether the HTTP claim still holds on this probe
 */
export function claimStillHolds(claimed, probe, opts = {}) {
  if (!probe)
    return false
  if (isTransportError(probe))
    return false
  if (isUnverifiedHttpStatus(probe.status))
    return false
  if (!isReproducingClientError(probe.status))
    return false
  const expected = String(opts.expectedHost || '').trim().toLowerCase()
  if (expected) {
    const got = String(probe.finalHost || '').trim().toLowerCase()
    if (got && got !== expected)
      return false
  }
  if (claimed === 'error')
    return true
  if (typeof claimed === 'number') {
    // Exact claimed code only (no soft "any non-2xx" match).
    return probe.status === claimed && isReproducingClientError(claimed)
  }
  return false
}

/**
 * Fetch with one deadline over headers + body; refuse cross-origin redirects.
 * Body is read under the same AbortSignal so a stall after headers still times out.
 * @param {string} url
 * @param {RequestInit & { timeoutMs?: number }} [init]
 * @returns {Promise<{ status: number, ok: boolean, url: string, headers: Headers, text: () => Promise<string> }>} Gate fetch result
 */
export async function defaultFetch(url, init = {}) {
  const timeoutMs = Number(init.timeoutMs) > 0 ? Number(init.timeoutMs) : FETCH_TIMEOUT_MS
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    let current = String(url)
    let expected
    try {
      expected = new URL(current)
    }
    catch {
      const err = new Error('invalid-url')
      err.code = 'INVALID_URL'
      throw err
    }
    if (expected.protocol !== 'https:') {
      const err = new Error(`non-https-url:${expected.protocol}`)
      err.code = 'NON_HTTPS_URL'
      throw err
    }
    const expectedOrigin = expected.origin
    for (let hop = 0; hop < 5; hop++) {
      const res = await fetch(current, {
        method: init.method || 'GET',
        redirect: 'manual',
        signal: controller.signal,
        headers: {
          'user-agent': 'debbie-codes-hunt-repro/1.0',
          ...(init.headers || {}),
        },
      })
      if (res.status >= 300 && res.status < 400) {
        const loc = res.headers.get('location')
        if (!loc) {
          const text = await res.text()
          return {
            status: res.status,
            ok: Boolean(res.ok),
            url: typeof res.url === 'string' && res.url ? res.url : current,
            headers: res.headers,
            text: async () => text,
          }
        }
        const next = new URL(loc, current)
        if (!isSameHttpsOrigin(expectedOrigin, next)) {
          const err = new Error(
            `cross-origin-redirect:${expectedOrigin}->${next.origin}`,
          )
          err.code = 'CROSS_ORIGIN_REDIRECT'
          throw err
        }
        current = next.href
        continue
      }
      // Keep the deadline alive through body read (stall-after-headers must abort).
      const text = await res.text()
      return {
        status: res.status,
        ok: Boolean(res.ok),
        url: typeof res.url === 'string' && res.url ? res.url : current,
        headers: res.headers,
        text: async () => text,
      }
    }
    const err = new Error('too-many-redirects')
    err.code = 'TOO_MANY_REDIRECTS'
    throw err
  }
  finally {
    clearTimeout(timer)
  }
}

/**
 * @param {string} url
 * @param {typeof defaultFetch} fetchFn
 * @returns {Promise<{ url: string, status: number, ok: boolean, error?: string, finalHost?: string }>} Probe result
 */
export async function probeUrl(url, fetchFn = defaultFetch) {
  let expectedHost = ''
  try {
    expectedHost = new URL(url).hostname
  }
  catch {
    return { url, status: 0, ok: false, error: 'invalid-url' }
  }
  try {
    const res = await fetchFn(url, { method: 'GET' })
    let finalHost = expectedHost
    try {
      if (typeof res.url === 'string' && res.url)
        finalHost = new URL(res.url).hostname
    }
    catch {
      // keep expectedHost
    }
    return {
      url,
      status: Number(res.status) || 0,
      ok: Boolean(res.ok),
      finalHost,
    }
  }
  catch (err) {
    const message = String(err && err.message ? err.message : err)
    return {
      url,
      status: 0,
      ok: false,
      error: message,
      finalHost: expectedHost,
    }
  }
}

/**
 * Collect /.netlify/images URLs from a page HTML body (entity-decoded).
 * @param {string} html
 * @param {string} pageUrl
 * @returns {string[]} Absolute image CDN URLs
 */
export function extractNetlifyImageUrls(html, pageUrl) {
  /** @type {string[]} */
  const out = []
  const seen = new Set()
  const decoded = decodeHtmlEntities(String(html || ''))
  const abs = [...decoded.matchAll(/https?:\/\/[^"'\\\s]+\/\.netlify\/images\?[^"'\\\s]+/gi)]
  const rel = [...decoded.matchAll(/\/\.netlify\/images\?[^"'\\\s]+/gi)]
  for (const m of abs) {
    const u = decodeHtmlEntities(m[0])
    if (!seen.has(u) && isProbeableUrl(u)) {
      seen.add(u)
      out.push(u)
    }
  }
  for (const m of rel) {
    try {
      const u = new URL(decodeHtmlEntities(m[0]), pageUrl).href
      if (!seen.has(u) && isProbeableUrl(u)) {
        seen.add(u)
        out.push(u)
      }
    }
    catch {
      // ignore
    }
  }
  return out
}

/**
 * Extract href targets from HTML (entity-decoded).
 * @param {string} html
 * @param {string} pageUrl
 * @returns {string[]} Absolute hrefs
 */
export function extractPageHrefs(html, pageUrl) {
  /** @type {string[]} */
  const out = []
  const seen = new Set()
  const decoded = decodeHtmlEntities(String(html || ''))
  for (const m of decoded.matchAll(/\bhref\s*=\s*(["'])(.*?)\1/gi)) {
    const raw = decodeHtmlEntities(m[2] || '').trim()
    if (!raw || raw.startsWith('#') || raw.toLowerCase().startsWith('javascript:'))
      continue
    try {
      const abs = new URL(raw, pageUrl).href
      if (!seen.has(abs)) {
        seen.add(abs)
        out.push(abs)
      }
    }
    catch {
      // ignore
    }
  }
  return out
}

/**
 * True when the live page still links to the claimed failing destination.
 * @param {string} claimedUrl
 * @param {string[]} hrefs
 * @returns {boolean} Whether the destination is still linked
 */
export function pageStillLinksTo(claimedUrl, hrefs = []) {
  let claimed
  try {
    claimed = new URL(String(claimedUrl || ''))
  }
  catch {
    return false
  }
  for (const href of hrefs) {
    try {
      const u = new URL(href)
      if (u.href === claimed.href)
        return true
      const a = `${u.origin}${u.pathname}`.replace(/\/+$/, '')
      const b = `${claimed.origin}${claimed.pathname}`.replace(/\/+$/, '')
      if (a === b)
        return true
    }
    catch {
      // ignore
    }
  }
  return false
}

/**
 * Format evidence lines for issue bodies / run summaries.
 * @param {{ url: string, status: number, ok: boolean, error?: string, stillLinked?: boolean, note?: string, finalHost?: string }[]} probes
 * @returns {string} Markdown bullet list
 */
export function formatProbeEvidence(probes = []) {
  return probes.map((p) => {
    if (p.stillLinked === false) {
      return `- \`${p.url}\` → not linked from page (${p.note || 'destination-no-longer-linked'})`
    }
    if (p.note === 'host-not-allowlisted') {
      return `- \`${p.url}\` → unverified (host not allowlisted for gate fetch)`
    }
    const err = p.error ? ` error=${p.error}` : ''
    const host = p.finalHost ? ` host=${p.finalHost}` : ''
    return `- \`${p.url}\` → HTTP ${p.status}${p.ok ? ' (ok)' : ''}${host}${err}`
  }).join('\n')
}

/**
 * Remove every agent-written Repro verification (CI) section.
 * @param {string} body
 * @returns {string} Body without those sections
 */
export function stripReproVerificationSections(body = '') {
  // Any heading level / spacing / case; with or without "(CI)".
  return String(body)
    .replace(
      /^#{1,6}[ \t]*repro[ \t]+verification\b[^\n]*\n(?:(?!^#{1,6}[ \t])[\s\S])*/gim,
      '',
    )
    .replace(/\n{3,}/g, '\n\n')
    .trimEnd()
}

/**
 * Inject a Repro verification section after stripping any agent-written ones.
 * @param {string} body
 * @param {{ status: string, reason: string, evidenceLines?: string }} info
 * @returns {string} Body with verification section
 */
export function injectReproEvidence(body = '', info = { status: '', reason: '' }) {
  const lines = [
    '## Repro verification (CI)',
    '',
    `- Result: \`${info.status}\``,
    `- Reason: ${info.reason}`,
  ]
  if (info.evidenceLines) {
    lines.push('', 'Observed:', '', info.evidenceLines)
  }
  lines.push('')
  const section = `${lines.join('\n')}\n`
  const text = stripReproVerificationSections(body)
  if (/^## Suggested next step\b/m.test(text)) {
    return text.replace(/^## Suggested next step\b/m, `${section}\n## Suggested next step`)
  }
  return `${text.trimEnd()}\n\n${section}`
}

/**
 * Decide stale / not-reproduced / unsupported / unverified / reproduced.
 *
 * Fail closed: file only on exact reproducing 4xx from allowlisted hosts.
 *
 * @param {{ body: string, title?: string, baseUrl?: string }} input
 * @param {{
 *   cwd?: string,
 *   existsFn?: (p: string) => boolean,
 *   fetchFn?: typeof defaultFetch,
 *   pageHtml?: string,
 *   pageHrefs?: string[],
 *   probes?: object[],
 * }} [opts]
 * @returns {Promise<object>} Verification verdict
 */
export async function verifyHuntCandidate(input = {}, opts = {}) {
  const body = String(input.body || '')
  const { meta } = parseFrontmatter(body)
  const baseUrl = String(input.baseUrl || meta.url || 'https://debbie.codes').trim()
  const missing = findMissingReferencedFiles(body, {
    cwd: opts.cwd,
    existsFn: opts.existsFn,
  })
  if (missing.length) {
    return {
      status: 'stale',
      reason: 'stale-missing-file',
      missing,
      evidence: [],
      visual: isVisualCandidate(meta, body),
      meta,
    }
  }

  const pageUrl = String(meta.url || baseUrl || '').trim()
  const fetchFn = opts.fetchFn || defaultFetch
  /** @type {object[]} */
  const probes = Array.isArray(opts.probes) ? [...opts.probes] : []
  let pageHtml = opts.pageHtml
  /** @type {string[]} */
  let pageHrefs = Array.isArray(opts.pageHrefs) ? opts.pageHrefs : []

  async function ensurePageHtml() {
    if (pageHtml != null || !pageUrl || !isProbeableUrl(pageUrl))
      return
    if (!isAllowedGateFetchUrl(pageUrl, baseUrl)) {
      probes.push({
        url: pageUrl,
        status: 0,
        ok: false,
        role: 'page',
        note: 'host-not-allowlisted',
      })
      pageHtml = ''
      return
    }
    try {
      const res = await fetchFn(pageUrl, { method: 'GET' })
      pageHtml = await res.text()
      probes.push({
        url: pageUrl,
        status: Number(res.status) || 0,
        ok: Boolean(res.ok),
        role: 'page',
        finalHost: new URL(pageUrl).hostname,
      })
    }
    catch (err) {
      probes.push({
        url: pageUrl,
        status: 0,
        ok: false,
        error: String(err && err.message ? err.message : err),
        role: 'page',
      })
      pageHtml = ''
    }
  }

  if (!Array.isArray(opts.probes)) {
    const claimed = extractClaimedHttpFailures(body)

    const wantsLinkCheck = claimed.some(c => c.claimedStatus === 404 || /dead link|404/i.test(body))
    if ((wantsLinkCheck || claimed.length) && pageUrl && isProbeableUrl(pageUrl)) {
      await ensurePageHtml()
      if (!pageHrefs.length)
        pageHrefs = extractPageHrefs(pageHtml || '', pageUrl)
    }

    for (const c of claimed.slice(0, 8)) {
      const stillLinked = pageHrefs.length
        ? pageStillLinksTo(c.url, pageHrefs)
        : undefined
      if (stillLinked === false) {
        probes.push({
          url: c.url,
          status: 0,
          ok: false,
          claimedStatus: c.claimedStatus,
          role: 'claimed-dest',
          stillLinked: false,
          note: 'destination-no-longer-linked',
        })
        continue
      }
      if (!isAllowedGateFetchUrl(c.url, baseUrl)) {
        probes.push({
          url: c.url,
          status: 0,
          ok: false,
          claimedStatus: c.claimedStatus,
          role: 'claimed-dest',
          stillLinked: stillLinked === true ? true : stillLinked,
          note: 'host-not-allowlisted',
        })
        continue
      }
      const probe = await probeUrl(c.url, fetchFn)
      probes.push({
        ...probe,
        claimedStatus: c.claimedStatus,
        role: 'claimed-dest',
        stillLinked: stillLinked === true ? true : stillLinked,
      })
    }

    const wantsImageProbe = isVisualCandidate(meta, body)
      || /image|cdn|thumb|naturalWidth/i.test(String(meta.fingerprint || ''))
      || /Image CDN|naturalWidth|broken image/i.test(body)
    if (wantsImageProbe && pageUrl && isProbeableUrl(pageUrl)) {
      await ensurePageHtml()
      const imgUrls = extractNetlifyImageUrls(pageHtml || '', pageUrl).slice(0, 8)
      for (const u of imgUrls) {
        if (probes.some(p => p.url === u))
          continue
        if (!isAllowedGateFetchUrl(u, baseUrl))
          continue
        const probe = await probeUrl(u, fetchFn)
        probes.push({ ...probe, claimedStatus: 400, role: 'netlify-image' })
      }
    }

    if (!probes.length && pageUrl && isProbeableUrl(pageUrl)) {
      if (isAllowedGateFetchUrl(pageUrl, baseUrl)) {
        const probe = await probeUrl(pageUrl, fetchFn)
        probes.push({ ...probe, role: 'page' })
      }
    }
  }

  /** @type {object[]} */
  const failing = []
  /** @type {object[]} */
  const unverified = []
  let sawHttpClaim = false
  let sawUnlinked = false

  for (const p of probes) {
    if (p.role === 'claimed-dest' || p.role === 'netlify-image' || p.claimedStatus != null)
      sawHttpClaim = true

    if (p.stillLinked === false) {
      sawUnlinked = true
      continue
    }

    let expectedHost = ''
    try {
      expectedHost = new URL(p.url).hostname
    }
    catch {
      expectedHost = ''
    }

    if (p.note === 'host-not-allowlisted') {
      unverified.push(p)
      continue
    }

    if (isTransportError(p) || p.error) {
      unverified.push(p)
      continue
    }

    if (isUnverifiedHttpStatus(p.status)) {
      unverified.push(p)
      continue
    }

    const finalHost = String(p.finalHost || '').toLowerCase()
    if (finalHost && expectedHost && finalHost !== expectedHost.toLowerCase()) {
      unverified.push({ ...p, note: 'cross-host-response' })
      continue
    }

    const claimed = p.claimedStatus
    if (claimed != null && claimStillHolds(claimed, p, { expectedHost })) {
      failing.push(p)
    }
  }

  if (failing.length) {
    return {
      status: 'reproduced',
      reason: 'claim-still-fails',
      missing: [],
      evidence: failing,
      allProbes: probes,
      visual: isVisualCandidate(meta, body),
      meta,
    }
  }

  if (unverified.length) {
    return {
      status: 'unverified',
      reason: 'transient-or-blocked-response',
      missing: [],
      evidence: unverified,
      allProbes: probes,
      visual: isVisualCandidate(meta, body),
      meta,
    }
  }

  if (sawUnlinked && sawHttpClaim) {
    return {
      status: 'not-reproduced',
      reason: 'destination-no-longer-linked',
      missing: [],
      evidence: probes.filter(p => p.stillLinked === false),
      allProbes: probes,
      visual: isVisualCandidate(meta, body),
      meta,
    }
  }

  if (sawHttpClaim) {
    return {
      status: 'not-reproduced',
      reason: 'claims-cleared',
      missing: [],
      evidence: probes,
      allProbes: probes,
      visual: isVisualCandidate(meta, body),
      meta,
    }
  }

  return {
    status: 'unsupported',
    reason: 'verification-unsupported',
    missing: [],
    evidence: probes,
    allProbes: probes,
    visual: isVisualCandidate(meta, body),
    meta,
  }
}
