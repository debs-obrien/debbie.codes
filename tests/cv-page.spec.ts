import {
  cvAwards,
  cvEducation,
  cvExpectedPlainStrings,
  cvExperience,
  cvProfile,
  cvRecentProjects,
  cvSkills,
  cvSummary,
  cvTalks
} from '../utils/cv-content';
import { expect, test } from './fixtures';

function normalizeWhitespace(text: string) {
  return text.replace(/\s+/g, ' ').trim();
}

/** Strip markdown link/emphasis markup so /cv.md can be compared as plain text. */
function stripMarkdownMarkup(text: string) {
  return text
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1');
}

const anthropicAward = cvAwards.find(award => award.includes('Anthropic certificates'))!;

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
      /text\/markdown/i.test(contentType),
      `unexpected content-type for /cv.md: ${contentType}`
    ).toBeTruthy();
    const body = await response.text();
    expect(body).toContain(cvProfile.headline);
    expect(body).toContain(anthropicAward);
    expect(body).toContain('## Summary');
    expect(body).toContain('## Experience');
    expect(body).toContain('https://debbie.codes/debbie-obrien-cv.pdf');
  });

  test('/cv.md and /cv agree on shared CV content from cv-content', async ({ page, request }) => {
    expect(cvExperience.length, 'roles must be non-empty').toBeGreaterThan(0);
    expect(
      cvExperience.every(role => role.bullets.length > 0),
      'every role must have bullets'
    ).toBeTruthy();
    expect(cvRecentProjects.length, 'projects must be non-empty').toBeGreaterThan(0);
    expect(cvTalks.length, 'talks must be non-empty').toBeGreaterThan(0);
    expect(cvSkills.length, 'skills must be non-empty').toBeGreaterThan(0);
    expect(cvAwards.length, 'awards must be non-empty').toBeGreaterThan(0);
    expect(cvEducation.school.length, 'education must be present').toBeGreaterThan(0);

    const expected = cvExpectedPlainStrings();
    expect(expected.length, 'expected CV strings must be non-empty').toBeGreaterThan(0);

    const mdResponse = await request.get('/cv.md');
    expect(mdResponse.status()).toBe(200);
    const mdNorm = normalizeWhitespace(stripMarkdownMarkup(await mdResponse.text()));

    await page.goto('/cv');
    const pageNorm = normalizeWhitespace(
      await page.locator('[data-testid="cv-page"]').textContent() || ''
    );

    for (const raw of expected) {
      const needle = normalizeWhitespace(raw);
      expect(mdNorm, `markdown missing: ${needle.slice(0, 80)}`).toContain(needle);
      expect(pageNorm, `page missing: ${needle.slice(0, 80)}`).toContain(needle);
    }

    expect(mdNorm).toContain(normalizeWhitespace(cvSummary.lookingFor));
    expect(pageNorm).toContain(normalizeWhitespace(cvSummary.lookingFor));
  });
});
