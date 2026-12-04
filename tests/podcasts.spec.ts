import { expect, test } from './fixtures';

test.describe('Podcasts Page', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/podcasts');
  });

  test.describe('Page Layout and Content', () => {
    test('displays podcast page with correct structure and content', async ({ page }) => {
      await test.step('Verify page title and description', async () => {
        await expect(page.getByRole('heading', { level: 1 })).toHaveText('Podcasts');
        await expect(page.getByRole('heading', {
          name: 'Developer Advocacy, Navigating Tech, & Frontend Dev',
          exact: true
        })).toBeVisible();
        await expect(page.getByRole('heading', {
          name: 'Developer Advocacy, Navigating Tech, & Frontend Dev#'
        })).toHaveCount(0);
      });

      await test.step('Verify guest appearances section', async () => {
        await expect(page.getByRole('heading', { level: 2, name: 'Guest appearances' })).toBeVisible();
      });

      await test.step('Verify guest booking section', async () => {
        await expect(page.getByRole('heading', { level: 3, name: 'Want me on your podcast?' })).toBeVisible();
        await expect(page.getByRole('link', { name: 'Get in touch' })).toHaveAttribute('href', 'https://www.linkedin.com/in/debbie-obrien');
        await expect(page.getByText('I\'m still happy to join other shows for conversations about testing, DevRel and AI.')).toBeVisible();
      });
    });

    test('displays correct number of podcast cards', async ({ page }) => {
      await test.step('Count podcast episodes', async () => {
        // Poll rather than a one-shot count(): on a cold load the article
        // cards hydrate progressively, so an immediate read can catch a
        // partial list.
        await expect.poll(() => page.getByRole('article').count(), { timeout: 15000 }).toBeGreaterThan(30);
      });
    });

    test('podcast cards display correctly', async ({ page }) => {
      await test.step('Verify podcast card structure', async () => {
        // Wait for podcast cards to load
        await expect.poll(() => page.getByRole('article').count()).toBeGreaterThan(25);

        // First guest appearance card (My show is a section, not an article)
        const firstCard = page.getByRole('article').first();

        // Each card should have a heading (episode title)
        await expect(firstCard.getByRole('heading', { level: 3 })).toBeVisible();

        // Each card should have a date
        await expect(firstCard.locator('time')).toBeVisible();
      });
    });

    test('podcast titles and metadata display correctly', async ({ page }) => {
      await test.step('Verify podcast card content', async () => {
        // First guest appearance card (My show is a section, not an article)
        const firstCard = page.getByRole('article').first();

        const title = firstCard.getByRole('heading', { level: 3 });
        await expect(title).toBeVisible();
        const titleText = await title.textContent();
        expect(titleText?.length).toBeGreaterThan(0);

        const dateElement = firstCard.locator('time');
        await expect(dateElement).toBeVisible();
      });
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

          // On mobile, still should have the main heading and guest booking section
          await expect(page.getByRole('heading', { level: 3, name: 'Want me on your podcast?' })).toBeVisible();
        }
        else {
          const podcastCards = page.getByRole('article');
          await expect(podcastCards.first()).toBeVisible();

          // Should have multiple cards visible on desktop
          const count = await podcastCards.count();
          expect(count).toBeGreaterThan(25);
        }
      });
    });
  });

  test.describe('Tag Filtering', () => {
    test.beforeEach(async ({ page }) => {
      await page.goto('/podcasts');
    });

    test('displays all podcasts by default', async ({ page }) => {
      await test.step('Verify default state', async () => {
        await expect(page.getByRole('heading', { name: 'Podcasts' })).toBeVisible();

        // Check for tag links (they are displayed as simple links, not in a list).
        // Poll rather than one-shot count(): on a cold load these hydrate
        // progressively, so an immediate read can catch a partial/empty list.
        const tagLinks = page.getByRole('link').filter({ hasText: '#' });
        await expect.poll(() => tagLinks.count(), { timeout: 15000 }).toBeGreaterThan(0);

        // Check if we have podcast articles
        const articles = page.getByRole('article');
        await expect.poll(() => articles.count(), { timeout: 15000 }).toBeGreaterThan(25);
      });
    });

    test('tag filter list contains expected tags', async ({ page }) => {
      await test.step('Verify all tag filters are present', async () => {
        // Tags are displayed as NuxtLink components with # prefix, not in a list structure.
        // Poll rather than a one-shot count(): on a cold load the tag links
        // hydrate progressively, so an immediate read can catch an empty list.
        const tagLinks = page.getByRole('link').filter({ hasText: '#' });
        await expect.poll(() => tagLinks.count(), { timeout: 15000 }).toBeGreaterThan(0);

        // Check for some common tags that should exist (using .first() for strict mode)
        await expect(page.getByRole('link', { name: '#playwright' }).first()).toBeVisible();
        await expect(page.getByRole('link', { name: '#testing' }).first()).toBeVisible();
        await expect(page.getByRole('link', { name: '#nuxt' }).first()).toBeVisible();
      });
    });

    test('playwright tag filter shows only playwright-related podcasts', async ({ page }) => {
      await test.step('Navigate to playwright tag and verify filtering', async () => {
        await page.getByRole('link', { name: '#playwright' }).first().click();

        await expect(page).toHaveURL(/\/podcasts\/tags\/playwright\/?$/);
        await expect(page.getByRole('heading', { level: 1 })).toContainText('playwright');
        await expect(page.getByRole('heading', { level: 2, name: 'playwright Episodes' })).toBeVisible();

        const articles = page.getByRole('article');
        const count = await articles.count();

        expect(count).toBeLessThan(31); // Should be less than total
        expect(count).toBeGreaterThan(0);
      });
    });

    test('nuxt tag filter shows only nuxt-related podcasts', async ({ page }) => {
      await test.step('Navigate to nuxt tag and verify filtering', async () => {
        await page.getByRole('link', { name: '#nuxt' }).first().click();

        await expect(page).toHaveURL(/\/podcasts\/tags\/nuxt\/?$/);
        await expect(page.getByRole('heading', { level: 1 })).toContainText('nuxt');
        await expect(page.getByRole('heading', { level: 2, name: 'nuxt Episodes' })).toBeVisible();

        const articles = page.getByRole('article');
        const count = await articles.count();
        expect(count).toBeGreaterThan(0);
      });
    });

    test('bit tag filter shows only bit-related podcasts', async ({ page }) => {
      await test.step('Navigate to bit tag and verify filtering', async () => {
        // Check if bit tag exists, skip if not
        const bitTagLink = page.getByRole('link', { name: '#bit' });
        const count = await bitTagLink.count();

        if (count > 0) {
          await bitTagLink.first().click();

          await expect(page).toHaveURL(/\/podcasts\/tags\/bit\/?$/);
          await expect(page.getByRole('heading', { level: 1 })).toContainText('bit');
          await expect(page.getByRole('heading', { level: 2, name: 'bit Episodes' })).toBeVisible();

          const articles = page.getByRole('article');
          const articleCount = await articles.count();
          expect(articleCount).toBeGreaterThan(0);
        }
      });
    });

    test('navigation back to main podcasts page works', async ({ page }) => {
      await test.step('Test navigation after using specific tag filter', async () => {
        await page.getByRole('link', { name: '#playwright' }).first().click();
        await expect(page).toHaveURL(/\/podcasts\/tags\/playwright\/?$/);

        // Navigate back to main podcasts page using the navigation link (not footer)
        await page.getByRole('navigation').getByRole('link', { name: 'Podcasts' }).click();

        await expect(page).toHaveURL(/\/podcasts\/?$/);
        await expect(page.getByRole('heading', { name: 'Podcasts' })).toBeVisible();

        // Wait for all articles to load
        await expect.poll(() =>
          page.getByRole('article').count()
        ).toBeGreaterThan(25);
      });
    });

    // Parameterized test for all topics
    const topics = ['bit', 'dev rel', 'jamstack', 'mentoring', 'nuxt', 'playwright', 'react', 'testing'];

    for (const topic of topics) {
      test(`tag filtering works for ${topic}`, async ({ page, isMobile }) => {
      // Skip filtering tests on mobile as the UI might be different
        if (!isMobile) {
          await test.step(`Test ${topic} tag filtering`, async () => {
          // Check if the tag link exists
            const topicLink = page.getByRole('link', { name: `#${topic}` });
            const count = await topicLink.count();

            if (count > 0) {
              await topicLink.first().click();

              await expect(page).toHaveURL(new RegExp(`/podcasts/tags/${topic.replace(' ', '-')}/?$`));
              await expect(page.getByRole('heading', { level: 1 })).toContainText(topic);

              // Use more specific heading selector to avoid strict mode violations
              await expect(page.getByRole('heading', { level: 2, name: `${topic} Episodes` })).toBeVisible();

              // Should have at least one article
              const articles = page.getByRole('article');
              await expect.poll(() => articles.count()).toBeGreaterThan(0);
            }
            else {
              test.skip();
            }
          });
        }
      });
    }
  });
});
