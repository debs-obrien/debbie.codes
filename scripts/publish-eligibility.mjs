/**
 * Eligibility gate for the publish auto-merge loop.
 *
 * Pure-add only: same-repo PRs that ADD markdown under content/videos or
 * content/podcasts (flat filenames) plus optional flat thumbnail images.
 * Edits, deletes, renames, symlinks, submodules, and SVG wait for Debbie.
 *
 * Frontmatter is parsed with the `yaml` package (same family Nuxt Content
 * uses). Video IDs must be 11-char YouTube ids; banned IDs are checked on
 * decoded values and raw text. Podcast URLs must be https on an allowlisted
 * host.
 *
 * Run unit tests: node --test scripts/publish-eligibility.test.mjs
 */

import { Buffer } from 'node:buffer'
import { parse as parseYaml } from 'yaml'

/** Max length for reasons that may reach Actions logs / workflow commands. */
export const LOG_REASON_MAX = 300

/**
 * Collapse control characters and cap length so reasons cannot inject
 * workflow commands (lines starting with `::`) via stdout / ::error::.
 * @param {unknown} text
 * @param {number} [maxLen]
 * @returns {string} single-line capped reason
 */
export function sanitizeLogReason(text, maxLen = LOG_REASON_MAX) {
  // Intentionally match C0 + NEL + line separator so yaml/error snippets
  // cannot split Actions log lines (workflow-command injection).
  // eslint-disable-next-line no-control-regex -- sanitize untrusted reason text
  const collapsed = String(text ?? '').replace(/[\u0000-\u001F\u0085\u2028]+/g, ' ').trim()
  if (collapsed.length <= maxLen)
    return collapsed
  return collapsed.slice(0, maxLen)
}

/**
 * True when text contains characters that must not reach the site or logs
 * as raw line breaks (C0 controls, NEL, line separator).
 * @param {string} text
 * @returns {boolean} whether forbidden controls are present
 */
export function hasForbiddenTextControls(text) {
  // eslint-disable-next-line no-control-regex -- reject control chars in content fields
  return /[\u0000-\u001F\u0085\u2028]/.test(String(text ?? ''))
}

/** Hard-banned YouTube IDs (keep in sync with utils/videos.ts). */
export const BANNED_YOUTUBE_IDS = Object.freeze([
  'A8Gu-ayw6dM',
  'yi8b55MLLlg',
])

/** PR authors allowed to enter the publish loop (extend carefully). */
export const ALLOWED_AUTHORS = Object.freeze(['debs-obrien'])

/** GitHub App bot login that opens revert PRs: never auto-publish those. */
export const APP_BOT_LOGINS = Object.freeze([
  'debbie.codes-bot[bot]',
  'debbie.codes-bot',
])

/** Max markdown body size (bytes). */
export const MAX_MD_BYTES = 20 * 1024

/** Max thumbnail image size (bytes). */
export const MAX_IMAGE_BYTES = 1 * 1024 * 1024

/** Exact content path: content/(videos|podcasts)/flat-name.md */
export const CONTENT_PATH_RE
  = /^content\/(videos|podcasts)\/[\w.-]+\.md$/

/** Exact flat image paths under known dirs (no nested folders, no svg). */
export const IMAGE_PATH_RE
  = /^public\/images\/(?:content\/)?(?:podcasts|videos)\/[\w.-]+\.(?:png|jpe?g|webp|gif|avif)$/i

/** YouTube video id after YAML decode (11 chars: letters, digits, _ or -). */
export const VIDEO_ID_RE = /^[\w-]{11}$/

