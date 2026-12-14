/**
 * Fresh repro gate for hunt candidates before filing.
 *
 * Never file blind from a stale markdown file: re-check against the live base
 * URL (and referenced repo paths) in the same run. File only when the claim
 * still fails, with concrete evidence (HTTP status / URL hit).
 *
 * Run tests: node --test qa/scripts/verify-hunt-candidate.test.mjs
 */
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import process from 'node:process'
import { parseFrontmatter } from './agent-issue-eligibility.mjs'
import { isVisualCandidate } from './qa-screenshots.mjs'

/** Repo-relative paths that may appear in candidate bodies as evidence. */
const REPO_PATH_RE
  = /(?:^|[\s`"'(])((?:content|components|pages|layouts|composables|server|public)\/[\w./-]+\.\w{1,12})/g

/**
 * Extract repo-relative file paths cited in a candidate body.
 * @param {string} body
 * @returns {string[]} Unique paths
 */
export function extractReferencedRepoPaths(body = '') {
  /** @type {string[]} */
  const out = []
  const seen = new Set()
  for (const m of String(body).matchAll(REPO_PATH_RE)) {
    const p = m[1]
    if (!seen.has(p)) {
      seen.add(p)
      out.push(p)
    }
  }
  return out
}

/**
 * True when a candidate cites a content/app file that no longer exists.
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
 * @returns {boolean} Whether the URL is safe to probe
 */
export function isProbeableUrl(url = '') {
  const u = String(url || '').trim()
  if (!/^https?:\/\//i.test(u))
    return false
  if (u.includes('...') || u.includes('\u2026'))
    return false
  return true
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
 * @param {number|'error'} claimed
 * @param {{ status: number, ok: boolean, error?: string }} probe
 * @returns {boolean} Whether the HTTP claim still holds on this probe
 */
export function claimStillHolds(claimed, probe) {
  if (!probe)
    return false
  // Runner DNS/TLS/connection failures must not satisfy a 404/image claim.
  if (isTransportError(probe))
    return false
  if (claimed === 'error')
    return !probe.ok
  if (typeof claimed === 'number') {
    if (probe.status === claimed)
      return true
    // Soft-404 / allowlist blocks often surface as non-2xx without the exact code.
    if (claimed >= 400 && !probe.ok)
      return true
  }
  return false
}

/**
 * Default fetch wrapper (GET, follow redirects).
 * @param {string} url
 * @param {RequestInit} [init]
 * @returns {Promise<Response>} Fetch response
 */
export async function defaultFetch(url, init = {}) {
  return fetch(url, {
    ...init,
    method: init.method || 'GET',
    redirect: init.redirect || 'follow',
    headers: {
      'user-agent': 'debbie-codes-hunt-repro/1.0',
      ...(init.headers || {}),
    },
  })
}

/**
 * @param {string} url
 * @param {typeof defaultFetch} fetchFn
 * @returns {Promise<{ url: string, status: number, ok: boolean, error?: string }>} Probe result
 */
export async function probeUrl(url, fetchFn = defaultFetch) {
  try {
    const res = await fetchFn(url, { method: 'GET' })
    return {
      url,
      status: Number(res.status) || 0,
      ok: Boolean(res.ok),
    }
  }
  catch (err) {
    return {
      url,
      status: 0,
      ok: false,
      error: String(err && err.message ? err.message : err),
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
      // Match origin+pathname ignoring trailing slash / query drift on marketing redirects.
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
 * @param {{ url: string, status: number, ok: boolean, error?: string }[]} probes
 * @returns {string} Markdown bullet list
 */
export function formatProbeEvidence(probes = []) {
  return probes.map((p) => {
    const err = p.error ? ` error=${p.error}` : ''
    return `- \`${p.url}\` → HTTP ${p.status}${p.ok ? ' (ok)' : ''}${err}`
  }).join('\n')
}

/**
 * Inject a Repro verification section (idempotent replace).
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
  const text = String(body)
  if (/^## Repro verification \(CI\)/m.test(text)) {
    return text.replace(
      /^## Repro verification \(CI\).*\n(?:(?!^## )[\s\S])*/m,
      section,
    )
  }
  if (/^## Suggested next step\b/m.test(text)) {
    return text.replace(/^## Suggested next step\b/m, `${section}\n## Suggested next step`)
  }
  return `${text.trimEnd()}\n\n${section}`
}

