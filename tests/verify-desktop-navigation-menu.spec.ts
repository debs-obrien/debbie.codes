// spec: specs/test-plan.md
// seed: tests/seed.spec.ts

import { expect, test } from './fixtures';

test.describe('Navigation Functionality', { tag: ['@agent', '@smoke'] }, () => {
  test('Verify Desktop Navigation Menu', async ({ page, isMobile }) => {
    test.skip(isMobile, 'Desktop top bar order only');

    // 1. Navigate to the home page (`/`)
    await page.goto('/');

    // 2. Locate the navigation bar in the header
    const nav = page.getByRole('banner').getByRole('navigation', { name: 'Main' });
    await expect(nav).toBeVisible();

    // 3. Flat order: Videos, Blog, Prompts, Podcasts, About, Hire me.
    // Speaking and Courses stay off the desktop bar.
    await expect(nav).toMatchAriaSnapshot(`
      - navigation "Main":
        - list:
          - listitem:
            - link "Videos":
              - /url: /videos
          - listitem:
            - link "Blog":
              - /url: /blog
          - listitem:
            - link "Prompts":
              - /url: /prompts
          - listitem:
            - link "Podcasts":
              - /url: /podcasts
          - listitem:
            - link "About":
              - /url: /about
        - paragraph:
          - link "Hire me":
            - /url: /hire-me
    `);

    await expect(nav.getByRole('link', { name: 'Speaking' })).toHaveCount(0);
    await expect(nav.getByRole('link', { name: 'Courses' })).toHaveCount(0);

    // Logo/name link navigates back to home
    await expect(page.getByRole('banner').getByRole('link', { name: 'Debbie O\'Brien', exact: true })).toBeVisible();
  });
});