/** Hosts allowed for podcast (and related) https URLs. */
export const PODCAST_URL_HOSTS = Object.freeze([
  'anchor.fm',
  'changelog.com',
  'dev.to',
  'dotnetcore.show',
  'enjoythevue.io',
  'frontendheroes.transistor.fm',
  'fsjam.org',
  'legacycoderocks.libsyn.com',
  'makingsoftwarepodcast.com',
  'open.spotify.com',
  'podcasters.spotify.com',
  'podcasts.apple.com',
  'podimo.com',
  'podrocket.logrocket.com',
  'rss.com',
  'testguild.com',
  'thatsmyjamstack.com',
  'topenddevs.com',
  'unhandledexceptionpodcast.com',
  'webrush.io',
  'www.betabit.nl',
  'www.coffeeandopensource.com',
  'www.compressed.fm',
  'www.danielprimo.io',
  'www.dotnetrocks.com',
  'www.harper.fast',
  'www.heavybit.com',
  'www.youtube.com',
  'youtu.be',
])

/** Regular file mode required for every changed path. */
export const REQUIRED_BLOB_MODE = '100644'

/** Max files in a publish PR (defense in depth with changed_files match). */
export const MAX_CHANGED_FILES = 50

/**
 * @param {string} path
 * @returns {boolean} whether the path is in the flat publish allowlist
 */
export function isAllowedPath(path) {
  if (!path || path.includes('\\') || path.includes('\0') || path.includes('..'))
    return false
  const normalized = path.replace(/^\/+/, '')
  return CONTENT_PATH_RE.test(normalized) || IMAGE_PATH_RE.test(normalized)
}

/**
 * @param {string} text
 * @returns {string[]} banned IDs found as raw substrings
 */
export function findBannedYouTubeIds(text) {
  if (!text)
    return []
  return BANNED_YOUTUBE_IDS.filter(id => text.includes(id))
}

/**
 * Parse YAML frontmatter with the `yaml` package (decodes \u / \x / etc.).
 * @param {string} raw
 * @returns {{ ok: boolean, data: Record<string, unknown>, error?: string }} parsed frontmatter or error
 */
export function parseFrontmatter(raw) {
  const match = String(raw || '').match(/^---\r?\n([\s\S]*?)\r?\n---/)
  if (!match) {
    return { ok: false, data: {}, error: 'missing frontmatter' }
  }
  try {
    const data = parseYaml(match[1], { schema: 'core' })
    if (!data || typeof data !== 'object' || Array.isArray(data)) {
      return { ok: false, data: {}, error: 'frontmatter is not a mapping' }
    }
    return { ok: true, data: /** @type {Record<string, unknown>} */ (data) }
  }
  catch (err) {
    return {
      ok: false,
      data: {},
      error: err instanceof Error ? err.message : String(err),
    }
  }
}

/**
 * @param {string} path
 * @returns {'video' | 'podcast' | null} content kind, or null if not a publish entry
 */
export function contentKind(path) {
  if (CONTENT_PATH_RE.test(path) && path.startsWith('content/videos/'))
    return 'video'
  if (CONTENT_PATH_RE.test(path) && path.startsWith('content/podcasts/'))
    return 'podcast'
  return null
}

/**
 * Validate https URL on an allowlisted host (rejects javascript:/data:).
 * @param {string} value
 * @returns {{ ok: boolean, reason?: string, host?: string }} validation result
 */
export function validateHttpsAllowlistedUrl(value) {
  const raw = String(value || '').trim()
  if (!raw)
    return { ok: false, reason: 'empty url' }
  const lower = raw.toLowerCase()
  if (lower.startsWith('javascript:') || lower.startsWith('data:'))
    return { ok: false, reason: 'javascript:/data: URLs are not allowed' }
  let url
  try {
    url = new URL(raw)
  }
  catch {
    return { ok: false, reason: 'not a valid URL' }
  }
  if (url.protocol !== 'https:')
    return { ok: false, reason: 'url must use https:' }
  if (url.username || url.password)
    return { ok: false, reason: 'url must not include username or password' }
  if (url.port)
    return { ok: false, reason: 'url must not include an explicit port' }
  const host = url.hostname.toLowerCase()
  if (!PODCAST_URL_HOSTS.includes(host))
    return { ok: false, reason: `host "${host}" is not on the podcast allowlist` }
  return { ok: true, host }
}

