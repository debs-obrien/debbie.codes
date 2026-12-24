import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { CONTENT_SECURITY_POLICY, SECURITY_HEADERS } from '../scripts/security-headers.mjs';
import { expect, test } from './fixtures';

const tomlPath = join(process.cwd(), 'netlify.toml');

/** Parse [headers.values] for the first `for = "/*"` block in netlify.toml. */
function siteWideTomlHeaders(toml: string): Record<string, string> {
  const lines = toml.split(/\r?\n/);
  let inStarHeaders = false;
  let inValues = false;
  const headers: Record<string, string> = {};

  for (let i = 0; i < lines.length; i++) {
    const trimmed = lines[i].trim();
    if (trimmed === '[[headers]]') {
      inStarHeaders = false;
      inValues = false;
      continue;
    }
    if (!inStarHeaders && trimmed === 'for = "/*"') {
      inStarHeaders = true;
      continue;
    }
    if (inStarHeaders && trimmed === '[headers.values]') {
      inValues = true;
      continue;
    }
    if (!inValues)
      continue;
    if (trimmed.startsWith('[') || trimmed.startsWith('[['))
      break;
    if (!trimmed || trimmed.startsWith('#'))
      continue;
    const eq = trimmed.indexOf('=');
    if (eq < 0)
      continue;
    const key = trimmed.slice(0, eq).trim();
    let value = trimmed.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"'))
      || (value.startsWith('\'') && value.endsWith('\''))
    ) {
      value = value.slice(1, -1);
    }
    headers[key] = value;
  }

  expect(Object.keys(headers).length, 'netlify.toml [[headers]] for = "/*"').toBeGreaterThan(0);
  return headers;
}

test.describe('Security headers source of truth', () => {
  test('SECURITY_HEADERS includes CSP, nosniff, referrer, frame, and HSTS', () => {
    expect(SECURITY_HEADERS['Content-Security-Policy']).toBe(CONTENT_SECURITY_POLICY);
    expect(SECURITY_HEADERS['X-Content-Type-Options']).toBe('nosniff');
    expect(SECURITY_HEADERS['Referrer-Policy']).toBe('strict-origin-when-cross-origin');
    expect(SECURITY_HEADERS['X-Frame-Options']).toBe('DENY');
    expect(SECURITY_HEADERS['Strict-Transport-Security']).toBe('max-age=31536000');

    const csp = CONTENT_SECURITY_POLICY;
    expect(csp).toContain('object-src \'none\'');
    expect(csp).toContain('base-uri \'self\'');
    expect(csp).toContain('frame-ancestors \'none\'');
    expect(csp).not.toContain('https://res.cloudinary.com');
    expect(csp).toContain('\'wasm-unsafe-eval\'');
    expect(csp).toMatch(/script-src[^;]*https:\/\/www\.youtube\.com/);
    expect(csp).toContain('https://i.ytimg.com');
    expect(csp).toContain('https://www.youtube-nocookie.com');
    expect(csp).toContain('https://unpkg.com');
    expect(csp).toContain('https://api.elevenlabs.io');
    expect(csp).toContain('https://static.cloudflareinsights.com');
    expect(csp).toMatch(/script-src[^;]* blob:/);
    expect(csp).toContain('https://storage.googleapis.com/eleven-public-cdn/');
    expect(csp).toContain(
      'https://cdn.jsdelivr.net/npm/@alexanderolsen/libsamplerate-js@2.1.2/dist/libsamplerate.worklet.js'
    );
  });

  test('netlify.toml /* headers match scripts/security-headers.mjs', () => {
    test.skip(!existsSync(tomlPath), 'netlify.toml not staged on this runner');

    const tomlHeaders = siteWideTomlHeaders(readFileSync(tomlPath, 'utf8'));
    for (const [key, value] of Object.entries(SECURITY_HEADERS)) {
      expect(tomlHeaders[key], `netlify.toml missing ${key}`).toBe(value);
    }
  });

  test('HTTP responses expose the same security headers', async ({ request }) => {
    const response = await request.get('/');
    expect(response.ok()).toBeTruthy();
    const headers = response.headers();

    expect(headers['x-frame-options']?.toLowerCase()).toBe('deny');
    expect(headers['x-content-type-options']?.toLowerCase()).toBe('nosniff');
    expect(headers['referrer-policy']).toBe('strict-origin-when-cross-origin');
    // Source of truth stays max-age only; Netlify edge may append
    // includeSubDomains; preload on *.netlify.app deploy previews.
    expect(headers['strict-transport-security']).toMatch(/^max-age=31536000\b/);
    expect(headers['content-security-policy']).toBe(CONTENT_SECURITY_POLICY);
  });
});
