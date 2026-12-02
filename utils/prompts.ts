/** Stable file order for same-date tie-break (newest-first cohorts listed first). */
export const PROMPT_FILE_ORDER = [
  'test-run-blog-material',
  'rethink-bot-team',
  'review-routines',
  'interview-me',
  'check-usage',
  'old-photo-to-life',
  'inbox-tag-routine',
  'claim-inbox',
  'improve-one-thing',
  'update-job-descriptions',
  'one-thing-a-day',
  'improve-token-usage',
  'channels',
  'write-job-descriptions',
  'morning-podcast',
  'meeting-link',
  'chief-of-staff-setup',
] as const

export type PromptTag = string

export type PromptElonKind = 'quoted' | 'reposted' | 'liked'

export interface PromptProof {
  url: string
  viewsLabel?: string
  elon?: PromptElonKind
  elonUrl?: string
}

export interface PromptItem {
  slug: string
  title: string
  prompt: string
  bot: string
  outcome: string
  tags: string[]
  tweetUrl?: string
  date: string
  featured?: boolean
  note?: string | null
  proof?: PromptProof | null
}

export function capitalizeTag(tag: string): string {
  if (!tag)
    return ''
  return tag.charAt(0).toUpperCase() + tag.slice(1).toLowerCase()
}

export function sendToLabel(bot: string): string {
  if (bot === 'chief of staff')
    return 'your chief of staff'
  if (bot === 'Grok Bot')
    return 'any bot'
  return bot
}

export function elonProofLabel(elon: PromptElonKind): string {
  if (elon === 'quoted')
    return 'Quoted by Elon Musk'
  if (elon === 'reposted')
    return 'Reposted by Elon Musk'
  return 'Liked by Elon Musk'
}

/** Accessible name for the views/proof source link (avoid doubled "on X"). */
export function viewsProofAriaLabel(label: string): string {
  const trimmed = label.trim()
  if (/^from my x article$/i.test(trimmed))
    return 'Read my X article (opens X)'
  if (/^from my reply on x$/i.test(trimmed))
    return 'Read my reply on X (opens X)'
  if (/^i asked this on x too$/i.test(trimmed))
    return 'View my post on X (opens X)'
  if (/^i shared this tip on x$/i.test(trimmed))
    return 'View my tip on X (opens X)'
  if (/ views on X$/i.test(trimmed)) {
    const views = trimmed.replace(/\s+views on X$/i, '')
    return `${views} views, view my post on X`
  }
  if (/\bon X\b/i.test(trimmed))
    return trimmed
  return `${trimmed} (opens X)`
}

/** Accessible name for the Elon proof link (avoid doubled "on X"). */
export function elonProofAriaLabel(elon: PromptElonKind): string {
  if (elon === 'quoted')
    return 'Elon Musk\'s quote post on X'
  if (elon === 'reposted')
    return 'View my post on X, reposted by Elon Musk'
  return 'View my post on X, liked by Elon Musk'
}

export function elonProofHref(proof: PromptProof): string {
  if (proof.elon === 'quoted' && proof.elonUrl)
    return proof.elonUrl
  return proof.url
}

export function promptFileIndex(slug: string): number {
  const index = PROMPT_FILE_ORDER.indexOf(slug as typeof PROMPT_FILE_ORDER[number])
  return index === -1 ? Number.MAX_SAFE_INTEGER : index
}

/** Featured first, then newest date, then JSON file order for ties. */
export function sortPrompts(items: PromptItem[]): PromptItem[] {
  return [...items].sort((a, b) => {
    if (a.featured && !b.featured)
      return -1
    if (!a.featured && b.featured)
      return 1
    const byDate = b.date.localeCompare(a.date)
    if (byDate !== 0)
      return byDate
    return promptFileIndex(a.slug) - promptFileIndex(b.slug)
  })
}

export function derivePromptChips(items: PromptItem[]): Array<{ tag: string, label: string, count: number }> {
  const counts = new Map<string, number>()
  for (const item of items) {
    for (const tag of item.tags) {
      const key = tag.toLowerCase()
      counts.set(key, (counts.get(key) || 0) + 1)
    }
  }
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([tag, count]) => ({ tag, label: capitalizeTag(tag), count }))
}
