import { expect, test } from './fixtures';

test.describe('CV page', () => {
  test('/cv returns content, PDF download, and footer link; About and Hire me drop Independent title', async ({ page, request }) => {
    const res = await page.goto('/cv');
    expect(res?.status()).toBe(200);

    await expect(page.getByRole('heading', { name: 'CV', level: 1 })).toBeVisible();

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
});
