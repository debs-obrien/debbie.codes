import process from 'node:process';
import { expect, test } from './fixtures';

const externalBaseURL = (process.env.PLAYWRIGHT_TEST_BASE_URL || process.env.BASE_URL)?.trim() || undefined;
const hireMePath = externalBaseURL ? '/hire-me' : '/hire-me?mockProductionEnv';

interface CspViolation {
  violatedDirective: string
  effectiveDirective: string
  blockedURI: string
}

const KEY_PAGES = [
  '/',
  '/videos',
  '/blog',
  '/blog/testing-color-mode',
  '/prompts',
  '/podcasts',
  '/coffee-with-debbie',
  '/about',
  '/hire-me',
  '/press'
] as const;

async function attachCspCollectors(page: import('@playwright/test').Page) {
  const consoleCsp: string[] = [];
  page.on('console', (msg) => {
    if (msg.type() !== 'error')
      return;
    const text = msg.text();
    if (/content security policy|csp|refused to/i.test(text))
      consoleCsp.push(text);
  });
  page.on('pageerror', (err) => {
    if (/content security policy|csp/i.test(err.message))
      consoleCsp.push(err.message);
  });

  await page.addInitScript(() => {
    ;(window as unknown as { __cspViolations?: CspViolation[] }).__cspViolations = [];
    document.addEventListener('securitypolicyviolation', (e) => {
      const list = (window as unknown as { __cspViolations: CspViolation[] }).__cspViolations;
      list.push({
        violatedDirective: e.violatedDirective,
        effectiveDirective: e.effectiveDirective,
        blockedURI: e.blockedURI
      });
    });
  });

  return {
    consoleCsp,
    async violations(): Promise<CspViolation[]> {
      return page.evaluate(() =>
        (window as unknown as { __cspViolations?: CspViolation[] }).__cspViolations || []
      );
    }
  };
}

function formatViolations(violations: CspViolation[]): string {
  return violations
    .map(v => `${v.effectiveDirective || v.violatedDirective}: ${v.blockedURI}`)
    .join('\n');
}

