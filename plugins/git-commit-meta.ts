/**
 * Emit <meta name="debbie-git-sha"> from the bake-time COMMIT_REF / GITHUB_SHA
 * so publish smoke can wait for the production deploy of a specific merge.
 */
export default defineNuxtPlugin(() => {
  const sha = String(useRuntimeConfig().public.gitSha || '').trim()
  if (!sha)
    return

  useHead({
    meta: [
      {
        name: 'debbie-git-sha',
        content: sha,
      },
    ],
  })
})
