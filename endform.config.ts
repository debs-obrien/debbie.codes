import { defineEndformConfig } from 'endform'

/**
 * Endform only ships Playwright test files by default. The Cloudinary content
 * guard spec shells out to scripts/check-content.mjs, which also imports
 * utils/videos.ts and scripts/lib/fs-walk.mjs — list them so remote runners
 * can resolve the spawn.
 */
export default defineEndformConfig({
  additionalFiles: [
    'scripts/check-content.mjs',
    'scripts/lib/fs-walk.mjs',
    'utils/videos.ts',
    'utils/remote-images.ts',
    // Allowlist sync test reads this at runtime (not import-bundled).
    'netlify.toml',
    // Clipboard prompt test compares against this YAML at runtime.
    'content/prompts/chief-of-staff-setup.yml',
    // CV PDF text tests read the committed PDF from disk (not import-bundled).
    'public/debbie-obrien-cv.pdf',
  ],
  // Belt-and-braces: transfer Vercel bypass even if config load order varies.
  // playwright.config.ts also references VERCEL_AUTOMATION_BYPASS_SECRET for
  // extraHTTPHeaders (those win over Endform's own headers when both are set).
  environmentVariables: ['VERCEL_AUTOMATION_BYPASS_SECRET'],
})
