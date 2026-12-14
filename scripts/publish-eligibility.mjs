/**
 * Eligibility gate for the publish auto-merge loop.
 *
 * A PR is eligible only when it is same-repo and every changed file is an
 * addition or modification under the content/videos or content/podcasts
 * allowlist (plus their thumbnail image dirs). Blog posts are never eligible.
 * Banned YouTube IDs hard-reject.
 *
 * Run unit tests: node --test scripts/publish-eligibility.test.mjs
 */

/** Hard-banned YouTube IDs (keep in sync with utils/videos.ts). */
export const BANNED_YOUTUBE_IDS = Object.freeze([
  'A8Gu-ayw6dM',
  'yi8b55MLLlg',
])

/** Markdown content dirs that may be published by this loop. */
export const CONTENT_PREFIXES = Object.freeze([
  'content/videos/',
  'content/podcasts/',
])

/**
 * Thumbnail / cover image dirs for video and podcast entries.
 * Videos usually use YouTube poster URLs; podcasts use local images here.
 */
export const IMAGE_PREFIXES = Object.freeze([
  'public/images/content/podcasts/',
  'public/images/content/videos/',
  'public/images/podcasts/',
  'public/images/videos/',
])

const IMAGE_EXT = /\.(?:png|jpe?g|webp|gif|avif|svg)$/i

/** GitHub pull file statuses we accept (no deletes or renames). */
const ALLOWED_STATUSES = new Set(['added', 'modified', 'changed'])

/**
 * @param {string} path
 * @returns {boolean} whether the path is in the publish allowlist
 */
export function isAllowedPath(path) {
  if (!path || path.includes('\\') || path.includes('\0'))
    return false
  const normalized = path.replace(/^\/+/, '')
  if (CONTENT_PREFIXES.some(prefix => normalized.startsWith(prefix))) {
    return normalized.endsWith('.md')
  }
  if (IMAGE_PREFIXES.some(prefix => normalized.startsWith(prefix))) {
    return IMAGE_EXT.test(normalized)
  }
  return false
}

/**
 * @param {string} text
 * @returns {string[]} banned IDs found in text
 */
export function findBannedYouTubeIds(text) {
  if (!text)
    return []
  return BANNED_YOUTUBE_IDS.filter(id => text.includes(id))
}

/**
 * Decode common YAML double-quoted scalar escapes (\u / \U / \\ / \").
 * @param {string} value
 * @returns {string} decoded scalar
 */
