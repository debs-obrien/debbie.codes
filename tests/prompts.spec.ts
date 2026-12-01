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
  test('renders the H1 and all 12 prompt cards on desktop', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto('/prompts');

    await expect(page.getByRole('heading', { level: 1, name: 'Prompts' })).toBeVisible();
    await expect(page.getByRole('article')).toHaveCount(12);
    await expect(page.getByText(/Ask Alexa about tomorrow/i)).toHaveCount(0);
  });

  test('featured card is chief of staff with Quoted Elon link', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto('/prompts');

    const featured = page.locator('article[data-slug="chief-of-staff-setup"]');
    await expect(featured).toBeVisible();
    await expect(featured.getByRole('heading', { level: 2, name: 'Set up a chief of staff and bot team' })).toBeVisible();
    await expect(featured.getByText('Most popular')).toBeVisible();
    await expect(featured.locator('.prompt-card__views--desktop')).toBeVisible();
    await expect(featured.locator('.prompt-card__views--desktop')).toContainText('4.2M views on X');
    await expect(featured.locator('.prompt-card__views--mobile')).toBeHidden();
    await expect(featured.getByText('4.2M views on X').filter({ visible: true })).toHaveCount(1);

    const quoted = featured.getByRole('link', { name: /Quoted by Elon Musk/i });
    await expect(quoted).toHaveAttribute('href', QUOTED_URL);
    await expect(quoted).toHaveAttribute('target', '_blank');
  });

  test('each chip filters to the expected count from the data', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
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

  test('mobile clamp toggle appears only when overflowing and expands or collapses', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/prompts');

    const featured = page.locator(`article[data-slug="${FEATURED_SLUG}"]`);
    const toggle = featured.getByRole('button', { name: /Show full prompt|Show less/ });

    await expect(async () => {
      await expect(toggle).toBeVisible({ timeout: 2000 });
    }).toPass({ timeout: 15000 });

    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    await expect(toggle).toBeFocused();
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await expect(toggle).toBeFocused();
  });

  test('desktop 1280 does not show clamp toggles by default', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto('/prompts');
    await expect(page.getByRole('article')).toHaveCount(12);
    await expect(page.getByRole('button', { name: /Show full prompt|Show less/ })).toHaveCount(0);
  });

  test('Copy writes the full prompt even when clamped on mobile', async ({ page, browserName, context, baseURL }) => {
    test.skip(browserName !== 'chromium', 'clipboard permissions are reliable on Chromium');

    await context.grantPermissions(
      ['clipboard-read', 'clipboard-write'],
      { origin: baseURL || 'http://127.0.0.1:8000' }
    );
    await page.setViewportSize({ width: 390, height: 844 });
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

  test('mobile chips stay on one horizontally scrolling row', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/prompts');

    const list = page.locator('.prompt-chips__list');
    await expect(list).toBeVisible();

    const metrics = await list.evaluate((el) => {
      const style = getComputedStyle(el);
      return {
        flexWrap: style.flexWrap,
        overflowX: style.overflowX,
        scrollWidth: el.scrollWidth,
        clientWidth: el.clientWidth,
        rowCount: new Set([...el.querySelectorAll(':scope > li')].map(li => Math.round(li.getBoundingClientRect().top))).size
      };
    });

    expect(metrics.flexWrap).toBe('nowrap');
    expect(metrics.overflowX).toMatch(/auto|scroll/);
    expect(metrics.scrollWidth).toBeGreaterThan(metrics.clientWidth);
    expect(metrics.rowCount).toBe(1);
  });

  test('mobile cutoff shows 7 cards then expands to all', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/prompts');

    await expect(page.getByRole('article')).toHaveCount(7);
    const cutoff = page.getByRole('button', { name: /Show all 12 prompts|Show fewer prompts/ });
    await expect(cutoff).toBeVisible();
    await expect(cutoff).toHaveAttribute('aria-expanded', 'false');
    await expect(cutoff).toHaveAttribute('aria-controls', 'prompts-grid');
    await expect(cutoff).toHaveText(/Show all 12 prompts/);

    const cutoffBox = await cutoff.boundingBox();
    const gridBox = await page.locator('#prompts-grid').boundingBox();
    expect(cutoffBox).toBeTruthy();
    expect(gridBox).toBeTruthy();
    expect(Math.abs((cutoffBox?.width || 0) - (gridBox?.width || 0))).toBeLessThan(2);

    await cutoff.click();
    await expect(page.getByRole('article')).toHaveCount(12);
    await expect(cutoff).toHaveAttribute('aria-expanded', 'true');
    await expect(cutoff).toHaveText(/Show fewer prompts/);

    // Filter bypasses the cutoff and shows every match.
    const chips = page.getByRole('navigation', { name: 'Filter prompts by tag' });
    await chips.getByRole('button', { name: /^Setup$/ }).click();
    await expect(page.getByRole('article')).toHaveCount(4);
    await expect(page.getByRole('button', { name: /Show all \d+ prompts|Show fewer prompts/ })).toHaveCount(0);
  });

  test('mobile dates use day short-month year and meta stays on one line', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/prompts');

    const featured = page.locator(`article[data-slug="${FEATURED_SLUG}"]`);
    await expect(featured.locator('.prompt-card__date--mobile')).toHaveText('13 Aug 2026');
    await expect(featured.locator('.prompt-card__date--desktop')).toBeHidden();

    const metaLayout = await featured.locator('.prompt-card__meta > div').first().evaluate((row) => {
      const dt = row.querySelector('dt');
      const dd = row.querySelector('dd');
      if (!dt || !dd)
        return null;
      const dtBox = dt.getBoundingClientRect();
      const ddBox = dd.getBoundingClientRect();
      // Baseline-aligned label/value: tops can differ; require horizontal layout, not stacked.
      return {
        overlapsVertically: dtBox.bottom > ddBox.top && ddBox.bottom > dtBox.top,
        labelLeftOfValue: dtBox.right <= ddBox.left + 1,
        stacked: ddBox.top >= dtBox.bottom - 1 && Math.abs(dtBox.left - ddBox.left) < 8
      };
    });
    expect(metaLayout).toEqual({
      overlapsVertically: true,
      labelLeftOfValue: true,
      stacked: false
    });
  });

  test('proof links meet 24px target height at 390', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/prompts');

    const heights = await page.locator('.prompt-card__proof-line a').evaluateAll(links =>
      links.map(link => link.getBoundingClientRect().height)
    );
    expect(heights.length).toBeGreaterThan(0);
    for (const height of heights)
      expect(height).toBeGreaterThanOrEqual(24);
  });

  test('footer links to /prompts', async ({ page }) => {
    await page.goto('/');
    const footerLink = page.getByRole('contentinfo').getByRole('link', { name: 'Prompts' });
    await expect(footerLink).toHaveAttribute('href', '/prompts');
  });
});
