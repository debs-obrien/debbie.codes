import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import process from 'node:process';
import { expect, test } from './fixtures';

const pdfPath = join(process.cwd(), 'public', 'debbie-obrien-cv.pdf');

async function extractPdfText(path: string) {
  const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const data = new Uint8Array(readFileSync(path));
  const doc = await getDocument({
    data,
    useSystemFonts: true,
    isEvalSupported: false
  }).promise;
  const chunks: string[] = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i);
    const content = await page.getTextContent();
    chunks.push(content.items.map(item => ('str' in item ? item.str : '')).join(' '));
  }
  return { pages: doc.numPages, text: chunks.join('\n') };
}

test.describe('CV PDF text layer', () => {
  test('committed PDF has 2 pages and extracts whole words', async () => {
    const { pages, text } = await extractPdfText(pdfPath);

    expect(pages).toBe(2);
    expect(text).toMatch(/\bDeveloper\b/);
    expect(text).toMatch(/\bTesting\b/);
    expect(text).toContain('github.com');
    expect(text).toContain('SUMMARY');
    expect(text).not.toContain('Educat or');
    expect(text).not.toContain('git hub.com');
    expect(text).not.toContain('S UMMAR Y');
  });
});