/**
 * Decode common entity / percent encodings so scheme smuggling is visible.
 * @param {string} text
 * @returns {string} lightly decoded text
 */
function decodeBodyLinkObfuscation(text) {
  return String(text || '')
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => {
      const n = Number.parseInt(h, 16)
      return Number.isFinite(n) ? String.fromCodePoint(n) : ''
    })
    .replace(/&#(\d+);/g, (_, d) => {
      const n = Number(d)
      return Number.isFinite(n) ? String.fromCodePoint(n) : ''
    })
    .replace(/%([0-9a-f]{2})/gi, (_, h) => {
      const n = Number.parseInt(h, 16)
      return Number.isFinite(n) ? String.fromCharCode(n) : ''
    })
}

/**
 * Allowed body link targets: absolute https:// URLs or site-relative paths
 * that start with `/` followed by a non-slash, non-backslash character.
 * Protocol-relative (`//…`) and `/\…` are rejected.
 * @param {string} target
 * @returns {boolean} whether the link target is allowed
 */
export function isAllowedBodyLinkTarget(target) {
  const raw = String(target || '').trim()
  if (!raw)
    return false
  // Site-relative: "/" + safe first path char (not "/" or "\").
  if (raw.startsWith('/')) {
    if (raw.length < 2)
      return false
    const next = raw[1]
    if (next === '/' || next === '\\')
      return false
    return true
  }
  if (!/^https:\/\//i.test(raw))
    return false
  try {
    const u = new URL(raw)
    return u.protocol === 'https:'
  }
  catch {
    return false
  }
}

/**
 * Body rules for publish markdown: no raw HTML; markdown / reference / autolink
 * targets must be https:// or site-relative `/x`. Rejects javascript:/data:/vbscript:
 * including entity- or percent-encoded forms.
 * @param {string} body
 * @returns {{ ok: boolean, reason?: string }} body validation result
 */
export function validateMarkdownBody(body) {
  const text = String(body || '')
  if (text.includes('<'))
    return { ok: false, reason: 'raw HTML (<) is not allowed in markdown body' }

  const decoded = decodeBodyLinkObfuscation(text)
  if (/javascript\s*:/i.test(decoded) || /data\s*:/i.test(decoded) || /vbscript\s*:/i.test(decoded)) {
    return {
      ok: false,
      reason: 'javascript:/data:/vbscript: links are not allowed in markdown body',
    }
  }

  // Inline markdown links: [label](target) or [label](target "title")
  const linkRe = /\]\(\s*<?([^)\s>]+)>?(?:\s+(?:"[^"]*"|'[^']*'))?\s*\)/g
  for (const m of text.matchAll(linkRe)) {
    const target = m[1]
    if (!isAllowedBodyLinkTarget(target)) {
      return {
        ok: false,
        reason: `link target not allowed (https:// or / only): ${target}`,
      }
    }
  }

  // Reference-style definitions: [label]: url
  const refRe = /^\s*\[[^\]]+\]:\s*<?([^\s>]+)>?/gm
  for (const m of text.matchAll(refRe)) {
    const target = m[1]
    if (!isAllowedBodyLinkTarget(target)) {
      return {
        ok: false,
        reason: `reference link target not allowed (https:// or / only): ${target}`,
      }
    }
  }

  // Autolink-style bare scheme URLs (angle autolinks already fail the < check).
  const bareRe = /\b([a-z][a-z0-9+.-]*):/gi
  for (const bm of text.matchAll(bareRe)) {
    const scheme = bm[1].toLowerCase()
    if (scheme === 'https')
      continue
    if (scheme === 'http' || scheme === 'javascript' || scheme === 'data' || scheme === 'vbscript' || scheme === 'file') {
      return {
        ok: false,
        reason: `scheme ${scheme}: is not allowed in markdown body (https:// or / only)`,
      }
    }
  }

  return { ok: true }
}

