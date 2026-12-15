import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import process from 'node:process';
import { expect, test } from './fixtures';

const pdfPath = join(process.cwd(), 'public', 'debbie-obrien-cv.pdf');
/** Optional path to an older PDF used to prove the footer-overlap regression fails before the fix. */
const overlapProbePath = process.env.CV_PDF_OVERLAP_PROBE;

interface TextItem {
  str: string
  transform: number[]
  height: number
  width: number
}

function isFooterItem(str: string) {
  const s = str.trim();
  if (!s) {
    return false;
  }
  // Only the running footer line and page counter, not the H1 name.
  return (
    /^Page \d+ of \d+$/.test(s)
    || /Debbie O'?Brien · CV · Updated(?: \d+)? Dec 2026/.test(s)
  );
}

async function loadPdf(path: string) {
  const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs');
  // Endform stages deps under /tmp and does not follow pdf.js's dynamic
  // import("./pdf.worker.mjs"). Import the worker ourselves and expose it on
  // globalThis so the fake-worker path uses WorkerMessageHandler in-process.
  const pdfjsWorker = await import('pdfjs-dist/legacy/build/pdf.worker.mjs');
  (globalThis as typeof globalThis & { pdfjsWorker?: typeof pdfjsWorker }).pdfjsWorker
    = pdfjsWorker;
  const data = new Uint8Array(readFileSync(path));
  return getDocument({
    data,
    useSystemFonts: true,
    isEvalSupported: false
  }).promise;
}

async function extractPdfText(path: string) {
  const doc = await loadPdf(path);
  const chunks: string[] = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i);
    const content = await page.getTextContent();
    chunks.push(content.items.map(item => ('str' in item ? item.str : '')).join(' '));
  }
  return { pages: doc.numPages, text: chunks.join('\n') };
}

/** PDF.js y grows upward from the page bottom. Footer band top is the highest y of footer glyphs. */
async function assertBodyClearsFooterBand(path: string, gapPt = 10) {
  // 10pt clears the footer hairline + padding above the footer text glyphs.
  const doc = await loadPdf(path);
  const problems: string[] = [];

  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i);
    const content = await page.getTextContent();
    const items = content.items.filter((item): item is TextItem =>
      'str' in item && typeof item.str === 'string' && item.str.trim().length > 0
    );

    const footerItems = items.filter(item => isFooterItem(item.str));
    expect(footerItems.length, `page ${i} should have footer text`).toBeGreaterThan(0);

    const footerTop = Math.max(
      ...footerItems.map(item => item.transform[5] + (item.height || 0))
    );
    const minBodyBaseline = footerTop + gapPt;

    for (const item of items) {
      if (isFooterItem(item.str)) {
        continue;
      }
      const baseline = item.transform[5];
      if (baseline < minBodyBaseline) {
        problems.push(
          `page ${i}: ${JSON.stringify(item.str.slice(0, 80))} baseline y=${baseline.toFixed(2)} sits in/below footer band top ${footerTop.toFixed(2)} (need >= ${minBodyBaseline.toFixed(2)})`
        );
      }
    }
  }

  expect(problems, problems.join('\n')).toEqual([]);
}

test.describe('CV PDF text layer', () => {
  test('committed PDF has 2 pages and extracts whole words', async () => {
    const { pages, text } = await extractPdfText(pdfPath);

    expect(pages).toBe(2);
    expect(text).toMatch(/\bDeveloper\b/);
    expect(text).toMatch(/\bAdvocate\b/);
    expect(text).toContain('github.com');
    expect(text).toContain('SUMMARY');
    expect(text).toContain('Updated Dec 2026');
    expect(text).not.toContain('Updated 6 Dec 2026');
    expect(text).not.toContain('Educat or');
    expect(text).not.toContain('git hub.com');
    expect(text).not.toContain('S UMMAR Y');
  });

  test('body text stays above the footer band on every page', async () => {
    await assertBodyClearsFooterBand(pdfPath);
  });

  test('footer-overlap probe fails on the pre-fix PDF when provided', async () => {
    test.skip(!overlapProbePath, 'Set CV_PDF_OVERLAP_PROBE to prove fail-before on the old PDF');
    await expect(assertBodyClearsFooterBand(overlapProbePath!)).rejects.toThrow(/footer band/);
  });
});
