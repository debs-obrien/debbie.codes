import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from './fixtures';

const CHIP_COUNTS: Record<string, number> = {
  Team: 5,
  Setup: 4,
  Inbox: 3,
  Usage: 3,
  Content: 2
};

const FEATURED_SLUG = 'chief-of-staff-setup';
const QUOTED_URL = 'https://x.com/elonmusk/status/2088149393731981516';

function readPromptFromYml(slug: string): string {
  const raw = readFileSync(join(process.cwd(), 'content/prompts', `${slug}.yml`), 'utf8');
  const match = raw.match(/^prompt:\s*"((?:\\.|[^"\\])*)"/m);
  const value = match?.[1];
  if (!value)
    throw new Error(`Could not read prompt from ${slug}.yml`);
  return value.replace(/\\"/g, '"');
}

test.describe('Prompts page', () => {
  test('renders the H1 and all 12 prompt cards', async ({ page }) => {
    await page.goto('/prompts');

    await expect(page.getByRole('heading', { level: 1, name: 'Prompts' })).toBeVisible();
    await expect(page.getByRole('article')).toHaveCount(12);
    await expect(page.getByText(/Ask Alexa about tomorrow/i)).toHaveCount(0);
  });

  test('featured card is chief of staff with Quoted Elon link', async ({ page }) => {
    await page.goto('/prompts');

    const featured = page.locator('article[data-slug="chief-of-staff-setup"]');
    await expect(featured).toBeVisible();
    await expect(featured.getByRole('heading', { level: 2, name: 'Set up a chief of staff and bot team' })).toBeVisible();
    await expect(featured.getByText('Most popular')).toBeVisible();
    await expect(featured.getByText('4.2M views on X')).toBeVisible();

    const quoted = featured.getByRole('link', { name: /Quoted by Elon Musk/i });
    await expect(quoted).toHaveAttribute('href', QUOTED_URL);
    await expect(quoted).toHaveAttribute('target', '_blank');
  });

  test('each chip filters to the expected count from the data', async ({ page }) => {
    await page.goto('/prompts');
    const chips = page.getByRole('navigation', { name: 'Filter prompts by tag' });

    for (const [label, count] of Object.entries(CHIP_COUNTS)) {
      const chip = chips.getByRole('button', { name: new RegExp(`^${label}\\s*${count}$`) });
      await expect(async () => {
        await chip.click();
        await expect(chip).toHaveAttribute('aria-pressed', 'true', { timeout: 2000 });
      }).toPass({ timeout: 15000 });
      await expect(page.getByRole('article')).toHaveCount(count);
    }

    await chips.getByRole('button', { name: 'All' }).click();
    await expect(page.getByRole('article')).toHaveCount(12);
  });

  test('clamp toggle appears at 390 width and expands or collapses', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 900 });
    await page.goto('/prompts');

    const featured = page.locator(`article[data-slug="${FEATURED_SLUG}"]`);
    const toggle = featured.getByRole('button', { name: /Show full prompt|Show less/ });

    await expect(async () => {
      await expect(toggle).toBeVisible({ timeout: 2000 });
    }).toPass({ timeout: 15000 });

    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    await expect(toggle).toHaveText(/Show less/);
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  });

  test('Copy writes the full prompt even when clamped', async ({ page, browserName, context, baseURL }) => {
    test.skip(browserName !== 'chromium', 'clipboard permissions are reliable on Chromium');

    await context.grantPermissions(
      ['clipboard-read', 'clipboard-write'],
      { origin: baseURL || 'http://127.0.0.1:8000' }
    );
    await page.setViewportSize({ width: 390, height: 900 });
    await page.goto('/prompts');

    const expected = readPromptFromYml(FEATURED_SLUG);
    const featured = page.locator(`article[data-slug="${FEATURED_SLUG}"]`);
    const copyBtn = featured.getByRole('button', { name: 'Copy prompt: Set up a chief of staff and bot team' });

    await expect(async () => {
      await expect(featured.getByRole('button', { name: /Show full prompt/ })).toBeVisible({ timeout: 2000 });
    }).toPass({ timeout: 15000 });

    await expect(async () => {
      await copyBtn.click();
      await expect(copyBtn).toHaveText(/Copied/, { timeout: 2000 });
    }).toPass({ timeout: 15000 });

    const clipboard = await page.evaluate(() => navigator.clipboard.readText());
    expect(clipboard).toBe(expected);
    expect(clipboard.length).toBeGreaterThan(120);
  });

  test('View on X links open the status URL in a new tab', async ({ page }) => {
    await page.goto('/prompts');

    const links = page.getByRole('link', { name: /View on X:/ });
    await expect(links).toHaveCount(12);

    for (const link of await links.all()) {
      await expect(link).toHaveAttribute('target', '_blank');
      const href = await link.getAttribute('href');
      expect(href).toMatch(/^https:\/\/x\.com\/debs_obrien\/status\/\d+$/);
    }
  });

  test('footer links to /prompts', async ({ page }) => {
    await page.goto('/');
    const footerLink = page.getByRole('contentinfo').getByRole('link', { name: 'Prompts' });
    await expect(footerLink).toHaveAttribute('href', '/prompts');
  });
});
