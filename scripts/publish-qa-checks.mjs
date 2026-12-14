/**
 * Pure helpers used by publish-qa.mjs (unit-testable without Playwright).
 */

import { BANNED_YOUTUBE_IDS } from './publish-eligibility.mjs'

/** Netlify deploy-preview alias allowlist (M4). */
export const PREVIEW_URL_RE
  = /^https:\/\/deploy-preview-\d+--debbiecodes\.netlify\.app\/?$/

/**
 * @param {string} url
 * @returns {boolean} whether url is an allowed deploy-preview alias
 */
export function isAllowedPreviewUrl(url) {
  return PREVIEW_URL_RE.test(String(url || ''))
}

/**
 * Accept preview status only when creator is Netlify's bot and URL matches.
 * @param {{ state?: string, target_url?: string, creator?: { login?: string } | null }} status
 */
export function isTrustedNetlifyPreviewStatus(status) {
  if (!status || status.state !== 'success')
    return false
  if (status.creator?.login !== 'netlify[bot]')
    return false
  return isAllowedPreviewUrl(String(status.target_url || ''))
}

/**
 * YouTube oEmbed probe (qa-4). Returns true only on HTTP 200.
 * @param {string} videoId
 * @param {typeof fetch} [fetchImpl]
 */
export async function checkYoutubeOembed(videoId, fetchImpl = fetch) {
  const id = String(videoId || '').trim()
  if (!id)
    return { ok: false, status: 0, detail: 'empty video id' }
  const oembedUrl = `https://www.youtube.com/oembed?url=${encodeURIComponent(`https://www.youtube.com/watch?v=${id}`)}&format=json`
  try {
    const res = await fetchImpl(oembedUrl, { method: 'GET', redirect: 'follow' })
    return {
      ok: res.status === 200,
      status: res.status,
      detail: `${oembedUrl} -> ${res.status}`,
    }
  }
  catch (err) {
    return {
      ok: false,
      status: 0,
      detail: err instanceof Error ? err.message : String(err),
    }
  }
}

/**
 * @param {string} html
 * @returns {string[]} banned ids found in rendered HTML
 */
export function findBannedIdsInHtml(html) {
  return BANNED_YOUTUBE_IDS.filter(id => String(html || '').includes(id))
}

/**
 * Hosts that often block anonymous bot fetches. Instead of skipping the HTTP
 * check, require the URL path to match that host's episode/show pattern.
 * @type {Record<string, RegExp>}
 */
export const BOT_BLOCK_PATH_PATTERNS = Object.freeze({
  'open.spotify.com': /^\/episode\/[A-Za-z0-9]+\/?$/,
  'podcasters.spotify.com': /^\/pod\/show\/[^/]+\/episodes\/[^/]+\/?$/,
  'podcasts.apple.com': /^\/[a-z]{2}\/podcast\/[^/]+\/id\d+/i,
  'www.youtube.com': /^\/watch$/,
  'youtu.be': /^\/[\w-]{11}\/?$/,
})

/**
 * @param {string} url
 * @returns {{ ok: boolean, botBlock: boolean, reason?: string, host?: string }} podcast URL QA check
 */
export function validatePodcastUrlForQa(url) {
  let parsed
  try {
    parsed = new URL(String(url || ''))
  }
  catch {
    return { ok: false, botBlock: false, reason: 'invalid URL' }
  }
  if (parsed.protocol !== 'https:')
    return { ok: false, botBlock: false, reason: 'must be https' }
  const host = parsed.hostname.toLowerCase()
  const pattern = BOT_BLOCK_PATH_PATTERNS[host]
  if (!pattern)
    return { ok: true, botBlock: false, host }
  if (!pattern.test(parsed.pathname)) {
    return {
      ok: false,
      botBlock: true,
      host,
      reason: `path ${parsed.pathname} does not match ${host} episode/show pattern`,
    }
  }
  if (host === 'www.youtube.com' && !parsed.searchParams.get('v')) {
    return { ok: false, botBlock: true, host, reason: 'youtube watch URL missing v=' }
  }
  return { ok: true, botBlock: true, host }
}
