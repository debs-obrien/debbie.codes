/**
 * Site-wide security headers (single source of truth).
 * Consumed by scripts/hosting-route-rules.mjs (Nitro routeRules) and mirrored
 * in netlify.toml [[headers]] for = "/*". Keep those in sync via
 * tests/security-headers.spec.ts.
 *
 * CSP notes (static Netlify, no per-request nonces):
 * - script-src / style-src need 'unsafe-inline' for Nuxt hydration (__NUXT_DATA__),
 *   color-mode init, JSON-LD, and Tailwind/utility inline styles.
 * - img-src covers local + /.netlify/images ('self'), YouTube thumbs, Unsplash
 *   OG/content images, and remote hosts used in published markdown.
 *   Cloudinary is not included: Netlify serves local /images via Image CDN;
 *   /press only uses Cloudinary as an <a href> fl_attachment download (top-level
 *   navigation, not img-src/media-src).
 * - frame-src allows lite-youtube-embed (youtube-nocookie) and youtube.com.
 * - script/connect/media cover Cloudflare Web Analytics (prod only) and the
 *   opt-in ElevenLabs Convai widget on /hire-me (unpkg + elevenlabs APIs).
 */
export const CONTENT_SECURITY_POLICY = [
  'default-src \'self\'',
  'base-uri \'self\'',
  'object-src \'none\'',
  'frame-ancestors \'none\'',
  'form-action \'self\'',
  // Nuxt inline scripts + WASM (Content SQLite) + YouTube iframe API
  // (lite-youtube Safari/mobile) + opt-in Convai + Cloudflare beacon (prod).
  // blob: lets the ElevenLabs Convai widget load its AudioWorklet module
  // (addModule from a blob URL; the widget tries blob: before data:).
  // Exact jsDelivr libsamplerate worklet URL: Firefox mic setup always loads it
  // (no sampleRate in getSupportedConstraints); Chromium skips it. Exact URL
  // kept narrow instead of self-hosting a 2 MB file or allowing the whole CDN.
  'script-src \'self\' \'unsafe-inline\' \'wasm-unsafe-eval\' blob: https://www.youtube.com https://unpkg.com https://static.cloudflareinsights.com https://cdn.jsdelivr.net/npm/@alexanderolsen/libsamplerate-js@2.1.2/dist/libsamplerate.worklet.js',
  // Tailwind / component inline styles; no external stylesheets.
  'style-src \'self\' \'unsafe-inline\'',
  [
    'img-src',
    '\'self\'',
    'data:',
    'blob:',
    'https://i.ytimg.com',
    'https://img.youtube.com',
    'https://images.unsplash.com',
    'https://dev-to-uploads.s3.amazonaws.com',
    'https://raw.githubusercontent.com',
    'https://user-images.githubusercontent.com',
    'https://theaiplatform.app',
    'https://media2.dev.to',
    // Convai widget textures / flags (narrow path, not whole host).
    'https://storage.googleapis.com/eleven-public-cdn/',
  ].join(' '),
  'font-src \'self\' data:',
  [
    'connect-src',
    '\'self\'',
    'https://static.cloudflareinsights.com',
    'https://cloudflareinsights.com',
    'https://unpkg.com',
    'https://api.elevenlabs.io',
    'https://*.elevenlabs.io',
    'wss://*.elevenlabs.io',
  ].join(' '),
  [
    'media-src',
    '\'self\'',
    'blob:',
    'https://*.elevenlabs.io',
  ].join(' '),
  'frame-src \'self\' https://www.youtube-nocookie.com https://www.youtube.com',
  'worker-src \'self\' blob:',
].join('; ')

/** Headers applied to every Netlify / Nitro route (see hosting-route-rules). */
export const SECURITY_HEADERS = {
  'X-Frame-Options': 'DENY',
  'X-XSS-Protection': '1; mode=block',
  // Match live debbie.codes (no preload, no includeSubDomains).
  'Strict-Transport-Security': 'max-age=31536000',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Content-Security-Policy': CONTENT_SECURITY_POLICY,
}
