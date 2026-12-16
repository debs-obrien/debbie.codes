import process from 'node:process'
import { fileURLToPath } from 'node:url'
import { generateContentIndex } from './scripts/generate-content-index.mjs'
import { generateSitemap } from './scripts/generate-sitemap.mjs'
import { buildHostingRouteRules } from './scripts/hosting-route-rules.mjs'
import { DEFAULT_WEBMCP_OT_CHROME } from './utils/origin-trial'
import { calculateReadingTime, extractTextFromContent } from './utils/reading-time'
import { NETLIFY_REMOTE_IMAGE_HOSTS } from './utils/remote-images'
import { githubDarkAa, githubLightAa } from './utils/shiki-aa-themes'

// Static public/sitemap.xml - avoids Netlify Function/SQLite 500s for /sitemap.xml.
generateSitemap()
// Static public/webmcp/content-index.json and public/llms*.txt.
const contentIndex = generateContentIndex()
const blogMarkdownRoutes = contentIndex.markdownRoutes || []
const blogYearRoutes = contentIndex.yearRoutes || []
const blogItems = (contentIndex.items || []).filter(item => item.type === 'blog')
const isHostProduction = process.env.CONTEXT === 'production'
  || process.env.VERCEL_ENV === 'production'
const ogDeliveryModule = fileURLToPath(
  new URL('./utils/og-image-netlify-delivery.ts', import.meta.url),
)
// Redirect routeRules omitted on Netlify generate - would emit meta-refresh
// HTML that shadows public/_redirects 301s (breaks preview redirect tests).
const hostingRouteRules = buildHostingRouteRules({
  blogItems,
  includeRedirects: false,
})
// Netlify: auto → netlifyImageCdn. Override with NUXT_IMAGE_PROVIDER when needed.
const imageProvider = process.env.NUXT_IMAGE_PROVIDER || 'auto'

