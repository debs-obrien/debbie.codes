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
 */
export function findMissingReferencedFiles(body, opts = {}) {
  const cwd = opts.cwd || process.cwd()
  const existsFn = opts.existsFn || ((p) => {
    return existsSync(join(cwd, p))
  })
  return extractReferencedRepoPaths(body).filter(p => !existsFn(p))
}

/**
 * URLs that still look fetchable (skip truncated `...` placeholders).
 * @param {string} url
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
 * @returns {{ url: string, claimedStatus: number|'error' }[]}
 */
export function extractClaimedHttpFailures(body = '') {
  const text = String(body)
  /** @type {{ url: string, claimedStatus: number|'error' }[]} */
  const out = []
  const seen = new Set()
  for (const m of text.matchAll(/https?:\/\/[^\s)`"'<>]+/gi)) {
    let url = m[0].replace(/[.,;:]+$/g, '')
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
 * @param {number|'error'} claimed
 * @param {{ status: number, ok: boolean }} probe
 */
export function claimStillHolds(claimed, probe) {
  if (!probe)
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
 * Collect /.netlify/images URLs from a page HTML body.
 * @param {string} html
 * @param {string} pageUrl
 */
export function extractNetlifyImageUrls(html, pageUrl) {
  /** @type {string[]} */
  const out = []
  const seen = new Set()
  const abs = [...String(html).matchAll(/https?:\/\/[^"'\\\s]+\/\.netlify\/images\?[^"'\\\s]+/gi)]
  const rel = [...String(html).matchAll(/\/\.netlify\/images\?[^"'\\\s]+/gi)]
  for (const m of abs) {
    const u = m[0]
    if (!seen.has(u) && isProbeableUrl(u)) {
      seen.add(u)
      out.push(u)
    }
  }
  for (const m of rel) {
    try {
      const u = new URL(m[0], pageUrl).href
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
 * Format evidence lines for issue bodies / run summaries.
 * @param {{ url: string, status: number, ok: boolean, error?: string }[]} probes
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
  if (/^## Repro verification \(CI\)\b/m.test(text)) {
    return text.replace(
      /^## Repro verification \(CI\)\b[^\n]*\n(?:(?!^## )[\s\S])*/m,
      section,
    )
  }
  if (/^## Suggested next step\b/m.test(text)) {
    return text.replace(/^## Suggested next step\b/m, `${section}\n## Suggested next step`)
  }
  return `${text.trimEnd()}\n\n${section}`
}

/**
 * Decide stale / not-reproduced / reproduced for one candidate.
 *
 * Fail closed: if nothing verifiable still fails, do not file.
 *
 * @param {{ body: string, title?: string, baseUrl?: string }} input
 * @param {{
 *   cwd?: string,
 *   existsFn?: (p: string) => boolean,
 *   fetchFn?: typeof defaultFetch,
 *   pageHtml?: string,
 *   probes?: { url: string, status: number, ok: boolean, error?: string }[],
 * }} [opts]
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
  /** @type {{ url: string, status: number, ok: boolean, error?: string }[]} */
  let probes = Array.isArray(opts.probes) ? [...opts.probes] : []

  if (!probes.length) {
    const claimed = extractClaimedHttpFailures(body)
    for (const c of claimed.slice(0, 8)) {
      const probe = await probeUrl(c.url, fetchFn)
      probes.push({ ...probe, claimedStatus: c.claimedStatus })
    }

    // Image / CDN style claims: probe live Netlify Image CDN URLs from the page.
    const wantsImageProbe = isVisualCandidate(meta, body)
      || /image|cdn|thumb|naturalWidth/i.test(String(meta.fingerprint || ''))
      || /Image CDN|naturalWidth|broken image/i.test(body)
    if (wantsImageProbe && pageUrl && isProbeableUrl(pageUrl)) {
      let html = opts.pageHtml
      if (html == null) {
        try {
          const res = await fetchFn(pageUrl, { method: 'GET' })
          html = await res.text()
          probes.push({
            url: pageUrl,
            status: Number(res.status) || 0,
            ok: Boolean(res.ok),
            claimedStatus: 'error',
            role: 'page',
          })
        }
        catch (err) {
          probes.push({
            url: pageUrl,
            status: 0,
            ok: false,
            error: String(err && err.message ? err.message : err),
            claimedStatus: 'error',
            role: 'page',
          })
          html = ''
        }
      }
      const imgUrls = extractNetlifyImageUrls(html || '', pageUrl).slice(0, 8)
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

  /** @type {{ url: string, status: number, ok: boolean, error?: string, claimedStatus?: number|'error' }[]} */
  const failing = []
  for (const p of probes) {
    const claimed = p.claimedStatus
    if (claimed != null && claimStillHolds(claimed, p)) {
      failing.push(p)
      continue
    }
    // Netlify image role: any non-2xx means the visual claim still holds.
    if (p.role === 'netlify-image' && !p.ok)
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

  return {
    status: 'not-reproduced',
    reason: probes.length ? 'claims-cleared' : 'no-verifiable-claim',
    missing: [],
    evidence: probes,
    allProbes: probes,
    visual: isVisualCandidate(meta, body),
    meta,
  }
}
