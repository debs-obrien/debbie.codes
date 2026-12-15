import {
  cvJobTitles,
  cvProfile,
  cvSectionHeadings,
  cvSummary
} from '../utils/cv-content';
import { expect, test } from './fixtures';

test.describe('CV page', () => {
  test('/cv returns content, PDF download, and footer link; About and Hire me drop Independent title', async ({ page, request }) => {
    const res = await page.goto('/cv');
    expect(res?.status()).toBe(200);

    await expect(page.getByRole('heading', { name: 'CV', level: 1 })).toBeVisible();
    await expect(page.locator('link[rel="alternate"][type="text/markdown"]')).toHaveAttribute(
      'href',
      '/cv.md'
    );

    const downloadLinks = page.getByRole('link', { name: /Download PDF/i });
    await expect(downloadLinks).toHaveCount(2);
    for (const link of await downloadLinks.all()) {
      await expect(link).toHaveAttribute('href', '/debbie-obrien-cv.pdf');
      await expect(link).toHaveAttribute('download', 'debbie-obrien-cv.pdf');
    }

    const pdfRes = await request.get('/debbie-obrien-cv.pdf');
    expect(pdfRes.status()).toBe(200);
    expect(pdfRes.headers()['content-type'] || '').toMatch(/application\/pdf/i);

    await expect(page.getByRole('contentinfo').getByRole('link', { name: 'CV', exact: true })).toHaveAttribute('href', '/cv');

    const experience = page.locator('section[aria-labelledby="h-exp"]');
    await expect(experience.getByRole('heading', { name: /^Developer Educator/i })).toHaveCount(0);
    await expect(page.getByRole('heading', { name: 'Recent projects', level: 2 })).toBeVisible();

    await page.goto('/about');
    await expect(page.getByText(/Independent Developer Educator/)).toHaveCount(0);

    await page.goto('/hire-me');
    await expect(page.getByText(/Independent Developer Educator/)).toHaveCount(0);
  });

  test('/cv.md returns markdown with headline and Anthropic awards', async ({ request }) => {
    const response = await request.get('/cv.md');
    expect(response.status()).toBe(200);
    const contentType = response.headers()['content-type'] || '';
    expect(
      /text\/markdown|text\/plain/i.test(contentType),
      `unexpected content-type for /cv.md: ${contentType}`
    ).toBeTruthy();
    const body = await response.text();
    expect(body).toContain(cvProfile.headline);
    expect(body).toContain('Anthropic certificates, March 2026');
    expect(body).toContain('## Summary');
    expect(body).toContain('## Experience');
  });

  test('/cv.md and /cv agree on headline, summary, headings, and job titles', async ({ page, request }) => {
    const mdResponse = await request.get('/cv.md');
    expect(mdResponse.status()).toBe(200);
    const md = await mdResponse.text();

    await page.goto('/cv');
    const pageText = await page.locator('[data-testid="cv-page"]').textContent() || '';

    expect(md).toContain(cvProfile.headline);
    expect(pageText).toContain(cvProfile.headline);

    expect(md).toContain(cvSummary.lead);
    expect(pageText).toContain(cvSummary.lead);

    for (const heading of cvSectionHeadings) {
      expect(md, `markdown missing heading: ${heading}`).toContain(`## ${heading}`);
      expect(pageText, `page missing heading: ${heading}`).toContain(heading);
    }

    for (const title of cvJobTitles()) {
      expect(md, `markdown missing job title: ${title}`).toContain(title);
      expect(pageText, `page missing job title: ${title}`).toContain(title);
    }
  });
});
