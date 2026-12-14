import { cloudinaryImageUrl } from '../utils/cloudinary-assets';
import { expect, test } from './fixtures';

const BIO_TEST_IDS = [
  'bio-third-short',
  'bio-third-medium',
  'bio-emcee'
] as const;

const HEADSHOT_DOWNLOAD = cloudinaryImageUrl(
  '/images/debbie-thumb.webp',
  'fl_attachment:debbie-obrien-headshot'
);

const SHORT_BIO = 'Debbie O\'Brien is a Developer Educator based in Palma de Mallorca, Spain. She teaches developers to build with AI agents, MCP and Playwright, and she builds it herself first. She is a former Microsoft Principal Technical Program Manager on Playwright, where she led developer education and community, and has spoken at conferences since 2018 in more than 15 countries.';

test.describe('Press page', () => {
  test('Download href sends Content-Disposition attachment', async ({ request }) => {
    const res = await request.get(HEADSHOT_DOWNLOAD);
    expect(res.ok(), `expected 200 for headshot download, got ${res.status()}`).toBeTruthy();
    const disposition = res.headers()['content-disposition'] || '';
    expect(disposition).toMatch(/attachment/i);
    expect(disposition).toMatch(/filename=["']?debbie-obrien-headshot\.jpg["']?/i);
  });

  test('Copy short bio writes the shown text to the clipboard', async ({ page, browserName, context, baseURL }) => {
    test.skip(browserName !== 'chromium', 'clipboard permissions are reliable on Chromium');
    await context.grantPermissions(
      ['clipboard-read', 'clipboard-write'],
      { origin: baseURL || 'http://127.0.0.1:8000' }
    );

    await page.goto('/press');
    const block = page.getByTestId('bio-third-short');
    const copyBtn = block.getByRole('button', { name: 'Copy short bio' });
    await expect(copyBtn).toBeVisible();

    await expect(async () => {
      await copyBtn.click();
      await expect(copyBtn).toHaveText(/Copied/, { timeout: 2000 });
    }).toPass({ timeout: 15000 });

    const clipboard = await page.evaluate(() => navigator.clipboard.readText());
    expect(clipboard).toBe(SHORT_BIO);
  });

  test('loads with bios, copy buttons, headshot, footer link, and no nav Press', async ({ page, request }) => {
    const res = await page.goto('/press');
    expect(res?.status()).toBe(200);

    await expect(page.getByRole('heading', { name: 'Press kit', level: 1 })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Details', level: 2 })).toHaveCount(0);

    for (const id of BIO_TEST_IDS)
      await expect(page.getByTestId(id)).toBeVisible();

    await expect(page.getByTestId('bio-first-short')).toHaveCount(0);
    await expect(page.getByTestId('bio-first-medium')).toHaveCount(0);
    await expect(page.getByRole('heading', { name: /first-person/i })).toHaveCount(0);

    await expect(page.getByRole('button', { name: /Copy .+ bio|Copy emcee introduction/i })).toHaveCount(3);

    const headshot = page.getByTestId('press-headshot');
    await expect(headshot).toBeVisible();
    await expect(headshot).toHaveAttribute('alt', 'Debbie O\'Brien headshot');
    await headshot.scrollIntoViewIfNeeded();
    await expect(headshot).toHaveJSProperty('complete', true);
    await expect(headshot).not.toHaveJSProperty('naturalWidth', 0);

    await expect(page.getByTestId('press-headshot-download')).toHaveAttribute('href', HEADSHOT_DOWNLOAD);
    expect(HEADSHOT_DOWNLOAD).toMatch(/fl_attachment:debbie-obrien-headshot/);
    expect(HEADSHOT_DOWNLOAD).not.toMatch(/[wh]_\d+/);
    expect(HEADSHOT_DOWNLOAD).toMatch(/debbie\.codes\/debbie-thumb_clt00n/);
    await expect(page.getByTestId('press-headshot-download')).toHaveText('Download');

    const pageText = await page.locator('main').evaluate((el) => {
      // eslint-disable-next-line unicorn/prefer-dom-node-text-content -- ban check must use visible text
      return (el as HTMLElement).innerText;
    });
    expect(pageText, 'page must not contain Independent').not.toMatch(/independent/i);
    expect(pageText, 'page must not contain an @ email address').not.toMatch(/\S+@\S+/);

    await expect(page.locator('main a[href^="mailto:"]')).toHaveCount(0);
    await expect(page.locator('main a[href="/contact"]')).toHaveCount(1);
    await expect(page.locator('main').getByRole('link', { name: 'contact page' })).toHaveAttribute('href', '/contact');

    const footer = page.getByRole('contentinfo');
    await expect(footer.getByRole('link', { name: 'Press' })).toHaveAttribute('href', '/press');

    await page.setViewportSize({ width: 1280, height: 720 });
    await page.goto('/');
    const desktopNav = page.getByRole('navigation').filter({ has: page.getByRole('link', { name: 'Hire me' }) });
    await expect(desktopNav.getByRole('link', { name: 'Press' })).toHaveCount(0);

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');
    const openMenu = page.getByRole('button', { name: 'Open menu' });
    const mobileMenu = page.getByRole('dialog', { name: 'Menu' });
    await expect(async () => {
      if (!(await mobileMenu.isVisible().catch(() => false)))
        await openMenu.click();
      await expect(mobileMenu).toBeVisible({ timeout: 2000 });
    }).toPass({ timeout: 15000 });
    await expect(mobileMenu.getByRole('navigation').getByRole('link', { name: 'Press' })).toHaveCount(0);

    const sitemap = await request.get('/sitemap.xml');
    expect(sitemap.ok()).toBeTruthy();
    expect(await sitemap.text()).toContain('/press');
  });
});
