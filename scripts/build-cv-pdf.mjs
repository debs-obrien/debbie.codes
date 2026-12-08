/**
 * Render cv/cv.html to public/debbie-obrien-cv.pdf via Playwright Chromium.
 * Manual / local only - not wired into site build or CI.
 *
 * Usage: node scripts/build-cv-pdf.mjs
 * Or:    npm run cv:pdf
 *
 * Footer is drawn in a reserved bottom margin (footerTemplate), not as
 * position:absolute content that can collide with body text.
 */
import { mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { chromium } from 'playwright'

const __dirname = dirname(fileURLToPath(import.meta.url))
const root = join(__dirname, '..')
const htmlPath = join(root, 'cv', 'cv.html')
const outPath = join(root, 'public', 'debbie-obrien-cv.pdf')

/** Must match .page height math in cv/cv.css (A4 297mm minus this margin). */
const FOOTER_MARGIN = '20mm'

mkdirSync(dirname(outPath), { recursive: true })

const browser = await chromium.launch({ headless: true })
try {
  const page = await browser.newPage()
  await page.goto(pathToFileURL(htmlPath).href, { waitUntil: 'networkidle' })
  await page.pdf({
    path: outPath,
    format: 'A4',
    printBackground: true,
    displayHeaderFooter: true,
    headerTemplate: '<div></div>',
    footerTemplate: `<div style="width:100%;box-sizing:border-box;padding:2.2mm 20mm 0;margin:0 0 6mm;border-top:0.25mm solid #dedcd8;font-size:9px;line-height:1.2;color:#5a5a5a;font-family:ui-sans-serif,system-ui,sans-serif;display:flex;justify-content:space-between;">
      <span>Debbie O'Brien · CV · Updated Dec 2026</span>
      <span>Page <span class="pageNumber"></span> of <span class="totalPages"></span></span>
    </div>`,
    margin: { top: '0', right: '0', bottom: FOOTER_MARGIN, left: '0' },
  })
  console.log(`Wrote ${outPath}`)
}
finally {
  await browser.close()
}
