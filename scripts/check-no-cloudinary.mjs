#!/usr/bin/env node
/**
 * Fail if app code still references Cloudinary delivery on the Netlify path.
 * Map / press-download helpers are allowlisted (Cloudinary attachment URLs only).
 * Usage: node scripts/check-no-cloudinary.mjs
 */
import { readFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import process from 'node:process'
import { fileURLToPath } from 'node:url'
import { walk } from './lib/fs-walk.mjs'

const root = fileURLToPath(new URL('..', import.meta.url))
const roots = ['components', 'pages', 'utils', 'server', 'composables', 'plugins', 'providers']
const files = ['nuxt.config.ts', 'netlify.toml', 'content.config.ts', 'app.vue']

/** Map / press-download helpers may mention Cloudinary intentionally. */
const ALLOW = new Set([
  'utils/cloudinary-assets.ts',
  'utils/cloudinary-public-ids.json',
  'utils/og-image.ts',
  'utils/og-image-netlify-delivery.ts',
  'nuxt.config.ts',
  'scripts/generate-cloudinary-map.mjs',
  'scripts/verify-cloudinary-assets.mjs',
])

const errors = []
const scan = [
  ...roots.flatMap(d => walk(join(root, d), { missingOk: true })),
  ...files.map(f => join(root, f)),
].filter(f => /\.(?:vue|ts|js|mjs|toml)$/.test(f))

/**
 * Strip Content-Security-Policy declarations so allowlisting
 * https://res.cloudinary.com in CSP is not treated as Cloudinary delivery.
 * @param {string} text
 */
function withoutCspDeclarations(text) {
  return text
    // TOML / plain: Content-Security-Policy = "..."
    .replace(/Content-Security-Policy\s*=\s*"(?:\\.|[^"\\])*"/gi, '')
    .replace(/Content-Security-Policy\s*=\s*'(?:\\.|[^'\\])*'/gi, '')
    // JS object: 'Content-Security-Policy': '...'
    .replace(/['"]Content-Security-Policy['"]\s*:\s*['"`](?:\\.|[^'"`\\])*['"`]/gi, '')
}

for (const file of scan) {
  const rel = relative(root, file)
  if (ALLOW.has(rel) || rel.startsWith('scripts/cloudinary/'))
    continue
  const text = withoutCspDeclarations(readFileSync(file, 'utf8'))
  if (/res\.cloudinary\.com/i.test(text))
    errors.push(`${rel}: res.cloudinary.com`)
  if (/provider\s*[:=]\s*['"]cloudinary['"]/i.test(text))
    errors.push(`${rel}: provider cloudinary`)
  if (/image:\s*\{[^}]*cloudinary\s*:/.test(text) || /cloudinary:\s*\{[^}]*baseURL/.test(text))
    errors.push(`${rel}: image.cloudinary config`)
}

if (errors.length) {
  console.error(`Cloudinary check failed:\n${errors.map(e => `  - ${e}`).join('\n')}`)
  process.exit(1)
}
console.log(`No unexpected Cloudinary refs in app code (${scan.length} files scanned).`)
