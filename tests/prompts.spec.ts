import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from './fixtures';

const CHIP_COUNTS: Record<string, number> = {
  Team: 6,
  Setup: 6,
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

interface PromptProofData {
  slug: string
  url: string | null
  viewsLabel: string | null
  elon: string | null
  elonUrl: string | null
}

function readAllPromptProofs(): PromptProofData[] {
  const dir = join(process.cwd(), 'content/prompts');
  return readdirSync(dir)
    .filter(file => file.endsWith('.yml'))
    .map((file) => {
      const raw = readFileSync(join(dir, file), 'utf8');
      const slug = raw.match(/^slug:\s*"([^"]+)"/m)?.[1] || file.replace(/\.yml$/, '');
      const proofBlock = raw.match(/^proof:\n((?: {2}.+\n?)*)/m)?.[1] || '';
      if (!proofBlock) {
        return { slug, url: null, viewsLabel: null, elon: null, elonUrl: null };
      }
      return {
        slug,
        url: proofBlock.match(/^\s*url:\s*"([^"]+)"/m)?.[1] || null,
        viewsLabel: proofBlock.match(/^\s*viewsLabel:\s*"([^"]+)"/m)?.[1] || null,
        elon: proofBlock.match(/^\s*elon:\s*"?([^"\n]+)"?/m)?.[1]?.trim() || null,
        elonUrl: proofBlock.match(/^\s*elonUrl:\s*"([^"]+)"/m)?.[1] || null
      };
    });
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

    const views = featured.getByRole('link', { name: '4.2M views on X', exact: true });
    await expect(views).toHaveAttribute('href', FEATURED_TWEET);
    await expect(views).toHaveAttribute('target', '_blank');

    const quoted = featured.getByRole('link', { name: 'Quoted by Elon Musk', exact: true });
    await expect(quoted).toHaveAttribute('href', QUOTED_URL);
    await expect(quoted).toHaveAttribute('target', '_blank');

    await expect(featured.getByText('4.2M views on X').filter({ visible: true })).toHaveCount(1);
  });

  test('channels proof shows Liked by Elon Musk linking to Debbie tweet', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto('/prompts');

    const card = page.locator('article[data-slug="channels"]');
    const liked = card.getByRole('link', { name: 'Liked by Elon Musk', exact: true });
    await expect(liked).toHaveAttribute('href', CHANNELS_TWEET);
    await expect(card.getByRole('link', { name: '11.9K views on X', exact: true })).toHaveAttribute('href', CHANNELS_TWEET);
  });

  test('every card proof href matches YAML data', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto('/prompts');

    const proofs = readAllPromptProofs().filter(proof => proof.url);
    expect(proofs.length).toBeGreaterThan(0);

    for (const proof of proofs) {
      const card = page.locator(`article[data-slug="${proof.slug}"]`);
      await expect(card).toBeVisible();
      const links = card.locator('.prompt-card__proof-line a');

      if (proof.viewsLabel) {
        await expect(links.filter({ hasText: proof.viewsLabel })).toHaveAttribute('href', proof.url!);
      }

      if (proof.elon) {
        const expectedHref = proof.elon === 'quoted' && proof.elonUrl
          ? proof.elonUrl
          : proof.url!;
        const elonIndex = proof.viewsLabel ? 1 : 0;
        await expect(links.nth(elonIndex)).toHaveAttribute('href', expectedHref);
      }
    }
  });

  test('no card renders the same views label twice', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto('/prompts');

    // Count every "views on X" occurrence in the full card text (not only proof-line
    // links), so a duplicate eyebrow / meta line fails the same way as a doubled link.
    const duplicates = await page.locator('article').evaluateAll((articles) => {
      return articles.flatMap((article) => {
        const slug = article.getAttribute('data-slug') || '';
        const body = (article.textContent || '').replace(/\s+/g, ' ').trim();
        const matches = body.match(/\b[\d.]+[KMB]?\s+views on X\b/gi) || [];
        const counts = new Map<string, number>();
        for (const label of matches) {
          const key = label.replace(/\s+/g, ' ');
          counts.set(key, (counts.get(key) || 0) + 1);
        }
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

  test('Topic pill click filters the grid like a chip and moves focus', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto('/prompts');

    const chips = page.getByRole('navigation', { name: 'Filter prompts by tag' });
    const teamChip = chips.getByRole('button', { name: /^Team\s*6$/ });
    const featuredTopic = page.locator(`article[data-slug="${FEATURED_SLUG}"]`).getByRole('button', { name: 'Team', exact: true });

    await featuredTopic.scrollIntoViewIfNeeded();
    const yBefore = await page.evaluate(() => window.scrollY);

    await expect(async () => {
      await featuredTopic.click();
      await expect(teamChip).toHaveAttribute('aria-pressed', 'true', { timeout: 2000 });
    }).toPass({ timeout: 15000 });

    await expect(page.getByRole('article')).toHaveCount(CHIP_COUNTS.Team);
    await expect(teamChip).toBeFocused();
    const yAfter = await page.evaluate(() => window.scrollY);
    expect(Math.abs(yAfter - yBefore)).toBeLessThan(8);
  });

  test('claim-inbox shows the first-time ask note', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto('/prompts');

    const card = page.locator('article[data-slug="claim-inbox"]');
    const note = card.locator('.prompt-card__note');
    await expect(note).toHaveText('First time I asked: take a look at the grok bot email and tell me what I need to do');
    await expect(note).toHaveCSS('font-size', '13px');
    await expect(card.locator('.prompt-card__prompt p').first()).toHaveText('Claim an email inbox for me.');
  });

  test('claim-inbox first-ask note passes color-contrast in light mode', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'light' });
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto('/prompts');
    await expect(page.locator('html')).toHaveClass(/\blight\b/);

    const note = page.locator('article[data-slug="claim-inbox"] .prompt-card__note');
    await expect(note).toBeVisible();

    const results = await new AxeBuilder({ page })
      .include('article[data-slug="claim-inbox"] .prompt-card__note')
      .withTags(['wcag2aa', 'wcag21aa'])
      .analyze();

    const contrastViolations = results.violations.filter(v => v.id === 'color-contrast');
    expect(
      contrastViolations,
      `light theme note color-contrast: ${JSON.stringify(contrastViolations, null, 2)}`
    ).toEqual([]);
  });

  test('proof links keep visible text in their accessible name (WCAG 2.5.3)', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto('/prompts');
    await expect(page.locator('.prompt-card__proof-line a').first()).toBeVisible();

    const results = await new AxeBuilder({ page })
      .include('.prompt-card__proof-line')
      .withTags(['wcag2a', 'wcag21a'])
      .analyze();

    const labelMismatch = results.violations.filter(v => v.id === 'label-content-name-mismatch');
    expect(
      labelMismatch,
      `label-content-name-mismatch: ${JSON.stringify(labelMismatch, null, 2)}`
    ).toEqual([]);

    const mismatches = await page.locator('.prompt-card__proof-line a').evaluateAll((links) => {
      return links.flatMap((link) => {
        const visible = (link.textContent || '').replace(/\s+/g, ' ').trim();
        const accessible = (link.getAttribute('aria-label') || visible).replace(/\s+/g, ' ').trim();
        if (!visible)
          return [{ href: link.getAttribute('href'), visible, accessible, reason: 'empty visible text' }];
        if (!accessible.toLowerCase().includes(visible.toLowerCase())) {
          return [{ href: link.getAttribute('href'), visible, accessible, reason: 'accessible name missing visible text' }];
        }
        return [];
      });
    });
    expect(mismatches).toEqual([]);
    expect(await page.locator('.prompt-card__proof-line a').count()).toBeGreaterThanOrEqual(15);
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

    // Full-width cards often fit the 6-line clamp; toggle must match overflow, not a fixed slug.
    const mismatches = await page.locator('article').evaluateAll((articles) => {
      return articles.flatMap((article) => {
        const slug = article.getAttribute('data-slug') || '';
        const prompt = article.querySelector('.prompt-card__prompt blockquote p');
        if (!prompt)
          return [{ slug, reason: 'missing prompt' }];
        const toggle = [...article.querySelectorAll('button')].find(btn =>
          /Show full prompt|Show less/.test(btn.textContent || '')
        );
        const overflows = prompt.scrollHeight > prompt.clientHeight + 1;
        const hasToggle = Boolean(toggle);
        if (overflows === hasToggle)
          return [];
        return [{ slug, overflows, hasToggle }];
      });
    });
    expect(mismatches).toEqual([]);
  });

  test('desktop 1280 shows one full-width card per row', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto('/prompts');

    const layout = await page.locator('#prompts-grid > article').evaluateAll((cards) => {
      if (cards.length < 2)
        return { ok: false, reason: 'need at least two grid cards' };
      const boxes = cards.slice(0, 4).map(card => card.getBoundingClientRect());
      const tops = new Set(boxes.map(box => Math.round(box.top)));
      const lefts = new Set(boxes.map(box => Math.round(box.left)));
      const widths = boxes.map(box => Math.round(box.width));
      const gridWidth = Math.round(document.querySelector('#prompts-grid')?.getBoundingClientRect().width || 0);
      return {
        ok: tops.size === boxes.length && lefts.size === 1,
        tops: [...tops],
        lefts: [...lefts],
        widths,
        gridWidth,
        fullWidth: widths.every(width => Math.abs(width - gridWidth) <= 2)
      };
    });

    expect(layout.ok, JSON.stringify(layout)).toBe(true);
    expect(layout.fullWidth, JSON.stringify(layout)).toBe(true);
  });

  test('Copy sits beside prompt text at 1280 and shares a row with the toggle at 390', async ({ page }) => {
    const featured = page.locator(`article[data-slug="${FEATURED_SLUG}"]`);
    const copyBtn = featured.getByRole('button', { name: 'Copy prompt: Set up a chief of staff and bot team' });
    const promptText = featured.locator('.prompt-card__prompt-quote p').first();
    const promptFigure = featured.locator('figure.prompt-card__prompt');

    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto('/prompts');

    await expect(promptFigure).toHaveAttribute('aria-label', 'Prompt');
    await expect(featured.getByText(/^Prompt$/)).toHaveCount(0);

    const desktop = await Promise.all([copyBtn.boundingBox(), promptText.boundingBox()]);
    expect(desktop[0]).toBeTruthy();
    expect(desktop[1]).toBeTruthy();
    expect(desktop[0]!.x).toBeGreaterThanOrEqual(desktop[1]!.x + desktop[1]!.width);
    expect(desktop[0]!.y).toBeLessThan(desktop[1]!.y + desktop[1]!.height);
    expect(desktop[0]!.y + desktop[0]!.height).toBeGreaterThan(desktop[1]!.y);

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/prompts');

    const toggle = featured.getByRole('button', { name: /Show full prompt|Show less/ });
    await expect(async () => {
      await expect(toggle).toBeVisible({ timeout: 2000 });
    }).toPass({ timeout: 15000 });

    const mobile = await Promise.all([
      copyBtn.boundingBox(),
      promptText.boundingBox(),
      toggle.boundingBox()
    ]);
    expect(mobile[0]).toBeTruthy();
    expect(mobile[1]).toBeTruthy();
    expect(mobile[2]).toBeTruthy();
    expect(mobile[1]!.y).toBeLessThan(mobile[0]!.y);
    expect(mobile[0]!.y).toBeLessThan(mobile[2]!.y + mobile[2]!.height);
    expect(mobile[0]!.y + mobile[0]!.height).toBeGreaterThan(mobile[2]!.y);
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

  test('mobile chip fades hide at the start and show after scrolling', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/prompts');

    const chips = page.getByRole('navigation', { name: 'Filter prompts by tag' });
    const list = chips.locator('.prompt-chips__list');
    await expect(list).toBeVisible();

    await expect(async () => {
      const scrolled = await list.evaluate(el => el.scrollWidth > el.clientWidth + 1);
      expect(scrolled).toBe(true);
    }).toPass({ timeout: 15000 });

    // Resting start is not always scrollLeft === 0: leading padding + proximity
    // snap park the first chip at its offsetLeft (~4px). Assert fades from that
    // settled start, then after scrolling past the first snap.
    await expect(async () => {
      await list.evaluate((el) => {
        el.scrollLeft = 0;
        el.dispatchEvent(new Event('scroll'));
      });
      await expect(chips).not.toHaveClass(/prompt-chips--fade-left/);
      await expect(chips).toHaveClass(/prompt-chips--fade-right/);
    }).toPass({ timeout: 5000 });

    await expect(async () => {
      const scrollLeft = await list.evaluate((el) => {
        // 80 clears the first chip's proximity snap (values like 20 snap back to ~4).
        el.scrollLeft = Math.min(80, el.scrollWidth - el.clientWidth);
        el.dispatchEvent(new Event('scroll'));
        return el.scrollLeft;
      });
      expect(scrollLeft).toBeGreaterThan(4);
      await expect(chips).toHaveClass(/prompt-chips--fade-left/);
    }).toPass({ timeout: 5000 });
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

  test('prompt cards show For line under the title and hide Send to', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto('/prompts');

    await expect(page.getByText('Send to', { exact: true })).toHaveCount(0);

    const cards = page.locator('article');
    const count = await cards.count();
    expect(count).toBe(TOTAL_PROMPTS);

    for (let i = 0; i < count; i++) {
      const card = cards.nth(i);
      const title = card.locator('.prompt-card__title');
      const forLine = card.locator('.prompt-card__for');
      await expect(forLine).toBeVisible();
      await expect(forLine).toHaveText(/^For .+/);

      const boxes = await Promise.all([title.boundingBox(), forLine.boundingBox()]);
      expect(boxes[0]).toBeTruthy();
      expect(boxes[1]).toBeTruthy();
      expect(boxes[1]!.y).toBeGreaterThanOrEqual(boxes[0]!.y + boxes[0]!.height - 2);
    }

    await expect(page.locator(`article[data-slug="${FEATURED_SLUG}"] .prompt-card__for`)).toHaveText('For your chief of staff');
    await expect(page.locator('article[data-slug="meeting-link"] .prompt-card__for')).toHaveText('For any bot');
  });

  test('prompt cards hide dates and keep You get meta on one line at 390', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/prompts');

    await expect(page.locator('article time')).toHaveCount(0);
    await expect(page.locator('.prompt-card__date')).toHaveCount(0);

    const featured = page.locator(`article[data-slug="${FEATURED_SLUG}"]`);
    const youGet = featured.locator('.prompt-card__meta > div').filter({ has: page.locator('dt', { hasText: 'You get' }) }).first();
    const metaLayout = await youGet.evaluate((row) => {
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

  test('closing block links to the guide, video page, and X profile', async ({ page, request }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto('/prompts');

    const closing = page.locator('.prompts-closing');
    await expect(closing.getByRole('heading', { level: 2, name: 'Want to try it?' })).toBeVisible();

    const guide = closing.getByRole('link', { name: /Getting started guide/i });
    const video = closing.getByRole('link', { name: 'How to Get Started with Grok Bot' });
    const follow = closing.getByRole('link', { name: /Follow me on X/i });

    await expect(guide).toHaveAttribute('href', 'https://dev.to/debs_obrien/how-to-get-started-with-grok-bot-4f5n');
    await expect(video).toHaveAttribute('href', '/blog/how-to-get-started-with-grok-bot');
    await expect(follow).toHaveAttribute('href', 'https://x.com/debs_obrien');

    const videoResponse = await request.get('/blog/how-to-get-started-with-grok-bot');
    expect(videoResponse.status()).toBe(200);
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

  test('header nav Prompts link navigates to the prompts page', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto('/');

    const promptsNav = page.getByRole('banner').getByRole('navigation').getByRole('link', { name: 'Prompts', exact: true });
    await expect(promptsNav).toHaveAttribute('href', '/prompts');
    await promptsNav.click();
    await expect(page).toHaveURL(/\/prompts\/?$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Prompts' })).toBeVisible();
    await expect(
      page.getByRole('banner').getByRole('navigation').getByRole('link', { name: 'Prompts', exact: true })
    ).toHaveAttribute('aria-current', 'page');
  });

  test('home prompts card navigates to the prompts page', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');

    const homePrompts = page.getByTestId('home-prompts').getByRole('link');
    await expect(homePrompts).toHaveAttribute('href', '/prompts');
    await homePrompts.click();
    await expect(page).toHaveURL(/\/prompts\/?$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Prompts' })).toBeVisible();
  });
});