export default defineNuxtConfig({
  srcDir: '.',
  // Isolated dirs for scripts/check-origin-trial.mjs so a production generate
  // never rebuilds the shared .nuxt / .output used by `nuxt dev` / Playwright.
  ...(process.env.NUXT_OT_BUILD_DIR ? { buildDir: process.env.NUXT_OT_BUILD_DIR } : {}),

  alias: {
    '#og-delivery': ogDeliveryModule,
  },

  // Pin canonical host so previews never bake a preview hostname into HTML.
  site: {
    url: 'https://debbie.codes',
    name: 'Debbie Codes',
  },

  // Dedicated local port for this Nuxt app (avoid 3000/3001 conflicts)
  devServer: {
    port: 8000,
    host: '127.0.0.1',
  },

  modules: [
    '@nuxtjs/robots',
    '@nuxt/image',
    '@nuxtjs/tailwindcss',
    '@nuxtjs/color-mode',
    '@nuxt/content',
  ],

  robots: {
    sitemap: 'https://debbie.codes/sitemap.xml',
    // Comment for agents + empty Disallow (same shape as production robots.txt).
    groups: [
      {
        userAgent: '*',
        comment: ['LLM context: https://debbie.codes/llms.txt'],
        disallow: [''],
      },
    ],
  },

  colorMode: {
    classSuffix: '',
    preference: 'system', // default value of $colorMode.preference
    fallback: 'dark',
  },

  css: [
    '~/assets/css/main.css',
    '~/node_modules/lite-youtube-embed/src/lite-yt-embed.css',
  ],

  image: {
    provider: imageProvider,
    cloudinary: {
      baseURL: 'https://res.cloudinary.com/debsobrien/image/upload/',
      modifiers: {
        format: 'auto',
        quality: 'auto',
      },
    },
    imgix: {
      baseURL: 'https://images.unsplash.com/',
    },
    presets: {
      blog: {
        modifiers: {
          format: 'webp',
          fit: 'cover',
          quality: '80',
        },
      },
    },
    // IPX local-dev allowlist - match Netlify `remote_images` hosts (utils/remote-images.ts).
    // Unsplash uses the imgix provider (not domains). YouTube thumbs stay plain <img>.
    domains: [...NETLIFY_REMOTE_IMAGE_HOSTS, 'res.cloudinary.com'],
    // Netlify Image CDN: force WebP via fm=webp.
    format: ['webp'],
    quality: 80,
    // Keep screens aligned with real layout breakpoints used in `sizes`.
    // Drop unused ultra-wide widths that only inflate srcset.
    screens: {
      xs: 320,
      sm: 640,
      md: 768,
      lg: 1024,
      xl: 1280,
    },
  },

  content: {
    preview: {
      api: 'https://api.nuxt.studio',
    },
    // Nuxt Content v3 reads highlight under build.markdown (not content.highlight).
    build: {
      markdown: {
        highlight: {
          // github-light/dark with only AA-failing token foregrounds patched
          // for our #f8f9fa / #1e1e1e pre backgrounds (see utils/shiki-aa-themes.ts).
          theme: {
            default: githubLightAa,
            dark: githubDarkAa,
          },
        },
      },
    },
  },

  build: {
    transpile: ['lite-youtube'],
  },

  hooks: {
    // Store whole minutes on blog items so list queries can select readingMinutes
    // without loading full bodies (cards were falling back to description → 1 min).
    'content:file:afterParse': (ctx) => {
      if (ctx.collection?.name !== 'blog')
        return
      const text = extractTextFromContent(ctx.content.body)
        || (typeof ctx.content.description === 'string' ? ctx.content.description : '')
        || ''
      ctx.content.readingMinutes = calculateReadingTime(text)
    },
    // Dynamic import stays behind document.modelContext, but Nuxt still emits
    // prefetch for async plugin chunks. Disable prefetch/preload for WebMCP utils.
    // Do not use manualChunks for utils/webmcp: that pulled shared homepage modules
    // into the tools chunk and made / statically import it for every visitor.
    'build:manifest': (manifest) => {
      for (const item of Object.values(manifest)) {
        const src = item.src || ''
        if (src.includes('utils/webmcp')) {
          item.prefetch = false
          item.preload = false
        }
      }
    },
  },

  vue: {
    compilerOptions: {
      isCustomElement: tag => ['lite-youtube', 'elevenlabs-convai'].includes(tag),
    },
  },

  compatibilityDate: '2025-03-13',

  // Prefer interaction prefetch over visibility - listing pages otherwise
  // fire dozens of payload prefetches for every in-viewport NuxtLink.
  experimental: {
    defaults: {
      nuxtLink: {
        prefetchOn: { visibility: false, interaction: true },
      },
    },
  },

  runtimeConfig: {
    public: {
      // Social images via Netlify Image CDN (see utils/og-image-netlify-delivery.ts).
      ogImageHost: 'netlify',
      // /hire-me voice widget (public agent id; origin-allowlisted for debbie.codes).
      hireMeAgentId: process.env.HIRE_ME_AGENT_ID || 'agent_8801m5yfwzgpf61szvhj0mj0v5fv',
      // Default is the live debbie.codes WebMCP Chrome token (utils/origin-trial.ts).
      // NUXT_PUBLIC_WEBMCP_OT_CHROME overrides. webmcpOtRender is baked at
      // build time so production HTML keeps the meta after client hydration.
      webmcpOtChrome: process.env.NUXT_PUBLIC_WEBMCP_OT_CHROME || DEFAULT_WEBMCP_OT_CHROME,
      webmcpOtRender: process.env.NUXT_PUBLIC_WEBMCP_OT_RENDER
        ?? (isHostProduction ? '1' : '0'),
      // Same production gate as webmcpOtRender - bake at generate so
      // deploy previews and local dev never emit the Cloudflare beacon.
      cfWebAnalytics: isHostProduction ? '1' : '0',
      // Build-time git SHA for publish smoke (Netlify COMMIT_REF, else CI SHA).
      // Emitted as <meta name="debbie-git-sha"> so smoke can wait for the
      // exact merge commit without a Netlify API token.
      gitSha: process.env.COMMIT_REF || process.env.GITHUB_SHA || '',
    },
  },

  nitro: {
    // Preset auto-detected. Do not hardcode.
    ...(process.env.NUXT_OT_OUTPUT_DIR
      ? { output: { dir: process.env.NUXT_OT_OUTPUT_DIR } }
      : {}),
    // Bundle blog sources so Accept middleware can render markdown when the
    // prerendered `.md` fetch is unavailable (Netlify edge rewrites to static
    // files instead).
    serverAssets: [
      {
        baseName: 'blog-md',
        dir: 'content/blog',
      },
    ],
    // Headers + markdown Accept rules from scripts/hosting-route-rules.mjs.
    // Redirects stay in public/_redirects (Netlify); do not emit redirect
    // routeRules here or generate writes meta-refresh HTML that shadows 301s.
    routeRules: hostingRouteRules,
    prerender: {
      // Without crawlLinks only the explicit routes below prerender; match
      // `nuxt generate` crawl used on Netlify.
      crawlLinks: true,
      // Prefer completing the static publish (public/ assets, including
      // sitemap.xml + _redirects) over failing the whole generate on
      // unrelated IPX image fetch errors during crawl.
      failOnError: false,
      // `/` must be listed for non-static builds (Nuxt only auto-adds it when
      // nitro.static). Markdown + year archives still need explicit routes
      // (crawl alone only reaches recent-year chips / linked HTML).
      // robots.txt is emitted by @nuxtjs/robots.
      // `/404.html` must be listed on `nuxt build`: Nuxt only auto-adds it
      // when nitro.static (`nuxt generate`). Prerendering that path writes the SPA
      // shell with site chrome + @nuxtjs/robots noindex (Netlify generate parity).
      // A fake 404 seed path does NOT write 404.html - Nitro skips failed routes.
      routes: ['/', '/feed.xml', '/robots.txt', '/404.html', ...blogMarkdownRoutes, ...blogYearRoutes],
      // Write /blog.html instead of /blog/index.html so Netlify serves the
      // canonical no-slash URL (used by canonical tags, sitemap and links)
      // directly instead of 301-redirecting /blog -> /blog/ first.
      autoSubfolderIndex: false,
    },
  },
})
