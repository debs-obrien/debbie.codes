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

/**
 * Reserved for footerTemplate. .page height in cv/cv.css is slightly taller
 * (285mm) so Chromium scrollHeight clears the overflow guard; empty bottom
 * space is clipped by this margin and does not hold body text.
 */
const FOOTER_MARGIN = '20mm'

mkdirSync(dirname(outPath), { recursive: true })

const browser = await chromium.launch({ headless: true })
try {
  const page = await browser.newPage()
  await page.goto(pathToFileURL(htmlPath).href, { waitUntil: 'networkidle' })

  // .page uses overflow:hidden; fail the build if content would be clipped.
  const overflows = await page.evaluate(() =>
    [...document.querySelectorAll('.page')].map((el, index) => {
      const overflowPx = el.scrollHeight - el.clientHeight
      return { index, overflowPx, scrollHeight: el.scrollHeight, clientHeight: el.clientHeight }
    }),
  )
  for (const { index, overflowPx, scrollHeight, clientHeight } of overflows) {
    if (scrollHeight > clientHeight + 1) {
      throw new Error(
        `CV .page[${index}] overflows by ${overflowPx}px (scrollHeight ${scrollHeight} > clientHeight ${clientHeight} + 1)`,
      )
    }
  }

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
