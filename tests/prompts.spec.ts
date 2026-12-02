import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from './fixtures';

const CHIP_COUNTS: Record<string, number> = {
  Team: 6,
  Setup: 5,
  Content: 5,
  Inbox: 4,
  Usage: 3
};

const FEATURED_SLUG = 'chief-of-staff-setup';
const FEATURED_TWEET = 'https://x.com/debs_obrien/status/2087832375526920381';
const QUOTED_URL = 'https://x.com/elonmusk/status/2088149393731981516';
const CHANNELS_TWEET = 'https://x.com/debs_obrien/status/2090851981375963199';
const TOTAL_PROMPTS = 17;

function readPromptFromYml(slug: string): string {
  const raw = readFileSync(join(process.cwd(), 'content/prompts', `${slug}.yml`), 'utf8');
  const match = raw.match(/^prompt:\s*"((?:\\.|[^"\\])*)"/m);
  const value = match?.[1];
  if (!value)
    throw new Error(`Could not read prompt from ${slug}.yml`);
  return value.replace(/\\"/g, '"');
}

test.describe('Prompts page', () => {
  test('renders the H1 and all prompt cards on desktop', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto('/prompts');

    await expect(page.getByRole('heading', { level: 1, name: 'Prompts' })).toBeVisible();
    await expect(page.getByRole('article')).toHaveCount(TOTAL_PROMPTS);
    await expect(page.getByText(/Ask Alexa about tomorrow/i)).toHaveCount(0);
  });

  test('featured proof links views to Debbie and quote to Elon', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto('/prompts');

    const featured = page.locator(`article[data-slug="${FEATURED_SLUG}"]`);
    await expect(featured).toBeVisible();
    await expect(featured.getByRole('heading', { level: 2, name: 'Set up a chief of staff and bot team' })).toBeVisible();
    await expect(featured.getByText('Most popular')).toBeVisible();

    const views = featured.getByRole('link', { name: /4\.2M views on X/i });
    await expect(views).toHaveAttribute('href', FEATURED_TWEET);
    await expect(views).toHaveAttribute('target', '_blank');

    const quoted = featured.getByRole('link', { name: /Quoted by Elon Musk/i });
    await expect(quoted).toHaveAttribute('href', QUOTED_URL);
    await expect(quoted).toHaveAttribute('target', '_blank');

    await expect(featured.getByText('4.2M views on X').filter({ visible: true })).toHaveCount(1);
  });

  test('channels proof shows Liked by Elon Musk linking to Debbie tweet', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto('/prompts');

    const card = page.locator('article[data-slug="channels"]');
    const liked = card.getByRole('link', { name: /Liked by Elon Musk/i });
    await expect(liked).toHaveAttribute('href', CHANNELS_TWEET);
    await expect(card.getByRole('link', { name: /11\.9K views on X/i })).toHaveAttribute('href', CHANNELS_TWEET);
  });

  test('no card renders the same views label twice', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto('/prompts');

    const duplicates = await page.locator('article').evaluateAll((articles) => {
      return articles.flatMap((article) => {
        const slug = article.getAttribute('data-slug') || '';
        const labels = [...article.querySelectorAll('.prompt-card__proof-line a')]
          .map(a => (a.textContent || '').replace(/\s+/g, ' ').trim())
          .filter(text => /views on X/i.test(text));
        const counts = new Map<string, number>();
        for (const label of labels)
          counts.set(label, (counts.get(label) || 0) + 1);
        return [...counts.entries()]
          .filter(([, count]) => count > 1)
          .map(([label, count]) => ({ slug, label, count }));
      });
    });
    expect(duplicates).toEqual([]);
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
    await expect(page.getByRole('article')).toHaveCount(TOTAL_PROMPTS);
  });

  test('Topic pill click filters the grid like a chip', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto('/prompts');

    const chips = page.getByRole('navigation', { name: 'Filter prompts by tag' });
    await expect(async () => {
      await page.locator(`article[data-slug="${FEATURED_SLUG}"]`).getByRole('button', { name: 'Team', exact: true }).click();
      await expect(chips.getByRole('button', { name: /^Team\s*6$/ })).toHaveAttribute('aria-pressed', 'true', { timeout: 2000 });
    }).toPass({ timeout: 15000 });

    await expect(page.getByRole('article')).toHaveCount(CHIP_COUNTS.Team);
    await expect(page.locator(`article[data-slug="${FEATURED_SLUG}"]`).getByRole('button', { name: 'Team', exact: true })).toHaveAttribute('aria-pressed', 'true');
  });

  test('claim-inbox shows the first-time ask note', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto('/prompts');

    const card = page.locator('article[data-slug="claim-inbox"]');
    await expect(card.getByText('First time I asked: take a look at the grok bot email and tell me what I need to do')).toBeVisible();
    await expect(card.locator('.prompt-card__prompt p').first()).toHaveText('Claim an email inbox for me.');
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

  test('desktop 1280 shows clamp toggles only when a prompt overflows', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto('/prompts');
    await expect(page.getByRole('article')).toHaveCount(TOTAL_PROMPTS);

    // Short prompt stays fully visible under the desktop clamp.
    await expect(page.locator('article[data-slug="meeting-link"]').getByRole('button', { name: /Show full prompt|Show less/ })).toHaveCount(0);

    // Longer prompts may overflow the desktop clamp; toggle only when needed.
    const longCard = page.locator('article[data-slug="rethink-bot-team"]');
    const overflows = await longCard.locator('.prompt-card__prompt p').evaluate(el =>
      el.scrollHeight > el.clientHeight + 1
    );
    if (overflows)
      await expect(longCard.getByRole('button', { name: /Show full prompt/ })).toBeVisible();
    else
      await expect(longCard.getByRole('button', { name: /Show full prompt|Show less/ })).toHaveCount(0);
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
    const cutoff = page.getByRole('button', { name: /Show all 17 prompts|Show fewer prompts/ });
    await expect(cutoff).toBeVisible();
    await expect(cutoff).toHaveAttribute('aria-expanded', 'false');
    await expect(cutoff).toHaveAttribute('aria-controls', 'prompts-grid');
    await expect(cutoff).toHaveText(/Show all 17 prompts/);

    const cutoffBox = await cutoff.boundingBox();
    const gridBox = await page.locator('#prompts-grid').boundingBox();
    expect(cutoffBox).toBeTruthy();
    expect(gridBox).toBeTruthy();
    expect(Math.abs((cutoffBox?.width || 0) - (gridBox?.width || 0))).toBeLessThan(2);

    await cutoff.click();
    await expect(page.getByRole('article')).toHaveCount(TOTAL_PROMPTS);
    await expect(cutoff).toHaveAttribute('aria-expanded', 'true');
    await expect(cutoff).toHaveText(/Show fewer prompts/);

    // Filter bypasses the cutoff and shows every match.
    const chips = page.getByRole('navigation', { name: 'Filter prompts by tag' });
    await chips.getByRole('button', { name: /^Setup$/ }).click();
    await expect(page.getByRole('article')).toHaveCount(CHIP_COUNTS.Setup);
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
