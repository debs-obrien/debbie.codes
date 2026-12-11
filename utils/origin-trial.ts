import process from 'node:process'

/**
 * WebMCP origin-trial token for https://debbie.codes (no subdomains).
 * Chrome token expires 2027-03-30.
 */
export const DEFAULT_WEBMCP_OT_CHROME = 'As9KF+YqNrjikGTl8tlih4WtqIzUWMjc4CkxM6XsJZaZaehkgQ902yMxcFaR76o+rHl84HIf9rAKTv0k4ukAngQAAABMeyJvcmlnaW4iOiJodHRwczovL2RlYmJpZS5jb2Rlczo0NDMiLCJmZWF0dXJlIjoiV2ViTUNQIiwiZXhwaXJ5IjoxODA2MzY0ODAwfQ=='

/** Production host only (Netlify CONTEXT or Vercel VERCEL_ENV). Tokens are bound to debbie.codes. */
export function shouldRenderOriginTrial(env: Record<string, string | undefined> = process.env) {
  if (env.NUXT_PUBLIC_WEBMCP_OT_RENDER === '0')
    return false
  if (env.NUXT_PUBLIC_WEBMCP_OT_RENDER === '1')
    return true
  return env.CONTEXT === 'production' || env.VERCEL_ENV === 'production'
}

export function originTrialMeta(chrome: unknown) {
  return [chrome].flatMap((token) => {
    if (typeof token !== 'string')
      return []
    const content = token.trim()
    if (!content)
      return []
    return [{
      'http-equiv': 'origin-trial',
      'content': content,
      'key': `origin-trial:${content}`,
    }]
  })
}
