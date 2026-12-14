import { expect, test } from './fixtures';

test.describe('404 Error Page', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/non-existent-page');
  });

  // Behaviour regression: unknown route must 404 with themed chrome (title,
  // main landmark, flat-nav recovery links). Would fail on homepage title,
  // missing <main>, or stale Blog/Videos-only helpful links.
  test('unknown route has themed title, main landmark, and flat-nav recovery links', async ({ page, request }) => {
    const path = '/non-existent-page-behaviour-check';
    const res = await request.get(path);
    expect(res.status(), 'unknown routes should return HTTP 404').toBe(404);

    await page.goto(path);
    await expect(page).toHaveTitle('Page not found · Debbie Codes');
    await expect(page.getByRole('main')).toBeVisible();

    const helpful = page.getByRole('navigation', { name: 'Helpful links' });
    await expect(helpful.getByRole('link')).toHaveText([
      'Videos',
      'Blog',
      'Prompts',
      'Podcasts',
      'About'
    ]);
    await expect(helpful.getByRole('link', { name: 'Videos' })).toHaveAttribute('href', '/videos');
    await expect(helpful.getByRole('link', { name: 'Blog' })).toHaveAttribute('href', '/blog');
    await expect(helpful.getByRole('link', { name: 'Prompts' })).toHaveAttribute('href', '/prompts');
    await expect(helpful.getByRole('link', { name: 'Podcasts' })).toHaveAttribute('href', '/podcasts');
    await expect(helpful.getByRole('link', { name: 'About' })).toHaveAttribute('href', '/about');
  });

  test('displays proper 404 page for non-existent routes', async ({ page }) => {
    await expect(page).toHaveTitle('Page not found · Debbie Codes');
    await expect(page.getByRole('main')).toBeVisible();

    await expect(page.getByRole('main')).toMatchAriaSnapshot(`
      - heading "Ooops looks like that page doesn't exist" [level=1]
      - paragraph: Sorry about that. No idea what went wrong but hey, nobody's perfect. Let's take you somewhere that actually exists.
      - link "Take me there!":
        - /url: /
      - navigation "Helpful links":
        - link "Videos":
          - /url: /videos
        - link "Blog":
          - /url: /blog
        - link "Prompts":
          - /url: /prompts
        - link "Podcasts":
          - /url: /podcasts
        - link "About":
          - /url: /about
      - img "broken connection"
    `);
  });

  test('unknown route returns HTTP 404 status (not 200)', async ({ request }) => {
    const res = await request.get('/non-existent-page-http-status-check');
    expect(res.status(), 'unknown routes should return HTTP 404').toBe(404);
  });

  test('404 page maintains header and footer navigation', async ({ page, isMobile }) => {
    test.skip(isMobile, 'Desktop header snapshot; mobile uses the dialog menu');

    await expect(page.getByRole('banner').getByRole('navigation', { name: 'Main' })).toMatchAriaSnapshot(`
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

    await expect(page.getByRole('contentinfo').getByRole('list').first()).toMatchAriaSnapshot(`
      - list:
        - listitem:
          - link "About":
            - /url: /about
        - listitem:
          - link "Speaking":
            - /url: /speaking
        - listitem:
          - link "Videos":
            - /url: /videos
        - listitem:
          - link "Podcasts":
            - /url: /podcasts
        - listitem:
          - link "Courses":
            - /url: /courses
        - listitem:
          - link "Blog":
            - /url: /blog
        - listitem:
          - link "Prompts":
            - /url: /prompts
        - listitem:
          - link "Hire me":
            - /url: /hire-me
        - listitem:
          - link "CV":
            - /url: /cv
    `);
  });
});

// Separate describe: must not share beforeEach(/non-existent-page) navigation.
test.describe('Unknown blog tag hydration', () => {
  // Unknown tags are not prerendered: static hosts serve 404.html, then the SPA
  // hydrates the themed tag listing (live parity). Never Nuxt's default error UI.
  test('unknown blog tag hydrates themed listing with site header', async ({ page, request }) => {
    const path = '/blog/tags/zzz-none';
    const res = await request.get(path);
    // Static hosts (Netlify/Vercel) → 404; local nuxt dev may SSR 200. Either way
    // the hydrated document must keep site chrome, not Nuxt's default error page.
    expect([200, 404]).toContain(res.status());

    await page.goto(path);
    await expect(page).not.toHaveTitle(/404 - Page Not Found\s*\|\s*Nuxt/i);
    await expect(
      page.getByRole('banner').getByRole('link', { name: 'Debbie O\'Brien', exact: true })
    ).toBeVisible();
    await expect(page.getByText(/No articles found tagged with/i)).toBeVisible();
  });
});
