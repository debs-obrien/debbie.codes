/**
 * Render the shared CV content as agent-facing markdown for /cv.md.
 */
import type { CvInlinePart } from './cv-content'
import {
  cvAwards,
  cvEducation,
  cvExperience,
  cvExperienceNote,
  cvMeta,
  cvProfile,
  cvRecentProjects,
  cvSkills,
  cvSummary,
  cvTalks,
  cvTalksNoteParts,
} from './cv-content'

function absHref(href: string) {
  if (href.startsWith('http://') || href.startsWith('https://'))
    return href
  if (href.startsWith('/'))
    return `https://debbie.codes${href}`
  return href
}

function inlineMarkdown(parts: CvInlinePart[]) {
  return parts.map((part) => {
    if (typeof part === 'string')
      return part
    return `[${part.text}](${absHref(part.href)})`
  }).join('')
}

export function renderCvMarkdown() {
  const lines: string[] = [
    `# ${cvProfile.name}`,
    '',
    cvProfile.headline,
    '',
    `- Location: ${cvProfile.location}`,
    ...cvProfile.links.map(link => `- [${link.label}](${link.href})`),
    `- Canonical: ${cvMeta.canonical}`,
    `- Updated: ${cvMeta.updatedLabel}`,
    `- PDF: [debbie-obrien-cv.pdf](https://debbie.codes${cvMeta.pdfHref})`,
    '',
    inlineMarkdown(cvProfile.contactNoteParts),
    '',
    '## Summary',
    '',
    cvSummary.lead,
    '',
    cvSummary.lookingFor,
    '',
    '## Experience',
    '',
  ]

  for (const role of cvExperience) {
    lines.push(`### ${role.company} ${role.years}`, '', `**${role.title}**`, '')
    if (role.intro)
      lines.push(role.intro, '')
    for (const bullet of role.bullets)
      lines.push(`- ${inlineMarkdown(bullet)}`)
    lines.push('')
  }

  lines.push(cvExperienceNote, '', '## Recent projects', '')
  for (const project of cvRecentProjects)
    lines.push(`- ${inlineMarkdown(project)}`)
  lines.push('', '## Selected talks', '')
  for (const talk of cvTalks)
    lines.push(`- ${talk.event}: [${talk.title}](${talk.href})`)
  lines.push('', inlineMarkdown(cvTalksNoteParts), '', '## Skills', '')
  for (const skill of cvSkills)
    lines.push(`- **${skill.label}**: ${skill.detail}`)
  lines.push('', '## Awards and recognition', '')
  for (const award of cvAwards)
    lines.push(`- ${award}`)
  lines.push(
    '',
    '## Education',
    '',
    `**${cvEducation.school}**, ${cvEducation.detail}`,
    '',
  )

  return `${lines.join('\n').replace(/\n{3,}/g, '\n\n').trim()}\n`
}
