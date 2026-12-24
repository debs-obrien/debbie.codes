import { expect, test } from './fixtures';

test.describe('Homepage JSON-LD', () => {
  test('emits WebSite and Person JSON-LD without independent wording', async ({ page }) => {
    await page.goto('/');

    await expect(page.getByRole('heading', { name: 'Debbie O\'Brien', exact: true })).toBeVisible();

    const jsonLd = await page.locator('script[type="application/ld+json"]').evaluateAll((nodes) => {
      return nodes
        .map((node) => {
          try {
            return JSON.parse(node.textContent || '');
          }
          catch {
            return null;
          }
        })
        .filter(Boolean);
    });

    const graphEntry = jsonLd.find((entry: { '@graph'?: unknown[] }) => Array.isArray(entry?.['@graph']));
    const nodes = graphEntry
      ? (graphEntry as { '@graph': Record<string, unknown>[] })['@graph']
      : jsonLd as Record<string, unknown>[];

    const person = nodes.find(entry => entry?.['@type'] === 'Person');
    const website = nodes.find(entry => entry?.['@type'] === 'WebSite');

    expect(person, 'expected a Person JSON-LD block').toBeTruthy();
    expect(website, 'expected a WebSite JSON-LD block').toBeTruthy();

    expect(person).toMatchObject({
      '@type': 'Person',
      '@id': 'https://debbie.codes/#person',
      'name': 'Debbie O\'Brien',
      'url': 'https://debbie.codes',
      'jobTitle': 'Developer Educator',
      'image': 'https://debbie.codes/images/debbie-thumb.webp'
    });
    expect(Array.isArray(person!.sameAs)).toBe(true);
    expect(person!.sameAs).toEqual(expect.arrayContaining([
      'https://www.linkedin.com/in/debbie-obrien',
      'https://x.com/debs_obrien',
      'https://github.com/debs-obrien',
      'https://www.youtube.com/c/DebbieOBrien'
    ]));
    expect(Array.isArray(person!.knowsAbout)).toBe(true);

    expect(website).toMatchObject({
      '@type': 'WebSite',
      'name': 'Debbie Codes',
      'url': 'https://debbie.codes',
      'author': { '@id': 'https://debbie.codes/#person' }
    });
    expect(typeof website!.description).toBe('string');
    expect(website!.description).toMatch(/Developer Educator/);

    const serialized = JSON.stringify(jsonLd);
    expect(serialized.toLowerCase()).not.toContain('independent');
  });
});
