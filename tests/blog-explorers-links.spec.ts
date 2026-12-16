import { expect, test } from './fixtures';

const POSTS = [
  '/blog/creating-video-courses',
  '/blog/nuxt-deploying-to-netlify',
  '/blog/why-i-love-nuxt',
  '/blog/2021-in-review'
] as const;

test.describe('Blog Jamstack Explorers links', () => {
  test('does not link to the dead explorers.netlify.com host', async ({ page }) => {
    for (const path of POSTS) {
      await page.goto(path);
      await expect(page.locator('a[href*="explorers.netlify.com"]'), path).toHaveCount(0);
    }
  });
});
