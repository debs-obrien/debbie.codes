<script setup lang="ts">
import '~/assets/css/cv.css'

const title = 'CV | Debbie O\'Brien'
const description = 'Debbie O\'Brien\'s CV: Developer Advocate and Educator for AI agents and developer tools. Former Principal Technical Program Manager at Microsoft. Read it here or download the PDF.'
const pdfHref = '/debbie-obrien-cv.pdf'
const pdfDownload = 'debbie-obrien-cv.pdf'
const pdfAriaLabel = 'Download PDF, Debbie O\'Brien CV, 2 pages, updated 6 December 2026'

useHead({
  title,
  titleTemplate: '%s',
  meta: [
    { name: 'description', content: description },
    { property: 'og:title', content: title },
    { property: 'og:description', content: description },
    { name: 'twitter:title', content: title },
    { name: 'twitter:description', content: description },
  ],
  link: [{ rel: 'canonical', href: 'https://debbie.codes/cv' }],
})
</script>

<template>
  <main class="cv-page" data-testid="cv-page">
    <header class="cv-head">
      <div class="cv-head-main">
        <h1>CV</h1>
        <p class="cv-name-line">
          <span class="cv-nm">Debbie O'Brien</span>
          <span class="cv-tag">Developer Advocate and Educator for AI agents and developer tools</span>
        </p>
        <p class="cv-meta-line">
          <span>Remote</span>
          <span><a href="https://debbie.codes">debbie.codes</a></span>
          <span><a href="https://www.linkedin.com/in/debbie-obrien">linkedin.com/in/debbie-obrien</a></span>
          <span><a href="https://github.com/debs-obrien">github.com/debs-obrien</a></span>
          <span><a href="https://x.com/debs_obrien">x.com/debs_obrien</a></span>
        </p>
      </div>
      <div id="dl-top">
        <a
          class="cv-btn cv-btn-pill"
          :href="pdfHref"
          :download="pdfDownload"
          :aria-label="pdfAriaLabel"
        >
          <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true" focusable="false">
            <path d="M10 3v9m0 0-3.5-3.5M10 12l3.5-3.5M4 15.5h12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
          </svg>
          Download PDF
        </a>
        <p class="cv-updated">
          Updated <time datetime="2026-12-06">Dec 2026</time>
        </p>
      </div>
    </header>
    <p class="cv-contact-line">
      To get in touch, use <NuxtLink to="/contact">the contact page</NuxtLink>.
    </p>

    <section aria-labelledby="h-summary">
      <h2 id="h-summary">
        Summary
      </h2>
      <p class="cv-lead">
        I help developers adopt AI agents and developer tools by meeting them where they already work, in their coding agents and frameworks. At Microsoft I led developer education and community for Playwright and pushed for the official Playwright MCP server. Today I build with agents, MCP and agent skills every day and teach what I learn through videos, blog posts, talks and workshops, in English and Spanish.
      </p>
      <p class="cv-note">
        Looking for: Developer Relations, Developer Education or DX roles at companies building AI agents, developer tools or testing tools. Remote from Spain, happy to work US hours.
      </p>
    </section>

    <section aria-labelledby="h-exp">
      <h2 id="h-exp">
        Experience
      </h2>

      <article class="cv-role" aria-labelledby="r-zephyr">
        <header class="cv-rh">
          <div>
            <h3 id="r-zephyr">
              Zephyr Cloud <span class="cv-years">(2026)</span>
            </h3>
            <p class="cv-title">
              Platform Engineer, Applied AI
            </p>
          </div>
        </header>
        <ul>
          <li>
            Built a Playwright agent inside Zephyr's AI Platform that drives Playwright over CDP, runs test requests in an embedded browser and returns an HTML report and trace.
          </li>
          <li>
            Wrote 55 pages of end-user documentation with 59 screenshots in four days, using an AI agent and three reusable agent skills. <a href="https://debbie.codes/blog/documenting-product-with-ai-agent">Write-up</a>.
          </li>
          <li>
            Built an agent that tests the real app every hour and files bug reports, and end-to-end chat tests that run without paid model calls. Write-ups: <a href="https://debbie.codes/blog/an-agent-that-hunts-bugs-while-i-sleep">agent bug hunter</a> and <a href="https://debbie.codes/blog/testing-an-ai-product-without-burning-credit">testing without model costs</a>.
          </li>
        </ul>
      </article>

      <article class="cv-role" aria-labelledby="r-block">
        <header class="cv-rh">
          <div>
            <h3 id="r-block">
              Block <span class="cv-years">(2026)</span>
            </h3>
            <p class="cv-title">
              Senior Staff Developer Relations Engineer, Applied AI
            </p>
          </div>
        </header>
        <ul>
          <li>
            Wrote the goose v1.25.0 release blog post and produced its <a href="https://www.youtube.com/watch?v=9tbYbUkvxW0">release video</a> using goose, Remotion and a reusable agent skill. Role ended in a company-wide layoff.
          </li>
        </ul>
      </article>

      <article class="cv-role" aria-labelledby="r-ms">
        <header class="cv-rh">
          <div>
            <h3 id="r-ms">
              Microsoft <span class="cv-years">(2022 to 2025)</span>
            </h3>
            <p class="cv-title">
              Principal Technical Program Manager (Developer Relations)
            </p>
          </div>
        </header>
        <p class="cv-intro">
          Led developer education and community for Playwright, in the Developer Division.
        </p>
        <ul>
          <li>
            Advocated for Playwright end-to-end testing, Playwright MCP and Playwright Agents through talks, documentation and learn content.
          </li>
          <li>
            Pushed for the official Playwright MCP server and created its launch tutorials and demos. By Dec 2025 it had about 24K GitHub stars and 1M weekly npm downloads.
          </li>
          <li>
            Grew Playwright's YouTube channel to 27K subscribers and launched its Discord, which reached 18K members. LinkedIn reached 44K followers, and Playwright's dev.to posts reached 269K views.
          </li>
          <li>
            Built the Playwright Ambassador program, which grew to 10 ambassadors in 5 countries.
          </li>
          <li>
            Weekly npm downloads of Playwright grew from about 570K to over 25M while I led its developer education.
          </li>
        </ul>
      </article>

      <article class="cv-role" aria-labelledby="r-bit">
        <header class="cv-rh">
          <div>
            <h3 id="r-bit">
              Bit <span class="cv-years">(2021 to 2022)</span>
            </h3>
            <p class="cv-title">
              Head Developer Advocate
            </p>
          </div>
        </header>
        <ul>
          <li>
            Advocated for component-driven development through demos built in the product, conference talks, podcasts, video, documentation and community outreach. Talk: <a href="https://www.youtube.com/watch?v=nuDwgjkRNSI">DevFest Nantes 2021</a>.
          </li>
        </ul>
      </article>

      <article class="cv-role" aria-labelledby="r-nuxt">
        <header class="cv-rh">
          <div>
            <h3 id="r-nuxt">
              NuxtLabs <span class="cv-years">(2020 to 2021)</span>
            </h3>
            <p class="cv-title">
              Head of Learning and Developer Advocate
            </p>
          </div>
        </header>
        <ul>
          <li>
            Advocated for Nuxt through documentation, examples, videos, conference talks, podcasts and community outreach. Created the Nuxt Ambassadors program and managed the open source documentation site.
          </li>
        </ul>
      </article>

      <article class="cv-role" aria-labelledby="r-patterson">
        <header class="cv-rh">
          <div>
            <h3 id="r-patterson">
              Patterson Agency <span class="cv-years">(2018 to 2020)</span>
            </h3>
            <p class="cv-title">
              Frontend Tech Lead
            </p>
          </div>
        </header>
        <ul>
          <li>
            Led a team of frontend developers on Vue and Angular projects, gave workshops to clients and applied performance best practices on large projects.
          </li>
        </ul>
      </article>

      <article class="cv-role" aria-labelledby="r-bluekiri">
        <header class="cv-rh">
          <div>
            <h3 id="r-bluekiri">
              Bluekiri <span class="cv-years">(2017 to 2018)</span>
            </h3>
            <p class="cv-title">
              Frontend Architect
            </p>
          </div>
        </header>
        <ul>
          <li>
            Designed modular, scalable front-end architecture and led and mentored a team of front-end developers.
          </li>
        </ul>
      </article>

      <p class="cv-note">
        Also taught and mentored for Vue School, Jamstack Explorers, OpenClassrooms and Treehouse.
      </p>
    </section>

    <section aria-labelledby="h-recent" class="cv-recent">
      <h2 id="h-recent">
        Recent projects
      </h2>
      <ul>
        <li>
          Added <a href="https://debbie.codes/blog/webmcp-on-my-site">WebMCP</a> to debbie.codes, so AI agents that open the site in a browser can use tools on the page to find videos, posts, podcasts and courses.
        </li>
        <li>
          <a href="https://debbie.codes/coffee-with-debbie">Coffee with Debbie</a>, a weekly solo video podcast about life in tech.
        </li>
        <li>
          Built publishing skills in Grok Bot that write YouTube titles, descriptions and posts, publish blog posts, build conference slide decks and make tutorial videos with Remotion.
        </li>
      </ul>
    </section>

    <section aria-labelledby="h-talks">
      <h2 id="h-talks">
        Selected talks
      </h2>
      <ul class="cv-talks">
        <li>
          <span class="cv-ev">Vue Amsterdam 2026</span>
          <span class="cv-tt"><a href="https://www.youtube.com/watch?v=PbC5m-4P4hU">The Agentic Developer: Orchestrating AI Workflows with MCPs</a></span>
        </li>
        <li>
          <span class="cv-ev">NDC 2026</span>
          <span class="cv-tt"><a href="https://www.youtube.com/watch?v=Numb52aJkJw">Supercharged Testing: AI-Powered Workflows with Playwright + MCP</a></span>
        </li>
        <li>
          <span class="cv-ev">Microsoft Build 2025</span>
          <span class="cv-tt"><a href="https://www.youtube.com/watch?v=zyOJfGtJ3Rw">Advanced Playwright Debugging and Test Resilience</a></span>
        </li>
        <li>
          <span class="cv-ev">Azure Dev Summit 2025</span>
          <span class="cv-tt"><a href="https://www.youtube.com/watch?v=-7o0S1V4lKg">From Prompt to Context Engineering</a></span>
        </li>
        <li>
          <span class="cv-ev">Frontend Nation 2025</span>
          <span class="cv-tt"><a href="https://www.youtube.com/watch?v=rrrklkDzQ1M">AI-Powered Debugging and Browser Automation with Playwright MCP</a></span>
        </li>
        <li>
          <span class="cv-ev">MiduConf 2022</span>
          <span class="cv-tt"><a href="https://www.youtube.com/watch?v=WlDkXteR8io">Aprende Tests End to End con Playwright (in Spanish)</a></span>
        </li>
      </ul>
      <p class="cv-note">
        Speaking at conferences since 2018. Full list: <a href="https://debbie.codes/videos/tags/conference-talk">debbie.codes/videos/tags/conference-talk</a>
      </p>
    </section>

    <section aria-labelledby="h-skills">
      <h2 id="h-skills">
        Skills
      </h2>
      <dl class="cv-skills">
        <div>
          <dt>Developer education</dt>
          <dd>videos, blog posts, talks, workshops, documentation, sample code</dd>
        </div>
        <div>
          <dt>AI and testing</dt>
          <dd>agents, MCP, agent skills, Playwright, end-to-end testing</dd>
        </div>
        <div>
          <dt>Engineering</dt>
          <dd>TypeScript, JavaScript, React, Vue, Nuxt, CSS, web performance</dd>
        </div>
        <div>
          <dt>Languages</dt>
          <dd>English, Spanish (talks and workshops in both)</dd>
        </div>
      </dl>
    </section>

    <section aria-labelledby="h-awards">
      <h2 id="h-awards">
        Awards and recognition
      </h2>
      <ul>
        <li>Google Developer Expert, web technologies, 2019 to present</li>
        <li>Former Microsoft MVP, awarded 2020</li>
        <li>GitHub Star alumni</li>
        <li>Cloudinary Media Developer Expert</li>
        <li>Anthropic certificates, March 2026: Claude Code in Action, Building with the Claude API, Introduction to Model Context Protocol, Introduction to agent skills</li>
      </ul>
    </section>

    <section aria-labelledby="h-edu">
      <h2 id="h-edu">
        Education
      </h2>
      <p>
        <strong>University of Dundee</strong>, Postgraduate, 2016 to 2018
      </p>
    </section>

    <div id="dl-end" class="cv-dl-close">
      <a
        class="cv-btn cv-btn-pill"
        :href="pdfHref"
        :download="pdfDownload"
        :aria-label="pdfAriaLabel"
      >
        <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true" focusable="false">
          <path d="M10 3v9m0 0-3.5-3.5M10 12l3.5-3.5M4 15.5h12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
        </svg>
        Download PDF
      </a>
      <p class="cv-updated">
        Updated <time datetime="2026-12-06">Dec 2026</time>
      </p>
      <p class="cv-contact-line">
        To get in touch, use <NuxtLink to="/contact">the contact page</NuxtLink>.
      </p>
    </div>
  </main>
</template>