/**
 * Magic-byte check for allowed image types (png/jpeg/webp/gif/avif).
 * @param {Uint8Array | Buffer} bytes
 * @param {string} path
 * @returns {{ ok: boolean, reason?: string, kind?: string }} magic-byte check result
 */
export function validateImageMagicBytes(bytes, path) {
  const buf = Buffer.from(bytes || [])
  if (buf.length < 12)
    return { ok: false, reason: `${path}: image too small for magic bytes` }
  const ext = String(path).split('.').pop()?.toLowerCase() || ''
  const isPng = buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4E && buf[3] === 0x47
  const isJpeg = buf[0] === 0xFF && buf[1] === 0xD8 && buf[2] === 0xFF
  const isGif = buf.slice(0, 6).toString('ascii') === 'GIF87a'
    || buf.slice(0, 6).toString('ascii') === 'GIF89a'
  const isWebp = buf.slice(0, 4).toString('ascii') === 'RIFF'
    && buf.slice(8, 12).toString('ascii') === 'WEBP'
  const isAvif = buf.slice(4, 8).toString('ascii') === 'ftyp'
    && (buf.slice(8, 12).toString('ascii').includes('avif')
      || buf.slice(8, 16).toString('ascii').includes('avif'))

  /** @type {Record<string, boolean>} */
  const byExt = {
    png: isPng,
    jpg: isJpeg,
    jpeg: isJpeg,
    webp: isWebp,
    gif: isGif,
    avif: isAvif,
  }
  if (!(ext in byExt))
    return { ok: false, reason: `${path}: unsupported image extension` }
  if (!byExt[ext])
    return { ok: false, reason: `${path}: magic bytes do not match .${ext}` }
  return { ok: true, kind: ext }
}

/**
 * Split markdown into frontmatter block + body.
 * @param {string} raw
 * @returns {{ frontmatter: string, body: string }} split markdown parts
 */
export function splitFrontmatter(raw) {
  const match = String(raw || '').match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/)
  if (!match)
    return { frontmatter: '', body: String(raw || '') }
  return { frontmatter: match[1], body: match[2] || '' }
}

/**
 * Validate parsed frontmatter against the content.config shape (required fields)
 * plus publish-specific rules (video id format, https podcast url).
 * @param {'video' | 'podcast'} kind
 * @param {Record<string, unknown>} data
 * @returns {{ ok: boolean, reason?: string, videoId?: string, url?: string, title?: string, image?: string }} schema result
 */
