<script setup lang="ts">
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
} from '~/utils/cv-content'
import '~/assets/css/cv.css'

useHead({
  title: cvMeta.pageTitle,
  titleTemplate: '%s',
  meta: [
    { name: 'description', content: cvMeta.description },
    { property: 'og:title', content: cvMeta.pageTitle },
    { property: 'og:description', content: cvMeta.description },
    { name: 'twitter:title', content: cvMeta.pageTitle },
    { name: 'twitter:description', content: cvMeta.description },
  ],
  link: [
    { rel: 'canonical', href: cvMeta.canonical },
    { rel: 'alternate', type: 'text/markdown', href: cvMeta.markdownPath },
  ],
})
</script>

<template>
  <main class="cv-page" data-testid="cv-page">
    <header class="cv-head">
      <div class="cv-head-main">
        <h1>CV</h1>
        <p class="cv-name-line">
          <span class="cv-nm">{{ cvProfile.name }}</span>
          <span class="cv-tag">{{ cvProfile.headline }}</span>
        </p>
        <p class="cv-meta-line">
          <span>{{ cvProfile.location }}</span>
          <span v-for="link in cvProfile.links" :key="link.href">
            <a :href="link.href">{{ link.label }}</a>
          </span>
        </p>
      </div>
      <div id="dl-top">
        <a
          class="cv-btn cv-btn-pill"
          :href="cvMeta.pdfHref"
          :download="cvMeta.pdfDownload"
          :aria-label="cvMeta.pdfAriaLabel"
        >
          <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true" focusable="false">
            <path d="M10 3v9m0 0-3.5-3.5M10 12l3.5-3.5M4 15.5h12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
          </svg>
          Download PDF
        </a>
        <p class="cv-updated">
          Updated <time :datetime="cvMeta.updatedIso">{{ cvMeta.updatedLabel }}</time>
        </p>
      </div>
    </header>
    <p class="cv-contact-line">
      <CvInlineText :parts="cvProfile.contactNoteParts" nuxt />
    </p>

    <section aria-labelledby="h-summary">
      <h2 id="h-summary">
        Summary
      </h2>
      <p class="cv-lead">
        {{ cvSummary.lead }}
      </p>
      <p class="cv-note">
        {{ cvSummary.lookingFor }}
      </p>
    </section>

    <section aria-labelledby="h-exp">
      <h2 id="h-exp">
        Experience
      </h2>

      <article
        v-for="role in cvExperience"
        :key="role.id"
        class="cv-role"
        :aria-labelledby="`r-${role.id}`"
      >
        <header class="cv-rh">
          <div>
            <h3 :id="`r-${role.id}`">
              {{ role.company }} <span class="cv-years">{{ role.years }}</span>
            </h3>
            <p class="cv-title">
              {{ role.title }}
            </p>
          </div>
        </header>
        <p v-if="role.intro" class="cv-intro">
          {{ role.intro }}
        </p>
        <ul>
          <li v-for="(bullet, bulletIndex) in role.bullets" :key="bulletIndex">
            <CvInlineText :parts="bullet" />
          </li>
        </ul>
      </article>

      <p class="cv-note">
        {{ cvExperienceNote }}
      </p>
    </section>

    <section aria-labelledby="h-recent" class="cv-recent">
      <h2 id="h-recent">
        Recent projects
      </h2>
      <ul>
        <li v-for="(project, projectIndex) in cvRecentProjects" :key="projectIndex">
          <CvInlineText :parts="project" />
        </li>
      </ul>
    </section>

    <section aria-labelledby="h-talks">
      <h2 id="h-talks">
        Selected talks
      </h2>
      <ul class="cv-talks">
        <li v-for="talk in cvTalks" :key="talk.href">
          <span class="cv-ev">{{ talk.event }}</span>
          <span class="cv-tt"><a :href="talk.href">{{ talk.title }}</a></span>
        </li>
      </ul>
      <p class="cv-note">
        <CvInlineText :parts="cvTalksNoteParts" />
      </p>
    </section>

    <section aria-labelledby="h-skills">
      <h2 id="h-skills">
        Skills
      </h2>
      <dl class="cv-skills">
        <div v-for="skill in cvSkills" :key="skill.label">
          <dt>{{ skill.label }}</dt>
          <dd>{{ skill.detail }}</dd>
        </div>
      </dl>
    </section>

    <section aria-labelledby="h-awards">
      <h2 id="h-awards">
        Awards and recognition
      </h2>
      <ul>
        <li v-for="award in cvAwards" :key="award">
          {{ award }}
        </li>
      </ul>
    </section>

    <section aria-labelledby="h-edu">
      <h2 id="h-edu">
        Education
      </h2>
      <p>
        <strong>{{ cvEducation.school }}</strong>, {{ cvEducation.detail }}
      </p>
    </section>

    <div id="dl-end" class="cv-dl-close">
      <a
        class="cv-btn cv-btn-pill"
        :href="cvMeta.pdfHref"
        :download="cvMeta.pdfDownload"
        :aria-label="cvMeta.pdfAriaLabel"
      >
        <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true" focusable="false">
          <path d="M10 3v9m0 0-3.5-3.5M10 12l3.5-3.5M4 15.5h12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
        </svg>
        Download PDF
      </a>
      <p class="cv-updated">
        Updated <time :datetime="cvMeta.updatedIso">{{ cvMeta.updatedLabel }}</time>
      </p>
      <p class="cv-contact-line">
        <CvInlineText :parts="cvProfile.contactNoteParts" nuxt />
      </p>
    </div>
  </main>
</template>
