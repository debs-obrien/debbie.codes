import { originTrialMeta } from '~/utils/origin-trial'

/**
 * Server-only: Unhead cannot hydrate-match multiple meta[http-equiv] tags
 * (no data-hid for meta), so a universal plugin re-inserts duplicates on the
 * client. Emit once during SSR/generate; leave the tags in the document.
 */
export default defineNuxtPlugin(() => {
  const config = useRuntimeConfig()
  // Baked at build time (see nuxt.config runtimeConfig.public.webmcpOtRender).
  if (String(config.public.webmcpOtRender) !== '1')
    return

  const meta = originTrialMeta(config.public.webmcpOtChrome, config.public.webmcpOtEdge)
  if (meta.length)
    useHead({ meta })
})
