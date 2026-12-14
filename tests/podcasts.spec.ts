import AxeBuilder from '@axe-core/playwright';
import { expect, test } from './fixtures';

test.describe('Podcasts Page', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/podcasts');
  });

  test.describe('Page Layout and Content', () => {
    test('displays podcast page with correct structure and content', async ({ page }) => {
      await test.step('Verify page title and description', async () => {
        await expect(page.getByRole('heading', { level: 1 })).toHaveText('Podcasts');
      });

      await test.step('Verify guest appearances section', async () => {
        await expect(page.getByRole('heading', { level: 2, name: 'Guest appearances' })).toBeVisible();
      });

      await test.step('Verify My show card and listen buttons', async () => {
        const myShow = page.getByTestId('my-show-section');
        await expect(myShow.getByRole('heading', { level: 2, name: 'Coffee with Debbie' })).toBeVisible();
        const listenGroup = myShow.getByRole('group', { name: 'Listen on' });
        await expect(listenGroup.getByRole('link', { name: /Spotify/ })).toBeVisible();
        await expect(listenGroup.getByRole('link', { name: /YouTube/ })).toBeVisible();
        await expect(listenGroup.getByRole('link', { name: /Apple Podcasts/ })).toBeVisible();
      });

      await test.step('Verify guest booking section', async () => {
        await expect(page.getByRole('heading', { level: 3, name: 'Want me on your podcast?' })).toBeVisible();
        await expect(page.getByRole('link', { name: 'Get in touch' })).toHaveAttribute('href', 'https://www.linkedin.com/in/debbie-obrien');
      });
    });

    test('defaults to 8 guest rows grouped by year', async ({ page }) => {
      const guestSection = page.getByTestId('guest-appearances');

      await expect.poll(async () => {
        return guestSection.locator('ul li').count();
      }, { timeout: 15000 }).toBe(8);

      await expect(guestSection.getByRole('heading', { level: 3, name: '2026' })).toBeVisible();
      await expect(guestSection.getByRole('heading', { level: 3, name: '2025' })).toBeVisible();

      const toggle = page.getByTestId('guest-appearances-toggle');
      await expect(toggle).toHaveAttribute('aria-expanded', 'false');
      await expect(toggle).toBeVisible();
    });

    test('show-all toggles aria-expanded and reveals every appearance', async ({ page }) => {
      const guestSection = page.getByTestId('guest-appearances');
      const toggle = page.getByTestId('guest-appearances-toggle');

      await expect.poll(() => guestSection.locator('ul li').count()).toBe(8);

      // Retry until hydration attaches the click handler.
      await expect(async () => {
        await toggle.click();
        await expect(toggle).toHaveAttribute('aria-expanded', 'true');
      }).toPass({ timeout: 10_000 });

      await expect.poll(() => guestSection.locator('ul li').count()).toBeGreaterThan(30);
      await expect(toggle).toBeFocused();

      await toggle.click();
      await expect(toggle).toHaveAttribute('aria-expanded', 'false');
      await expect.poll(() => guestSection.locator('ul li').count()).toBe(8);
      await expect(toggle).toBeFocused();
    });

    test('guest rows are single links with no nested links', async ({ page }) => {
      const guestSection = page.getByTestId('guest-appearances');
      await expect.poll(() => guestSection.locator('ul li').count()).toBe(8);

      const rows = guestSection.locator('ul li > a');
      await expect(rows).toHaveCount(8);

      for (const row of await rows.all()) {
        await expect(row.locator('a')).toHaveCount(0);
        await expect(row).toHaveAttribute('target', '_blank');
        const name = await row.getAttribute('aria-label');
        expect(name).toBeTruthy();
        expect(name!).toMatch(/opens in a new tab/i);
      }
    });

    test('search skips cutoff, matches host, and shows empty state', async ({ page }) => {
      const search = page.getByRole('searchbox', { name: 'Search guest appearances' });
      const guestSection = page.getByTestId('guest-appearances');

      // Retry fill until hydration attaches BlogSearch (same pattern as coffee-with-debbie).
      await expect(async () => {
        await search.fill('NET Rocks');
        await expect(page.getByRole('heading', { level: 2, name: /Search results \(\d+\)/ })).toBeVisible();
      }).toPass({ timeout: 10_000 });

      await expect(page.getByTestId('guest-appearances-toggle')).toHaveCount(0);
      await expect.poll(() => guestSection.locator('ul li').count()).toBeGreaterThan(0);
      await expect.poll(() => guestSection.locator('ul li').count()).toBeLessThan(8);

      await search.fill('Signals');
      await expect.poll(() => guestSection.locator('ul li').count()).toBeGreaterThan(0);
      await expect(page.getByTestId('guest-appearances-toggle')).toHaveCount(0);

      await search.fill('zzznomatchpodcastxyz');
      await expect(page.getByRole('heading', { level: 2, name: 'Search results (0)' })).toBeVisible();
      await expect(guestSection.locator('ul')).toHaveCount(0);
      await expect(page.getByTestId('guest-appearances-toggle')).toHaveCount(0);
      await expect(page.getByText('No appearances match your search.')).toBeVisible();
    });

    // Regression: content once had a stray trailing # on this title; guest rows must not show it.
    test('developer advocacy guest title has no trailing hash', async ({ page }) => {
      const search = page.getByRole('searchbox', { name: 'Search guest appearances' });
      const guestSection = page.getByTestId('guest-appearances');

      await expect(async () => {
        await search.fill('Frontend Dev');
        await expect(page.getByRole('heading', { level: 2, name: /Search results \(\d+\)/ })).toBeVisible();
      }).toPass({ timeout: 10_000 });

      const row = guestSection.getByRole('link', {
        name: /Developer Advocacy, Navigating Tech, & Frontend Dev/
      });
      await expect(row).toHaveCount(1);
      const label = await row.getAttribute('aria-label');
      expect(label, 'guest row aria-label').toBeTruthy();
      expect(label!).toMatch(/^Developer Advocacy, Navigating Tech, & Frontend Dev,/);
      expect(label!).not.toContain('Frontend Dev#');
      await expect(row.getByText(/Frontend Dev#/)).toHaveCount(0);
    });

    test('LinkedIn collaboration link functionality', async ({ page, context }) => {
      await test.step('Test LinkedIn link opens in new tab', async () => {
        await context.route('https://www.linkedin.com/**', (route) => {
          route.fulfill({
            status: 200,
            contentType: 'text/html',
            body: '<html><body>Mocked LinkedIn Page</body></html>'
          });
        });

        const [linkedInPage] = await Promise.all([
          context.waitForEvent('page'),
          page.getByRole('link', { name: 'Get in touch' }).click()
        ]);

        await expect(linkedInPage).toHaveURL('https://www.linkedin.com/in/debbie-obrien');
        await expect(linkedInPage.locator('body')).toContainText('Mocked LinkedIn Page');
      });
    });

    test('responsive layout behavior', async ({ page, isMobile }) => {
      await test.step('Verify responsive design', async () => {
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible();

        if (isMobile) {
          const viewport = page.viewportSize();
          expect(viewport?.width).toBeLessThan(768);
          await expect(page.getByRole('heading', { level: 3, name: 'Want me on your podcast?' })).toBeVisible();
        }
        else {
          await expect.poll(() => page.getByTestId('guest-appearances').locator('ul li').count()).toBe(8);
        }
      });
    });
  });

  test.describe('Tag Filtering', () => {
    test.beforeEach(async ({ page }) => {
      await page.goto('/podcasts');
    });

    test('displays guest list and tags by default', async ({ page }) => {
      await test.step('Verify default state', async () => {
        await expect(page.getByRole('heading', { name: 'Podcasts' })).toBeVisible();

        const tagLinks = page.getByRole('link').filter({ hasText: '#' });
        await expect.poll(() => tagLinks.count(), { timeout: 15000 }).toBeGreaterThan(0);

        await expect.poll(() => page.getByTestId('guest-appearances').locator('ul li').count(), { timeout: 15000 }).toBe(8);
      });
    });

    test('tag filter list contains expected tags', async ({ page }) => {
      await test.step('Verify all tag filters are present', async () => {
        const tagLinks = page.getByRole('link').filter({ hasText: '#' });
        await expect.poll(() => tagLinks.count(), { timeout: 15000 }).toBeGreaterThan(0);

        await expect(page.getByRole('link', { name: '#playwright' }).first()).toBeVisible();
        await expect(page.getByRole('link', { name: '#testing' }).first()).toBeVisible();
        await expect(page.getByRole('link', { name: '#nuxt' }).first()).toBeVisible();
      });
    });

    test('playwright tag page shows all matches as year-grouped rows', async ({ page }) => {
      await test.step('Navigate to playwright tag and verify list', async () => {
        await page.getByRole('link', { name: '#playwright' }).first().click();

        await expect(page).toHaveURL(/\/podcasts\/tags\/playwright\/?$/);
        await expect(page.getByRole('heading', { level: 1 })).toContainText('Playwright');
        await expect(page.getByRole('heading', { level: 2, name: 'Playwright Episodes' })).toBeVisible();

        const guestSection = page.getByTestId('guest-appearances');
        await expect(page.getByTestId('guest-appearances-toggle')).toHaveCount(0);

        const rowCount = await guestSection.locator('ul li').count();
        expect(rowCount).toBeGreaterThan(0);
        expect(rowCount).toBeLessThan(31);

        const yearHeadings = guestSection.getByRole('heading', { level: 3 });
        await expect.poll(() => yearHeadings.count()).toBeGreaterThan(0);

        const rows = guestSection.locator('ul li > a');
        await expect(rows).toHaveCount(rowCount);
        for (const row of await rows.all()) {
          await expect(row.locator('a')).toHaveCount(0);
        }
      });
    });

    test('nuxt tag filter shows only nuxt-related podcasts', async ({ page }) => {
      await test.step('Navigate to nuxt tag and verify filtering', async () => {
        await page.getByRole('link', { name: '#nuxt' }).first().click();

        await expect(page).toHaveURL(/\/podcasts\/tags\/nuxt\/?$/);
        await expect(page.getByRole('heading', { level: 1 })).toContainText('Nuxt');
        await expect(page.getByRole('heading', { level: 2, name: 'Nuxt Episodes' })).toBeVisible();

        const rowCount = await page.getByTestId('guest-appearances').locator('ul li').count();
        expect(rowCount).toBeGreaterThan(0);
      });
    });

    test('bit tag filter shows only bit-related podcasts', async ({ page }) => {
      await test.step('Navigate to bit tag and verify filtering', async () => {
        const bitTagLink = page.getByRole('link', { name: '#bit' });
        const count = await bitTagLink.count();

        if (count > 0) {
          await bitTagLink.first().click();

          await expect(page).toHaveURL(/\/podcasts\/tags\/bit\/?$/);
          await expect(page.getByRole('heading', { level: 1 })).toContainText('Bit');
          await expect(page.getByRole('heading', { level: 2, name: 'Bit Episodes' })).toBeVisible();

          const rowCount = await page.getByTestId('guest-appearances').locator('ul li').count();
          expect(rowCount).toBeGreaterThan(0);
        }
      });
    });

    test('navigation back to main podcasts page works', async ({ page }) => {
      await test.step('Test navigation after using specific tag filter', async () => {
        await page.getByRole('link', { name: '#playwright' }).first().click();
        await expect(page).toHaveURL(/\/podcasts\/tags\/playwright\/?$/);

        await page.getByRole('navigation').getByRole('link', { name: 'Podcasts' }).click();

        await expect(page).toHaveURL(/\/podcasts\/?$/);
        await expect(page.getByRole('heading', { name: 'Podcasts' })).toBeVisible();

        await expect.poll(() =>
          page.getByTestId('guest-appearances').locator('ul li').count()
        ).toBe(8);
      });
    });

    const topics = ['bit', 'dev rel', 'jamstack', 'mentoring', 'nuxt', 'playwright', 'react', 'testing'];

    for (const topic of topics) {
      test(`tag filtering works for ${topic}`, async ({ page, isMobile }) => {
        if (!isMobile) {
          await test.step(`Test ${topic} tag filtering`, async () => {
            const topicLink = page.getByRole('link', { name: `#${topic}` });
            const count = await topicLink.count();
            const topicLabel = topic.replace(/\b\w/g, c => c.toUpperCase());

            if (count > 0) {
              await topicLink.first().click();

              await expect(page).toHaveURL(new RegExp(`/podcasts/tags/${topic.replace(' ', '-')}/?$`));
              await expect(page.getByRole('heading', { level: 1 })).toContainText(topicLabel);
              await expect(page.getByRole('heading', { level: 2, name: `${topicLabel} Episodes` })).toBeVisible();

              await expect.poll(() =>
                page.getByTestId('guest-appearances').locator('ul li').count()
              ).toBeGreaterThan(0);
            }
            else {
              test.skip();
            }
          });
        }
      });
    }
  });

  for (const theme of ['light', 'dark'] as const) {
    for (const width of [1280, 390] as const) {
      test(`axe has no serious/critical violations on /podcasts (${theme}, ${width}px)`, async ({ page }) => {
        await page.setViewportSize({ width, height: width === 390 ? 844 : 800 });
        // Reduced motion keeps .animated-section at full opacity (no reveal
        // fade). Otherwise axe samples mid-transition blends on .tag-chip
        // and fails color-contrast even though settled colors pass WCAG AA.
        await page.emulateMedia({ colorScheme: theme, reducedMotion: 'reduce' });
        await page.goto('/podcasts');
        await expect(page.locator('html')).toHaveClass(new RegExp(`\\b${theme}\\b`));
        await expect.poll(() => page.getByTestId('guest-appearances').locator('ul li').count()).toBe(8);

        const expectedChipColor = theme === 'light' ? 'rgb(55, 65, 81)' : 'rgb(243, 244, 246)';
        await expect(page.locator('.tag-chip--pill').first()).toHaveCSS('color', expectedChipColor);
        await expect.poll(() =>
          page.locator('main .animated-section').evaluateAll(els =>
            els.every(el => getComputedStyle(el).opacity === '1')
          )
        ).toBe(true);

        const results = await new AxeBuilder({ page })
          .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
          .analyze();

        const serious = results.violations.filter(v =>
          v.impact === 'serious' || v.impact === 'critical'
        );
        expect(serious, JSON.stringify(serious, null, 2)).toEqual([]);
      });
    }
  }
});
