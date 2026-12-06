import { expect, test } from './fixtures';

test.describe('CV page', () => {
  test('/cv returns content, PDF download, and footer link; About and Hire me drop Independent title', async ({ page, request }) => {
    const res = await page.goto('/cv');
    expect(res?.status()).toBe(200);

    await expect(page.getByRole('heading', { name: 'CV', level: 1 })).toBeVisible();

    const downloadLink = page.locator('#dl-top').getByRole('link', { name: /Download PDF/i });
    await expect(downloadLink).toBeVisible();
    await expect(downloadLink).toHaveAttribute('href', '/debbie-obrien-cv.pdf');

    const pdfRes = await request.get('/debbie-obrien-cv.pdf');
    expect(pdfRes.status()).toBe(200);
    expect(pdfRes.headers()['content-type'] || '').toMatch(/application\/pdf/i);

    await expect(page.getByRole('contentinfo').getByRole('link', { name: 'CV', exact: true })).toHaveAttribute('href', '/cv');

    await page.goto('/about');
    await expect(page.getByText(/Independent Developer Educator/)).toHaveCount(0);

    await page.goto('/hire-me');
    await expect(page.getByText(/Independent Developer Educator/)).toHaveCount(0);
  });
});