/**
 * Decide stale / not-reproduced / unsupported / reproduced for one candidate.
 *
 * Fail closed: if nothing verifiable still fails, do not file.
 * Transport errors never count as reproduction. Non-HTTP claims (overflow,
 * missing labels) are `unsupported` (not falsely `claims-cleared`).
 *
 * @param {{ body: string, title?: string, baseUrl?: string }} input
 * @param {{
 *   cwd?: string,
 *   existsFn?: (p: string) => boolean,
 *   fetchFn?: typeof defaultFetch,
 *   pageHtml?: string,
 *   probes?: { url: string, status: number, ok: boolean, error?: string, claimedStatus?: number|'error', role?: string, stillLinked?: boolean }[],
 * }} [opts]
 * @returns {Promise<object>} Verification verdict
 */
export async function verifyHuntCandidate(input = {}, opts = {}) {
  const body = String(input.body || '')
  const { meta } = parseFrontmatter(body)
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

  const pageUrl = String(meta.url || input.baseUrl || '').trim()
  const fetchFn = opts.fetchFn || defaultFetch
  /** @type {{ url: string, status: number, ok: boolean, error?: string, claimedStatus?: number|'error', role?: string, stillLinked?: boolean }[]} */
  const probes = Array.isArray(opts.probes) ? [...opts.probes] : []
  let pageHtml = opts.pageHtml
  /** @type {string[]} */
  let pageHrefs = Array.isArray(opts.pageHrefs) ? opts.pageHrefs : []

  async function ensurePageHtml() {
    if (pageHtml != null || !pageUrl || !isProbeableUrl(pageUrl))
      return
    try {
      const res = await fetchFn(pageUrl, { method: 'GET' })
      pageHtml = await res.text()
      probes.push({
        url: pageUrl,
        status: Number(res.status) || 0,
        ok: Boolean(res.ok),
        role: 'page',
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

    // Dead-link style claims need the live page to still point at the destination.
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
      // External destinations that are not still linked from the page are stale claims.
      if (stillLinked === false) {
        probes.push({
          url: c.url,
          status: 0,
          ok: true,
          claimedStatus: c.claimedStatus,
          role: 'claimed-dest',
          stillLinked: false,
          note: 'destination-no-longer-linked',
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

    // Image / CDN style claims: probe live Netlify Image CDN URLs from the page.
    const wantsImageProbe = isVisualCandidate(meta, body)
      || /image|cdn|thumb|naturalWidth/i.test(String(meta.fingerprint || ''))
      || /Image CDN|naturalWidth|broken image/i.test(body)
    if (wantsImageProbe && pageUrl && isProbeableUrl(pageUrl)) {
      await ensurePageHtml()
      const imgUrls = extractNetlifyImageUrls(pageHtml || '', pageUrl).slice(0, 8)
      for (const u of imgUrls) {
        if (probes.some(p => p.url === u))
          continue
        const probe = await probeUrl(u, fetchFn)
        probes.push({ ...probe, claimedStatus: 400, role: 'netlify-image' })
      }
    }

    // Always hit the candidate page once when we still have no probes.
    if (!probes.length && pageUrl && isProbeableUrl(pageUrl)) {
      const probe = await probeUrl(pageUrl, fetchFn)
      probes.push({ ...probe, role: 'page' })
    }
  }

  /** @type {typeof probes} */
  const failing = []
  let sawHttpClaim = false
  for (const p of probes) {
    if (p.role === 'claimed-dest' || p.role === 'netlify-image' || p.claimedStatus != null)
      sawHttpClaim = true
    if (p.stillLinked === false)
      continue
    if (isTransportError(p))
      continue
    const claimed = p.claimedStatus
    if (claimed != null && claimStillHolds(claimed, p)) {
      failing.push(p)
      continue
    }
    // Netlify image role: any non-2xx HTTP response means the visual claim still holds.
    if (p.role === 'netlify-image' && !p.ok && !isTransportError(p))
      failing.push(p)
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

  // HTTP claims were checked and cleared (or destinations unlinked) vs never verifiable.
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
