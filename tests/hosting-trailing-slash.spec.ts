import process from 'node:process';
import { expect, test } from './fixtures';

const externalBaseURL = (process.env.PLAYWRIGHT_TEST_BASE_URL || process.env.BASE_URL)?.trim();

// Netlify Pretty URLs and the Vercel trailing-slash patch both strip listing
// trailing slashes with a permanent redirect. Covered only on an external
// host (deploy preview / production); local Nuxt does not apply them.
test.describe('Hosting trailing-slash redirects', () => {
  test('listing paths with a trailing slash permanently redirect to the slashless path', async ({ request }) => {
    test.skip(!externalBaseURL, 'Trailing-slash redirects only apply on static hosting (deploy preview)');

    for (const path of ['/blog/', '/videos/', '/podcasts/']) {
      const slashless = path.replace(/\/$/, '');
      const redirected = await request.get(path, { maxRedirects: 0 });
      expect([301, 308], path).toContain(redirected.status());

      const location = redirected.headers().location;
      expect(location, path).toBeTruthy();
      // Compare the unmodified pathname so a self-redirect like /blog/ → /blog/
      // fails instead of being normalized away before the assertion.
      const locationPath = new URL(location!, externalBaseURL).pathname;
      expect(locationPath, path).toBe(slashless);

      const finalRes = await request.get(slashless, { maxRedirects: 0 });
      expect(finalRes.status(), slashless).toBe(200);
    }
  });
});
