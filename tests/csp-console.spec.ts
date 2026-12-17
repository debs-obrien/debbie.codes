import { expect, test } from './fixtures';

const KEY_PAGES = [
  '/',
  '/videos',
  '/blog',
  '/blog/testing-color-mode',
  '/prompts',
  '/podcasts',
  '/coffee-with-debbie',
  '/about',
  '/hire-me',
  '/press'
] as const;

test.describe('CSP console hygiene', () => {
  for (const path of KEY_PAGES) {
    test(`no CSP violations on ${path}`, async ({ page }) => {
      const cspErrors: string[] = [];
      page.on('console', (msg) => {
        if (msg.type() !== 'error')
          return;
        const text = msg.text();
        if (/content security policy|csp|refused to/i.test(text))
          cspErrors.push(text);
      });
      page.on('pageerror', (err) => {
        if (/content security policy|csp/i.test(err.message))
          cspErrors.push(err.message);
      });

      const response = await page.goto(path, { waitUntil: 'domcontentloaded' });
      expect(response?.ok(), `${path} should load`).toBeTruthy();
      // Let hydration / color-mode settle without waiting on long-poll beacons.
      await page.waitForLoadState('load');
      await expect(page.locator('body')).toBeVisible();

      expect(cspErrors, `CSP console errors on ${path}:\n${cspErrors.join('\n')}`).toEqual([]);
    });
  }
});