export function validateEntrySchema(kind, data) {
  const title = data.title
  const date = data.date
  const description = data.description
  const image = data.image
  const tags = data.tags

  if (typeof title !== 'string' || !title.trim())
    return { ok: false, reason: 'title is required' }
  if (typeof date !== 'string' || !date.trim())
    return { ok: false, reason: 'date is required' }
  if (typeof description !== 'string' || !description.trim())
    return { ok: false, reason: 'description is required' }
  if (hasForbiddenTextControls(title))
    return { ok: false, reason: 'title must not contain control characters' }
  if (hasForbiddenTextControls(description))
    return { ok: false, reason: 'description must not contain control characters' }
  if (typeof image !== 'string' || !image.trim())
    return { ok: false, reason: 'image is required' }
  if (!Array.isArray(tags) || tags.length === 0 || tags.some(t => typeof t !== 'string'))
    return { ok: false, reason: 'tags must be a non-empty string array' }

  const imageVal = image.trim()
  if (imageVal.startsWith('https:')) {
    const imgUrl = validateHttpsAllowlistedUrl(imageVal)
    // Remote images for videos are usually img.youtube.com: allow https image
    // hosts beyond podcast list when they are youtube img CDN or allowlisted.
    if (!imgUrl.ok) {
      try {
        const u = new URL(imageVal)
        if (u.protocol !== 'https:')
          return { ok: false, reason: 'image URL must be https or a local /images path' }
        const host = u.hostname.toLowerCase()
        const okRemote = host === 'img.youtube.com'
          || host === 'i.ytimg.com'
          || PODCAST_URL_HOSTS.includes(host)
        if (!okRemote)
          return { ok: false, reason: `image host "${host}" is not allowed` }
      }
      catch {
        return { ok: false, reason: 'image is not a valid URL or path' }
      }
    }
  }
  else if (!imageVal.startsWith('/images/')) {
    return { ok: false, reason: 'image must be https: or a local /images/ path' }
  }
  if (/\.svg(?:\?|#|$)/i.test(imageVal))
    return { ok: false, reason: 'svg images are not allowed' }

  if (kind === 'video') {
    const video = data.video
    if (typeof video !== 'string' || !video.trim())
      return { ok: false, reason: 'video id is required' }
    const videoId = video.trim()
    if (!VIDEO_ID_RE.test(videoId))
      return { ok: false, reason: `video id "${videoId}" must match ${VIDEO_ID_RE}` }
    if (BANNED_YOUTUBE_IDS.includes(videoId))
      return { ok: false, reason: `banned YouTube ID ${videoId}` }
    return {
      ok: true,
      videoId,
      title: title.trim(),
      image: imageVal,
    }
  }

  const url = data.url
  if (typeof url !== 'string' || !url.trim())
    return { ok: false, reason: 'podcast url is required' }
  const urlCheck = validateHttpsAllowlistedUrl(url.trim())
  if (!urlCheck.ok)
    return { ok: false, reason: `podcast url: ${urlCheck.reason}` }
  if (typeof data.host !== 'string' || !data.host.trim())
    return { ok: false, reason: 'podcast host is required' }

  return {
    ok: true,
    url: url.trim(),
    title: title.trim(),
    image: imageVal,
  }
}

/**
 * Build publish entry descriptors from changed markdown + contents.
 * @param {{ path: string, content?: string }[]} files
 */
export function buildEntries(files) {
  /** @type {object[]} */
  const entries = []
  for (const file of files) {
    const kind = contentKind(file.path)
    if (!kind)
      continue
    const slug = file.path.split('/').pop().replace(/\.md$/, '')
    const parsed = parseFrontmatter(file.content || '')
    if (!parsed.ok)
      continue
    const validated = validateEntrySchema(kind, parsed.data)
    if (!validated.ok)
      continue
    if (kind === 'video') {
      entries.push({
        kind,
        path: file.path,
        slug,
        title: validated.title,
        videoId: validated.videoId,
        image: validated.image,
        listPath: '/videos',
      })
    }
    else {
      entries.push({
        kind,
        path: file.path,
        slug,
        title: validated.title,
        url: validated.url,
        image: validated.image,
        listPath: '/podcasts',
      })
    }
  }
  return entries
}

/**
 * Parse `git diff --raw --no-renames -z <base>...<head>` output.
 * Prefer a Buffer from spawnSync/file so NUL separators are preserved
 * (bash $(...) strips NUL and yields 0 rows).
 * @param {string | Buffer | Uint8Array} raw
 * @returns {{ status: string, oldMode: string, newMode: string, path: string }[]} parsed raw diff rows
 */
export function parseGitDiffRaw(raw) {
  /** @type {{ status: string, oldMode: string, newMode: string, path: string }[]} */
  const out = []
  if (raw == null || (typeof raw === 'string' && raw.length === 0))
    return out
  const buf = Buffer.isBuffer(raw) ? raw : Buffer.from(raw)
  if (buf.length === 0)
    return out
  // Records: :<old> <new> <oldsha> <newsha> <status>\0<path>\0
  const parts = []
  let start = 0
  for (let i = 0; i < buf.length; i++) {
    if (buf[i] === 0) {
      if (i > start)
        parts.push(buf.slice(start, i).toString('utf8'))
      start = i + 1
    }
  }
  if (start < buf.length)
    parts.push(buf.slice(start).toString('utf8'))

  for (let i = 0; i < parts.length; i++) {
    const meta = parts[i]
    if (!meta.startsWith(':'))
      continue
    const m = meta.match(/^:(\d{6}) (\d{6}) [0-9a-f]+ [0-9a-f]+ ([A-Z])(\d*)$/)
    if (!m)
      continue
    const path = parts[i + 1]
    if (!path)
      continue
    out.push({
      oldMode: m[1],
      newMode: m[2],
      status: m[3],
      path,
    })
    i += 1
  }
  return out
}

/**
 * Convert git-diff-raw rows into the shape evaluateEligibility expects.
 * @param {{ status: string, newMode: string, path: string }[]} rows
 */
export function filesFromGitDiffRaw(rows) {
  return rows.map(r => ({
    filename: r.path,
    status: r.status === 'A' ? 'added' : r.status,
    new_mode: r.newMode,
  }))
}

/**
 * Evaluate whether a PR may enter the publish auto-merge loop.
 *
 * @param {{
 *   sameRepo: boolean,
 *   files: {
 *     filename: string,
 *     status: string,
 *     previous_filename?: string,
 *     new_mode?: string,
 *   }[],
 *   fileContents?: Record<string, string>,
 *   fileSizes?: Record<string, number>,
 *   fileBytes?: Record<string, Uint8Array | Buffer>,
 *   authorLogin?: string,
 *   headBranch?: string,
 *   changedFiles?: number,
 *   treeModes?: Record<string, string>,
 *   treeTruncated?: boolean,
 *   strictMeta?: boolean,
 *   existingVideoIds?: string[],
 * }} input
 */
export function evaluateEligibility(input) {
  const result = evaluateEligibilityUnsanitized(input)
  return {
    ...result,
    reason: sanitizeLogReason(result.reason),
  }
}

/**
 * @param {Parameters<typeof evaluateEligibility>[0]} input
 */
function evaluateEligibilityUnsanitized(input) {
  const files = (input.files || []).map(f => ({
    path: f.filename,
    status: f.status,
    previous: f.previous_filename,
    newMode: f.new_mode,
  }))

  const author = (input.authorLogin || '').trim()
  const headBranch = (input.headBranch || '').trim()

  const reviewed = files.map((f) => {
    const statusOk = f.status === 'added'
    const pathOk = isAllowedPath(f.path)
    return {
      path: f.path,
      status: f.status,
      allowed: statusOk && pathOk,
      statusOk,
      pathOk,
      newMode: f.newMode || '',
    }
  })

  if (APP_BOT_LOGINS.includes(author)) {
    return {
      eligible: false,
      reason: 'App-bot PRs are not eligible for publish auto-merge. Waits for Debbie.',
      files: reviewed,
      bannedIds: [],
      entries: [],
    }
  }

  if (headBranch.startsWith('revert-publish-')) {
    return {
      eligible: false,
      reason: 'Revert branches (revert-publish-*) are not eligible. Waits for Debbie.',
      files: reviewed,
      bannedIds: [],
      entries: [],
    }
  }

  if (!author || !ALLOWED_AUTHORS.includes(author)) {
    return {
      eligible: false,
      reason: author
        ? `Author "${author}" is not on the publish allowlist. Waits for Debbie.`
        : 'Missing PR author login. Waits for Debbie.',
      files: reviewed,
      bannedIds: [],
      entries: [],
    }
  }

  if (!input.sameRepo) {
    return {
      eligible: false,
      reason: 'Fork PRs are not eligible (same-repo only). Waits for Debbie.',
      files: reviewed,
      bannedIds: [],
      entries: [],
    }
  }

  if (reviewed.length === 0) {
    return {
      eligible: false,
      reason: 'No changed files. Waits for Debbie.',
      files: reviewed,
      bannedIds: [],
      entries: [],
    }
  }

  if (reviewed.length > MAX_CHANGED_FILES) {
    return {
      eligible: false,
      reason: `Too many files (${reviewed.length} > ${MAX_CHANGED_FILES}). Waits for Debbie.`,
      files: reviewed,
      bannedIds: [],
      entries: [],
    }
  }

  if (
    typeof input.changedFiles === 'number'
    && input.changedFiles !== reviewed.length
  ) {
    return {
      eligible: false,
      reason: `files.length (${reviewed.length}) != pr.changed_files (${input.changedFiles}). Waits for Debbie.`,
      files: reviewed,
      bannedIds: [],
      entries: [],
    }
  }

  const disallowed = reviewed.filter(f => !f.allowed)
  if (disallowed.length > 0) {
    const blog = disallowed.some(f => f.path.startsWith('content/blog/'))
    const modified = disallowed.some(f => f.status === 'modified' || f.status === 'changed')
    return {
      eligible: false,
      reason: blog
        ? 'Blog posts are never eligible for publish auto-merge. Waits for Debbie.'
        : modified
          ? 'Only newly added files are eligible (edits wait for Debbie).'
          : 'Not eligible: files outside the flat videos/podcasts allowlist, or deletions/renames. Waits for Debbie.',
      files: reviewed,
      bannedIds: [],
      entries: [],
    }
  }

  if (input.treeTruncated) {
    return {
      eligible: false,
      reason: 'Git tree API response was truncated; cannot verify modes. Waits for Debbie.',
      files: reviewed,
      bannedIds: [],
      entries: [],
    }
  }

  // Mode checks: prefer explicit new_mode from git diff --raw; else treeModes map.
  const treeModes = input.treeModes || {}
  const strictMeta = input.strictMeta === true
  for (const f of reviewed) {
    const mode = f.newMode || treeModes[f.path] || ''
    if (!mode) {
      if (strictMeta || Object.keys(treeModes).length > 0) {
        return {
          eligible: false,
          reason: `Path ${f.path} missing mode (required ${REQUIRED_BLOB_MODE}). Waits for Debbie.`,
          files: reviewed,
          bannedIds: [],
          entries: [],
        }
      }
    }
    else if (mode !== REQUIRED_BLOB_MODE) {
      return {
        eligible: false,
        reason: `Path ${f.path} has mode ${mode} (required ${REQUIRED_BLOB_MODE}; no symlinks/submodules/exec). Waits for Debbie.`,
        files: reviewed,
        bannedIds: [],
        entries: [],
      }
    }
  }

  const contentFiles = reviewed.filter(f => contentKind(f.path))
  if (contentFiles.length === 0) {
    return {
      eligible: false,
      reason: 'No content/videos or content/podcasts markdown additions. Waits for Debbie.',
      files: reviewed,
      bannedIds: [],
      entries: [],
    }
  }

  const contents = input.fileContents || {}
  const sizes = input.fileSizes || {}
  const fileBytes = input.fileBytes || {}

  for (const file of reviewed) {
    const size = sizes[file.path]
    if (typeof size !== 'number') {
      if (strictMeta) {
        return {
          eligible: false,
          reason: `${file.path} missing size. Waits for Debbie.`,
          files: reviewed,
          bannedIds: [],
          entries: [],
        }
      }
      continue
    }
    const isMd = contentKind(file.path)
    const max = isMd ? MAX_MD_BYTES : MAX_IMAGE_BYTES
    if (size > max) {
      return {
        eligible: false,
        reason: `${file.path} is ${size} bytes (max ${max}). Waits for Debbie.`,
        files: reviewed,
        bannedIds: [],
        entries: [],
      }
    }
  }

  /** @type {string[]} */
  const bannedIds = []
  /** @type {string[]} */
  const schemaErrors = []

  for (const file of contentFiles) {
    const text = contents[file.path]
    if (text == null)
      continue

    // Raw-text ban scan (defense in depth).
    for (const id of findBannedYouTubeIds(text)) {
      if (!bannedIds.includes(id))
        bannedIds.push(id)
    }

    const parsed = parseFrontmatter(text)
    if (!parsed.ok) {
      schemaErrors.push(`${file.path}: ${parsed.error}`)
      continue
    }

    const kind = contentKind(file.path)
    if (!kind)
      continue

    // Decoded values: ban scan + schema.
    const videoField = parsed.data.video
    if (typeof videoField === 'string') {
      for (const id of findBannedYouTubeIds(videoField)) {
        if (!bannedIds.includes(id))
          bannedIds.push(id)
      }
      if (BANNED_YOUTUBE_IDS.includes(videoField.trim()) && !bannedIds.includes(videoField.trim()))
        bannedIds.push(videoField.trim())
    }

    const validated = validateEntrySchema(kind, parsed.data)
    if (!validated.ok)
      schemaErrors.push(`${file.path}: ${validated.reason}`)

    const { body } = splitFrontmatter(text)
    const bodyCheck = validateMarkdownBody(body)
    if (!bodyCheck.ok)
      schemaErrors.push(`${file.path}: ${bodyCheck.reason}`)
  }

  // Image magic bytes (when bytes provided).
  for (const file of reviewed) {
    if (contentKind(file.path))
      continue
    const bytes = fileBytes[file.path]
    if (!bytes) {
      if (strictMeta) {
        return {
          eligible: false,
          reason: `${file.path} missing image bytes for magic-byte check. Waits for Debbie.`,
          files: reviewed,
          bannedIds: [],
          entries: [],
        }
      }
      continue
    }
    const magic = validateImageMagicBytes(bytes, file.path)
    if (!magic.ok)
      schemaErrors.push(magic.reason || `${file.path}: bad image`)
  }

  if (bannedIds.length > 0) {
    return {
      eligible: false,
      reason: `Hard-rejected: banned YouTube ID(s) ${bannedIds.join(', ')}. Waits for Debbie.`,
      files: reviewed,
      bannedIds,
      entries: [],
    }
  }

  if (schemaErrors.length > 0) {
    return {
      eligible: false,
      reason: `Schema/validation failed: ${schemaErrors.join('; ')}. Waits for Debbie.`,
      files: reviewed,
      bannedIds: [],
      entries: [],
    }
  }

  // If bodies were not fetched yet, report path/status-only preliminary (not eligible).
  const anyBody = contentFiles.some(f => contents[f.path] != null)
  if (!anyBody) {
    return {
      eligible: false,
      reason: 'Preliminary path/status gate passed; content bodies not fetched yet.',
      files: reviewed,
      bannedIds: [],
      entries: [],
      preliminary: true,
    }
  }

  const entries = buildEntries(
    contentFiles.map(f => ({ path: f.path, content: contents[f.path] || '' })),
  )

  if (entries.length !== contentFiles.length) {
    return {
      eligible: false,
      reason: 'Could not build publish entries for every content file. Waits for Debbie.',
      files: reviewed,
      bannedIds: [],
      entries,
    }
  }

  // Duplicate video IDs within the PR and against existing content.
  const existing = new Set((input.existingVideoIds || []).map(String))
  /** @type {Set<string>} */
  const seenNew = new Set()
  for (const entry of entries) {
    if (entry.kind !== 'video' || !entry.videoId)
      continue
    if (seenNew.has(entry.videoId)) {
      return {
        eligible: false,
        reason: `Duplicate video id ${entry.videoId} in this PR. Waits for Debbie.`,
        files: reviewed,
        bannedIds: [],
        entries,
      }
    }
    seenNew.add(entry.videoId)
    if (existing.has(entry.videoId)) {
      return {
        eligible: false,
        reason: `Video id ${entry.videoId} already exists in content/videos. Waits for Debbie.`,
        files: reviewed,
        bannedIds: [],
        entries,
      }
    }
  }

  return {
    eligible: true,
    reason: `Eligible: ${entries.length} publish entr${entries.length === 1 ? 'y' : 'ies'} (pure add) under videos/podcasts allowlist.`,
    files: reviewed,
    bannedIds: [],
    entries,
  }
}
