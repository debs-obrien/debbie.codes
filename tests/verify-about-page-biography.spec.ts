// spec: specs/test-plan.md
// seed: tests/seed.spec.ts

import { expect, test } from './fixtures';

test.describe('About Page Content', () => {
  test('Verify About Page Biography', async ({ page }) => {
    // 1. Navigate to `/about`
    await page.goto('/about');

    // 2. Locate the main heading
    await expect(page.getByRole('heading', { name: 'I\'m Debbie O\'Brien' })).toBeVisible();

    // 3. Read the biography sections
    await expect(page.locator('.prose').getByText(/Independent Developer Educator/)).toHaveCount(0);
    await expect(page.locator('.prose').getByText(/AI agents/)).toBeVisible();
    await expect(page.locator('.prose').getByText(/former Microsoft TPM on Playwright/i)).toBeVisible();
    await expect(page.locator('.prose').getByText(/multi-agent workflows every day/)).toBeVisible();
    await expect(page.getByRole('link', { name: 'YouTube Channel' })).toBeVisible();
  });
});
