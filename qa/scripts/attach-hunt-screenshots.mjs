#!/usr/bin/env node
/**
 * Rewrite candidate bodies into a staging dir with Screenshot sections injected
 * from a publish manifest (raw URLs). Pure filesystem; no network.
 *
 * Usage:
 *   node qa/scripts/attach-hunt-screenshots.mjs \
 *     --dir /tmp/untrusted-bug-candidates \
 *     --manifest /tmp/hunt-shots-published.json \
 *     --out /tmp/candidates-with-shots
 */
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from 'node:fs'
import { join } from 'node:path'
import process from 'node:process'
import { pathToFileURL } from 'node:url'
import { injectScreenshotMarkdown } from './qa-screenshots.mjs'

/**
 * Accept only commit-pinned hunt raw URLs for this repo.
 * Shape: https://raw.githubusercontent.com/<owner>/<repo>/<sha>/hunt/...
 * @param {string} url
 * @param {{ repository?: string }} [opts]
 */
export function isAllowedHuntScreenshotUrl(url = '', opts = {}) {
  const raw = String(url || '').trim()
  if (!raw.startsWith('https://raw.githubusercontent.com/'))
    return false
  if (raw.includes('..'))
    return false
  const repo = String(opts.repository || process.env.GITHUB_REPOSITORY || '').trim()
  if (!repo.includes('/'))
    return /^https:\/\/raw\.githubusercontent\.com\/[^/]+\/[^/]+\/[0-9a-f]{7,64}\/hunt\//i.test(raw)
  const [owner, name] = repo.split('/')
  const prefix = `https://raw.githubusercontent.com/${owner}/${name}/`
  if (!raw.startsWith(prefix))
    return false
  const rest = raw.slice(prefix.length)
  // <sha>/hunt/<...>
  return /^[0-9a-f]{7,64}\/hunt\//i.test(rest)
}

function parseArgs(argv) {
  const out = { dir: '', manifest: '', outDir: '', help: false }
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (a === '--help' || a === '-h')
      out.help = true
    else if (a === '--dir')
      out.dir = argv[++i] || ''
    else if (a === '--manifest')
      out.manifest = argv[++i] || ''
    else if (a === '--out')
      out.outDir = argv[++i] || ''
  }
  return out
}

/**
 * Build a map candidate filename -> raw image URL from publish output.
 * @param {object} published
 * @param {object} prepareManifest
 */
export function mapCandidateScreenshotUrls(published = {}, prepareManifest = {}, opts = {}) {
  /** @type {Record<string, string>} */
  const byBasename = {}
  for (const f of published.files || []) {
    if (f && f.basename && f.rawUrl && isAllowedHuntScreenshotUrl(f.rawUrl, opts))
      byBasename[f.basename] = f.rawUrl
  }
  /** @type {Record<string, string>} */
  const out = {}
  const shots = Array.isArray(prepareManifest.shots) ? prepareManifest.shots : []
  for (const shot of shots) {
    if (!shot || typeof shot !== 'object')
      continue
    const candidate = String(shot.candidate || '')
    const basename = String(shot.basename || '')
    const url = byBasename[basename]
    if (url && candidate)
      out[candidate] = url
  }
  return out
}

/**
 * @param {{ dir: string, outDir: string, urlByCandidate: Record<string, string> }} opts
 */
export function attachHuntScreenshots(opts) {
  const { dir, outDir, urlByCandidate } = opts
  mkdirSync(outDir, { recursive: true })
  if (!existsSync(dir)) {
    return { ok: true, attached: 0, copied: 0 }
  }
  const files = readdirSync(dir)
  let attached = 0
  let copied = 0
  for (const name of files) {
    const src = join(dir, name)
    const dest = join(outDir, name)
    if (!name.endsWith('.md')) {
      // Do not copy arbitrary binaries into the filing staging dir.
      continue
    }
    if (name.toLowerCase() === 'readme.md') {
      copyFileSync(src, dest)
      copied++
      continue
    }
    let body = readFileSync(src, 'utf8')
    const imageUrl = urlByCandidate[name]
    if (imageUrl) {
      body = injectScreenshotMarkdown(body, imageUrl, { alt: 'Production screenshot' })
      attached++
    }
    writeFileSync(dest, body, 'utf8')
    copied++
  }
  return { ok: true, attached, copied }
}

function main() {
  const args = parseArgs(process.argv.slice(2))
  if (args.help || !args.dir || !args.outDir) {
    console.error('Usage: node qa/scripts/attach-hunt-screenshots.mjs --dir DIR --out OUT [--manifest published.json]')
    process.exit(args.help ? 0 : 2)
  }
  /** @type {Record<string, string>} */
  let urlByCandidate = {}
  let manifestOk = true
  const mapOpts = { repository: process.env.GITHUB_REPOSITORY || '' }
  if (args.manifest && existsSync(args.manifest)) {
    try {
      const published = JSON.parse(readFileSync(args.manifest, 'utf8'))
      // Manifest may be the combined prepare+publish shape:
      // { prepare: {...}, published: {...} } or flat with shots + files.
      if (published.prepare && published.published) {
        urlByCandidate = mapCandidateScreenshotUrls(
          published.published,
          published.prepare,
          mapOpts,
        )
      }
      else if (published.shots && published.files) {
        urlByCandidate = mapCandidateScreenshotUrls(published, published, mapOpts)
      }
      else if (published.urls && typeof published.urls === 'object') {
        /** @type {Record<string, string>} */
        const filtered = {}
        for (const [k, v] of Object.entries(published.urls)) {
          if (isAllowedHuntScreenshotUrl(String(v || ''), mapOpts))
            filtered[k] = String(v)
        }
        urlByCandidate = filtered
      }
    }
    catch {
      // Corrupt manifest must not block filing; stage bodies without shots.
      manifestOk = false
      urlByCandidate = {}
    }
  }
  const result = attachHuntScreenshots({
    dir: args.dir,
    outDir: args.outDir,
    urlByCandidate,
  })
  console.log(JSON.stringify({
    ...result,
    mapped: Object.keys(urlByCandidate).length,
    manifestOk,
  }))
}

const isDirectRun = process.argv[1]
  && import.meta.url === pathToFileURL(process.argv[1]).href
if (isDirectRun)
  main()
