import { expect, test } from './fixtures';

const POSTS = [
  { path: '/blog/creating-video-courses', title: 'Creating Video Courses' },
  { path: '/blog/nuxt-deploying-to-netlify', title: 'Deploying your Nuxt app to Netlify' },
  { path: '/blog/why-i-love-nuxt', title: 'Why I Love Nuxt' },
  { path: '/blog/2021-in-review', title: '2021 - climbing higher and higher' }
] as const;

test.describe('Blog Jamstack Explorers links', () => {
  test('does not link to the dead explorers.netlify.com host', async ({ page, request }) => {
    for (const { path, title } of POSTS) {
      const response = await page.goto(path);
      expect(response?.status(), path).toBe(200);
      await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible();
      await expect(page.locator('a[href*="explorers.netlify.com"]'), path).toHaveCount(0);

      const md = await request.get(`${path}.md`);
      expect(md.status(), `${path}.md`).toBe(200);
      expect(await md.text(), `${path}.md`).not.toContain('explorers.netlify.com');
    }
  });
});
