/**
 * Render cv/cv.html to public/debbie-obrien-cv.pdf via Playwright Chromium.
 * Manual / local only — not wired into site build or CI.
 *
 * Usage: node scripts/build-cv-pdf.mjs
 * Or:    npm run cv:pdf
 */
import { mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { chromium } from 'playwright'

const __dirname = dirname(fileURLToPath(import.meta.url))
const root = join(__dirname, '..')
const htmlPath = join(root, 'cv', 'cv.html')
const outPath = join(root, 'public', 'debbie-obrien-cv.pdf')

mkdirSync(dirname(outPath), { recursive: true })

const browser = await chromium.launch({ headless: true })
try {
  const page = await browser.newPage()
  await page.goto(pathToFileURL(htmlPath).href, { waitUntil: 'networkidle' })
  await page.pdf({
    path: outPath,
    format: 'A4',
    printBackground: true,
    margin: { top: '0', right: '0', bottom: '0', left: '0' },
  })
  console.log(`Wrote ${outPath}`)
}
finally {
  await browser.close()
}
