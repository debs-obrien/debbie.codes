import { expect, test } from './fixtures';

test.beforeEach(async ({ page }) => {
  await page.goto('/');
});

test('logo links to home page', async ({ page }) => {
  await page.getByRole('banner').getByRole('link', { name: 'Debbie O\'Brien', exact: true }).click();
  await expect(page).toHaveURL(/\/$/);
});

test.describe('navigation', () => {
  test(`header nav links to correct pages`, async ({ page, isMobile }) => {
    const hamburgerMenu = page.getByRole('button', { name: 'open menu' });
    const nav = page.getByRole('navigation', { name: 'Main' });

    async function openIfMobile() {
      if (isMobile) {
        await hamburgerMenu.click();
      }
    }

    await openIfMobile();
    await nav.getByRole('link', { name: 'videos' }).click();
    await expect(page).toHaveURL(/\/videos\/?$/);

    await openIfMobile();
    await nav.getByRole('link', { name: 'blog' }).click();
    await expect(page).toHaveURL(/\/blog\/?$/);

    await openIfMobile();
    await nav.getByRole('link', { name: 'prompts' }).click();
    await expect(page).toHaveURL(/\/prompts\/?$/);

    await openIfMobile();
    await nav.getByRole('link', { name: 'podcasts' }).click();
    await expect(page).toHaveURL(/\/podcasts\/?$/);

    await openIfMobile();
    await nav.getByRole('link', { name: 'about' }).click();
    await expect(page).toHaveURL(/\/about\/?$/);

    // Speaking and Courses are mobile-only (Talks and courses group).
    if (isMobile) {
      await openIfMobile();
      await nav.getByRole('link', { name: 'speaking' }).click();
      await expect(page).toHaveURL(/\/speaking\/?$/);

      await openIfMobile();
      await nav.getByRole('link', { name: 'courses' }).click();
      await expect(page).toHaveURL(/\/courses\/?$/);
    }

    await openIfMobile();
    await nav.getByRole('link', { name: 'hire me' }).click();
    await expect(page).toHaveURL(/\/hire-me\/?$/);
  });

  test(`footer nav links to correct pages`, async ({ page, isMobile }) => {
    test.skip(isMobile, 'Still working on it');
    await page.getByRole('contentinfo').getByRole('link', { name: 'about' }).click();
    await expect(page).toHaveURL(/\/about\/?$/);

    await page.getByRole('contentinfo').getByRole('link', { name: 'speaking' }).click();
    await expect(page).toHaveURL(/\/speaking\/?$/);

    await page.getByRole('contentinfo').getByRole('link', { name: 'videos' }).click();
    await expect(page).toHaveURL(/\/videos\/?$/);

    await page.getByRole('contentinfo').getByRole('link', { name: 'podcasts' }).click();
    await expect(page).toHaveURL(/\/podcasts\/?$/);

    await page.getByRole('contentinfo').getByRole('link', { name: 'courses' }).click();
    await expect(page).toHaveURL(/\/courses\/?$/);

    await page.getByRole('contentinfo').getByRole('link', { name: 'blog' }).click();
    await expect(page).toHaveURL(/\/blog\/?$/);

    await page.getByRole('contentinfo').getByRole('link', { name: 'hire me' }).click();
    await expect(page).toHaveURL(/\/hire-me\/?$/);
  });
});
