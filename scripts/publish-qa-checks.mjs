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
