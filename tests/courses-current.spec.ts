import { expect, test } from './fixtures';

test.describe('Current courses', () => {
  test('lists Playwright and agent courses ahead of the archive', async ({ page }) => {
    await page.goto('/courses');

    await expect(page.getByRole('heading', { name: 'Learn Agent Skills' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Playwright Movies App' })).toBeVisible();
    await expect(page.getByRole('heading', { name: /Let.s Learn MCP/ })).toBeVisible();

    const movies = page.getByRole('article').filter({ hasText: 'Playwright Movies App' });
    await expect(movies).toBeVisible();
    await expect(movies.getByRole('link', { name: 'Playwright Movies App' }).first()).toHaveAttribute(
      'href',
      'https://github.com/debs-obrien/playwright-movies-app'
    );
  });

  test('does not list the dead Jamstack Explorers Nuxt course', async ({ page }) => {
    for (const path of ['/courses', '/courses/tags/nuxt'] as const) {
      await page.goto(path);

      await expect(page.locator('a[href*="explorers.netlify.com"]')).toHaveCount(0);
      await expect(page.getByRole('heading', { name: 'Get Started with Nuxt' })).toHaveCount(0);
    }

    await page.goto('/courses/tags/nuxt');
    await expect(page.getByRole('heading', { name: 'Nuxt Series' })).toBeVisible();
  });
});
