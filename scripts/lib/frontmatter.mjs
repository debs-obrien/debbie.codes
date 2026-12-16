/**
 * Lightweight YAML frontmatter parser used by the content-index pipeline.
 * Handles scalars, inline lists, quoted strings, and chapter blocks.
 * Not a full YAML parser (see publish-eligibility.mjs for the yaml package).
 */

function parseScalar(raw) {
  const value = String(raw).trim()
  if (value.startsWith('"'))
    return readQuoted(value, '"')
  if (value.startsWith('\''))
    return readQuoted(value, '\'')
  if (value.startsWith('[') && value.endsWith(']'))
    return splitList(value.slice(1, -1))
  if (value === 'true')
    return true
  if (value === 'false')
    return false
  if (value === 'null' || value === '~')
    return null
  if (/^-?\d+(?:\.\d+)?$/.test(value))
    return Number(value)
  return value
}

function readQuoted(value, quote) {
  let out = ''
  for (let i = 1; i < value.length; i++) {
    const ch = value[i]
    if (quote === '\'' && ch === '\'' && value[i + 1] === '\'') {
      out += '\''
      i++
      continue
    }
    if (ch === '\\' && quote === '"') {
      const next = value[++i]
      if (next === 'n') {
        out += '\n'
      }
      else if (next === 't') {
        out += '\t'
      }
      else if (next === 'u' || next === 'U') {
        const size = next === 'u' ? 4 : 8
        const hex = value.slice(i + 1, i + 1 + size)
        if (hex.length === size && /^[0-9a-f]+$/i.test(hex)) {
          out += String.fromCodePoint(Number.parseInt(hex, 16))
          i += size
          continue
        }
        out += next ?? ''
      }
      else {
        out += next ?? ''
      }
      continue
    }
    if (ch === quote)
      return out
    out += ch
  }
  return out
}

function splitList(inner) {
  const items = []
  let buf = ''
  let quote = ''
  for (let i = 0; i < inner.length; i++) {
    const ch = inner[i]
    if (quote) {
      buf += ch
      if (ch === quote && inner[i - 1] !== '\\')
        quote = ''
      continue
    }
    if (ch === '"' || ch === '\'') {
      quote = ch
      buf += ch
      continue
    }
    if (ch === ',') {
      const item = parseScalar(buf)
      if (item !== '')
        items.push(item)
      buf = ''
      continue
    }
    buf += ch
  }
  if (buf.trim()) {
    const item = parseScalar(buf)
    if (item !== '')
      items.push(item)
  }
  return items
}

function parseChapters(lines) {
  const chapters = []
  let current = null
  for (const line of lines) {
    const time = line.trim().match(/^- time: (\S+)$/)
    if (time) {
      const seconds = Number(parseScalar(time[1]))
      current = Number.isFinite(seconds) ? { time: Math.trunc(seconds), title: '' } : null
      if (current)
        chapters.push(current)
      continue
    }
    const title = line.trim().match(/^title: (.*)$/)
    if (title && current)
      current.title = String(parseScalar(title[1])).trim()
  }
  return chapters.filter(chapter => chapter.title)
}

/**
 * @param {string} raw Markdown (or other) text that may start with --- frontmatter ---.
 * @returns {Record<string, unknown>} Parsed frontmatter keys, or {} when absent.
 */
export function parseFrontmatter(raw) {
  const match = raw.match(/^---\r?\n([\s\S]*?)\r?\n---/)
  if (!match)
    return {}
  const lines = match[1].split(/\r?\n/)
  const out = {}
  let i = 0
  while (i < lines.length) {
    const line = lines[i]
    if (!line.trim() || line.trimStart().startsWith('#')) {
      i++
      continue
    }
    const key = line.match(/^(\w+):(.*)$/)
    if (!key) {
      i++
      continue
    }
    const rest = key[2].trim()
    if (rest === '' || rest === '|' || rest === '>') {
      const block = []
      i++
      while (i < lines.length && (lines[i].startsWith(' ') || lines[i].startsWith('\t'))) {
        block.push(lines[i])
        i++
      }
      out[key[1]] = key[1] === 'chapters' ? parseChapters(block) : block.map(entry => entry.trim()).join('\n')
      continue
    }
    out[key[1]] = parseScalar(rest)
    i++
  }
  return out
}
