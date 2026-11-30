import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from './fixtures';

const PROMPT_TITLES = [
  'Improve one thing',
  'Give a bot its own inbox',
  'Check my usage',
  'Trim my routines',
  'Update every job description',
  'Use fewer tokens',
  'Ask Alexa about tomorrow'
];

function readPromptFromYml(slug: string): string {
  const raw = readFileSync(join(process.cwd(), 'content/prompts', `${slug}.yml`), 'utf8');
  const match = raw.match(/^prompt:\s*"((?:\\.|[^"\\])*)"/m);
  const value = match?.[1];
  if (!value)
    throw new Error(`Could not read prompt from ${slug}.yml`);
  return value.replace(/\\"/g, '"');
}

test.describe('Prompts page', () => {
  test('renders the H1 and all 7 prompt cards', async ({ page }) => {
    await page.goto('/prompts');

    await expect(page.getByRole('heading', { level: 1, name: 'Prompts' })).toBeVisible();
    await expect(page.getByRole('article')).toHaveCount(7);

    for (const title of PROMPT_TITLES)
      await expect(page.getByRole('article').filter({ hasText: title })).toHaveCount(1);
  });

  test('Alexa chip filters to one card and Show all restores them', async ({ page }) => {
    await page.goto('/prompts');

    const chips = page.getByRole('navigation', { name: 'Filter prompts by tag' });
    const alexa = chips.getByRole('button', { name: 'Alexa' });

    // Cold loads can swallow the first click before hydration attaches handlers.
    await expect(async () => {
      await alexa.click();
      await expect(alexa).toHaveAttribute('aria-pressed', 'true', { timeout: 2000 });
    }).toPass({ timeout: 15000 });

    await expect(page.getByRole('article')).toHaveCount(1);
    await expect(page.getByRole('button', { name: 'Show all' })).toBeVisible();

    await page.getByRole('button', { name: 'Show all' }).click();
    await expect(chips.getByRole('button', { name: 'All' })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByRole('article')).toHaveCount(7);
  });

  test('Copy writes the raw prompt and shows Copied', async ({ page, browserName, context, baseURL }) => {
    test.skip(browserName !== 'chromium', 'clipboard permissions are reliable on Chromium');

    await context.grantPermissions(
      ['clipboard-read', 'clipboard-write'],
      { origin: baseURL || 'http://127.0.0.1:8000' }
    );
    await page.goto('/prompts');

    const expected = readPromptFromYml('improve-one-thing');
    const featured = page.getByRole('article').filter({ hasText: 'Improve one thing' }).first();
    const copyBtn = featured.getByRole('button', { name: 'Copy prompt: Improve one thing' });

    await expect(async () => {
      await copyBtn.click();
      await expect(copyBtn).toHaveText(/Copied/, { timeout: 2000 });
    }).toPass({ timeout: 15000 });

    const clipboard = await page.evaluate(() => navigator.clipboard.readText());
    expect(clipboard).toBe(expected);
  });

  test('View on X links open the status URL in a new tab', async ({ page }) => {
    await page.goto('/prompts');

    const links = page.getByRole('link', { name: /View on X:/ });
    await expect(links).toHaveCount(7);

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