export function decodeYamlScalar(value) {
  return String(value)
    .replace(/\\U([0-9a-fA-F]{8})/g, (_, hex) => String.fromCodePoint(Number.parseInt(hex, 16)))
    .replace(/\\u([0-9a-fA-F]{4})/g, (_, hex) => String.fromCharCode(Number.parseInt(hex, 16)))
    .replace(/\\(["\\/bfnrt])/g, (_, ch) => {
      const map = {
        '"': '"',
        '\\': '\\',
        '/': '/',
        'b': '\b',
        'f': '\f',
        'n': '\n',
        'r': '\r',
        't': '\t',
      }
      return map[ch] || ch
    })
}

/**
 * Parse a simple YAML-ish frontmatter block from markdown.
 * Only top-level (unindented) keys are kept so nested chapter titles
 * cannot overwrite the root title.
 * @param {string} raw
 * @returns {Record<string, string>} flat string fields from the frontmatter block
 */
export function parseFrontmatter(raw) {
  const match = String(raw || '').match(/^---\r?\n([\s\S]*?)\r?\n---/)
  if (!match)
    return {}
  /** @type {Record<string, string>} */
  const out = {}
  for (const line of match[1].split(/\r?\n/)) {
    // Nested / list items are indented; ignore them for the flat descriptor.
    if (/^\s/.test(line))
      continue
    const colon = line.indexOf(':')
    if (colon <= 0)
      continue
    const key = line.slice(0, colon).trim()
    if (!/^\w+$/.test(key))
      continue
    let value = line.slice(colon + 1).trim()
    if (
      (value.startsWith('"') && value.endsWith('"'))
      || (value.startsWith('\'') && value.endsWith('\''))
    ) {
      value = decodeYamlScalar(value.slice(1, -1))
    }
    out[key] = value
  }
  return out
}

/**
 * @param {string} path
 * @returns {'video' | 'podcast' | null} content kind, or null if not a publish entry
 */
export function contentKind(path) {
  if (path.startsWith('content/videos/') && path.endsWith('.md'))
    return 'video'
  if (path.startsWith('content/podcasts/') && path.endsWith('.md'))
    return 'podcast'
  return null
}

/**
 * Build publish entry descriptors from changed markdown files + contents.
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
    const fm = parseFrontmatter(file.content || '')
    if (kind === 'video') {
      entries.push({
        kind,
        path: file.path,
        slug,
        title: fm.title || slug,
        videoId: (fm.video || '').trim(),
        image: fm.image || '',
        listPath: '/videos',
      })
    }
    else {
      entries.push({
        kind,
        path: file.path,
        slug,
        title: fm.title || slug,
        url: fm.url || '',
        image: fm.image || '',
        listPath: '/podcasts',
      })
    }
  }
  return entries
}

/**
 * Evaluate whether a PR may enter the publish auto-merge loop.
 *
 * @param {{
 *   sameRepo: boolean,
 *   files: { filename: string, status: string, previous_filename?: string }[],
 *   fileContents?: Record<string, string>,
 * }} input
 * @returns {{
 *   eligible: boolean,
 *   reason: string,
 *   files: { path: string, status: string, allowed: boolean }[],
 *   bannedIds: string[],
 *   entries: object[],
 * }} eligibility verdict and parsed publish entries
 */
export function evaluateEligibility(input) {
  const files = (input.files || []).map(f => ({
    path: f.filename,
    status: f.status,
    previous: f.previous_filename,
  }))

  const reviewed = files.map((f) => {
    const statusOk = ALLOWED_STATUSES.has(f.status)
    const pathOk = isAllowedPath(f.path)
    return {
      path: f.path,
      status: f.status,
      allowed: statusOk && pathOk,
      statusOk,
      pathOk,
    }
  })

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

  const disallowed = reviewed.filter(f => !f.allowed)
  if (disallowed.length > 0) {
    const blog = disallowed.some(f => f.path.startsWith('content/blog/'))
    return {
      eligible: false,
      reason: blog
        ? 'Blog posts are never eligible for publish auto-merge. Waits for Debbie.'
        : `Not eligible: files outside the videos/podcasts allowlist, or deletions/renames. Waits for Debbie.`,
      files: reviewed,
      bannedIds: [],
      entries: [],
    }
  }

  const contentFiles = reviewed.filter(f => contentKind(f.path))
  if (contentFiles.length === 0) {
    return {
      eligible: false,
      reason: 'No content/videos or content/podcasts markdown changes. Waits for Debbie.',
      files: reviewed,
      bannedIds: [],
      entries: [],
    }
  }

  const contents = input.fileContents || {}
  /** @type {string[]} */
  const bannedIds = []
  for (const file of contentFiles) {
    const text = contents[file.path]
    if (text == null)
      continue
    for (const id of findBannedYouTubeIds(text)) {
      if (!bannedIds.includes(id))
        bannedIds.push(id)
    }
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

  const entries = buildEntries(
    contentFiles.map(f => ({ path: f.path, content: contents[f.path] || '' })),
  )

  const missingVideoId = entries.find(e => e.kind === 'video' && !e.videoId)
  if (missingVideoId) {
    return {
      eligible: false,
      reason: `Video entry ${missingVideoId.path} is missing a video: YouTube ID. Waits for Debbie.`,
      files: reviewed,
      bannedIds: [],
      entries,
    }
  }

  return {
    eligible: true,
    reason: `Eligible: ${entries.length} publish entr${entries.length === 1 ? 'y' : 'ies'} under videos/podcasts allowlist.`,
    files: reviewed,
    bannedIds: [],
    entries,
  }
}