test.describe('CSP console hygiene', () => {
  for (const path of KEY_PAGES) {
    test(`no CSP violations on ${path}`, async ({ page }) => {
      const collectors = await attachCspCollectors(page);

      const response = await page.goto(path, { waitUntil: 'domcontentloaded' });
      expect(response?.ok(), `${path} should load`).toBeTruthy();
      // Let hydration / color-mode settle without waiting on long-poll beacons.
      await page.waitForLoadState('load');
      await expect(page.locator('body')).toBeVisible();

      const violations = await collectors.violations();
      expect(
        collectors.consoleCsp,
        `CSP console errors on ${path}:\n${collectors.consoleCsp.join('\n')}`
      ).toEqual([]);
      expect(
        violations,
        `CSP securitypolicyviolation on ${path}:\n${formatViolations(violations)}`
      ).toEqual([]);
    });
  }

  test('no CSP violations after starting the hire-me voice widget', async ({ page }) => {
    const collectors = await attachCspCollectors(page);

    const response = await page.goto(hireMePath, { waitUntil: 'domcontentloaded' });
    expect(response?.ok()).toBeTruthy();
    expect(
      response?.headers()['content-security-policy'],
      'real CSP header must be present'
    ).toBeTruthy();

    const start = page.getByRole('button', { name: 'Start voice assistant' });
    await expect(start).toBeVisible();

    // Hydration can swallow the first click; retry until the widget mounts or errors.
    await expect(async () => {
      if (await page.locator('elevenlabs-convai').count())
        return;
      if (await page.getByRole('button', { name: 'Try again' }).count())
        throw new Error('voice widget failed to load');
      await start.click({ timeout: 2000 });
      await expect(page.locator('elevenlabs-convai')).toBeAttached({ timeout: 3000 });
    }).toPass({ timeout: 45000 });

    const host = page.locator('elevenlabs-convai');
    await expect(host).toBeAttached();

    // Widget ready: Start a call / Message control visible. Do not start a call.
    await expect(async () => {
      const readyInHost = await host.evaluate((el) => {
        const root = el.shadowRoot;
        if (!root)
          return false;
        const buttons = [...root.querySelectorAll('button')];
        return buttons.some((b) => {
          const label = `${b.getAttribute('aria-label') || ''} ${b.textContent || ''}`;
          return /Start a call|Start call|Message/i.test(label);
        });
      });
      const readyInPage = await page.getByText(/Start a call/i).count() > 0;
      expect(readyInHost || readyInPage).toBeTruthy();
    }).toPass({ timeout: 45000 });

    // Allow late texture / flag image requests to settle via event-driven idle.
    await page.waitForLoadState('networkidle', { timeout: 15000 }).catch(() => {});

    const violations = await collectors.violations();
    expect(
      collectors.consoleCsp,
      `CSP console errors after voice opt-in:\n${collectors.consoleCsp.join('\n')}`
    ).toEqual([]);
    expect(
      violations,
      `CSP securitypolicyviolation after voice opt-in:\n${formatViolations(violations)}`
    ).toEqual([]);
  });

  test('blob: AudioWorklet.addModule resolves under the hire-me CSP', async ({ page }) => {
    const response = await page.goto(hireMePath, { waitUntil: 'domcontentloaded' });
    expect(response?.ok()).toBeTruthy();
    const csp = response?.headers()['content-security-policy'] || '';
    expect(csp, 'real CSP header must be present').toBeTruthy();

    // Tiny processor; proves script-src allows blob: worklet modules (Convai path).
    const result = await page.evaluate(async () => {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC)
        return { ok: false, error: 'no AudioContext' };
      const ctx = new AC();
      const code = 'class T extends AudioWorkletProcessor { process() { return true } } registerProcessor("csp-blob-probe", T)';
      const blob = new Blob([code], { type: 'application/javascript' });
      const url = URL.createObjectURL(blob);
      try {
        await ctx.audioWorklet.addModule(url);
        return { ok: true };
      }
      catch (err) {
        return { ok: false, error: String((err as Error)?.message || err) };
      }
      finally {
        URL.revokeObjectURL(url);
        await ctx.close().catch(() => {});
      }
    });

    expect(result, `blob AudioWorklet probe failed: ${JSON.stringify(result)}`).toEqual({ ok: true });
  });

  test('libsamplerate AudioWorklet URL from the widget script resolves under CSP', async ({ page }) => {
    const response = await page.goto(hireMePath, { waitUntil: 'domcontentloaded' });
    expect(response?.ok()).toBeTruthy();
    expect(
      response?.headers()['content-security-policy'],
      'real CSP header must be present'
    ).toBeTruthy();

    // Load the pinned Convai embed (Start voice assistant), not a call.
    const start = page.getByRole('button', { name: 'Start voice assistant' });
    await expect(start).toBeVisible();
    await expect(async () => {
      if (await page.locator('script[data-elevenlabs-convai]').count())
        return;
      if (await page.getByRole('button', { name: 'Try again' }).count())
        throw new Error('voice widget script failed to load');
      await start.click({ timeout: 2000 });
      await expect(page.locator('script[data-elevenlabs-convai]')).toBeAttached({ timeout: 3000 });
    }).toPass({ timeout: 45000 });

    const widgetScriptSrc = await page.locator('script[data-elevenlabs-convai]').getAttribute('src');
    expect(widgetScriptSrc, 'Convai widget script src').toBeTruthy();

    // Read the resampler URL out of the embed the page actually loaded so a
    // widget upgrade that bumps libsamplerate fails this test.
    const resamplerUrl = await page.evaluate(async (src) => {
      const text = await fetch(src!).then(r => r.text());
      const match = text.match(
        /https:\/\/cdn\.jsdelivr\.net\/npm\/@alexanderolsen\/libsamplerate-js@[\d.]+\/dist\/libsamplerate\.worklet\.js/
      );
      return match?.[0] ?? null;
    }, widgetScriptSrc);
    expect(
      resamplerUrl,
      `libsamplerate.worklet.js URL missing from widget script ${widgetScriptSrc}`
    ).toBeTruthy();

    const result = await page.evaluate(async (url) => {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC)
        return { ok: false, error: 'no AudioContext' };
      const ctx = new AC();
      try {
        await ctx.audioWorklet.addModule(url!);
        return { ok: true, url };
      }
      catch (err) {
        return { ok: false, url, error: String((err as Error)?.message || err) };
      }
      finally {
        await ctx.close().catch(() => {});
      }
    }, resamplerUrl);

    expect(
      result,
      `libsamplerate AudioWorklet probe failed: ${JSON.stringify(result)}`
    ).toEqual({ ok: true, url: resamplerUrl });
  });

  test('no CSP violations after clicking Play on a video', async ({ page }) => {
    const collectors = await attachCspCollectors(page);

    const response = await page.goto('/videos', { waitUntil: 'domcontentloaded' });
    expect(response?.ok()).toBeTruthy();

    const embed = page.locator('lite-youtube').first();
    await expect(embed).toBeVisible();

    // lite-youtube-embed play control; scoped to one embed. Do not require YouTube to play.
    const play = embed.locator('.lty-playbtn').first();
    await expect(play).toBeVisible();
    await play.click();

    // Assert the click engaged the embed (activated class or iframe attempt) without
    // depending on YouTube media actually starting.
    await expect(async () => {
      const engaged = await embed.evaluate((el) => {
        return el.classList.contains('lyt-activated')
          || el.hasAttribute('activated')
          || Boolean(el.shadowRoot?.querySelector('iframe') || el.querySelector('iframe'));
      });
      expect(engaged).toBeTruthy();
    }).toPass({ timeout: 15000 });

    const violations = await collectors.violations();
    expect(
      collectors.consoleCsp,
      `CSP console errors after video Play:\n${collectors.consoleCsp.join('\n')}`
    ).toEqual([]);
    expect(
      violations,
      `CSP securitypolicyviolation after video Play:\n${formatViolations(violations)}`
    ).toEqual([]);
  });
});
