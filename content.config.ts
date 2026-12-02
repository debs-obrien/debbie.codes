import { defineCollection, defineContentConfig, z } from '@nuxt/content'

export default defineContentConfig({
  collections: {
    blog: defineCollection({
      source: 'blog/*.md',
      type: 'page',
      schema: z.object({
        tags: z.array(z.string()),
        image: z.string().optional(),
        date: z.string(),
        title: z.string(),
        description: z.string(),
        provider: z.string().optional(),
        url: z.string().url().optional(),
        ogImage: z.string().optional(),
        /** Optional companion YouTube ID; rendered at the end of the post template. */
        video: z.string().optional(),
        published: z.boolean(),
        canonical: z.string().url().optional(),
        featured: z.boolean().optional(),
        /** Whole minutes; set at parse time (see content:file:afterParse). */
        readingMinutes: z.number().optional(),
      }),
    }),
    courses: defineCollection({
      source: 'courses/*.md',
      type: 'page',
      schema: z.object({
        title: z.string(),
        date: z.string(),
        description: z.string(),
        url: z.string().url(),
        image: z.string(),
        provider: z.string().optional(),
        tags: z.array(z.string()),
        platform: z.string(),
      }),
    }),
    openSource: defineCollection({
      source: 'open-source/*.md',
      type: 'page',
      schema: z.object({
        title: z.string(),
        date: z.string(),
        description: z.string(),
        url: z.string().url(),
        image: z.string(),
        tags: z.array(z.string()),
      }),
    }),
    podcasts: defineCollection({
      source: 'podcasts/*.md',
      type: 'page',
      schema: z.object({
        title: z.string(),
        date: z.string(),
        description: z.string(),
        url: z.string().url(),
        image: z.string(),
        tags: z.array(z.string()),
        host: z.string(),
        provider: z.string().optional(),
        featured: z.boolean().optional(),
      }),
    }),
    tips: defineCollection({
      source: 'tips/*.md',
      type: 'page',
      schema: z.object({
        title: z.string(),
        date: z.string(),
        description: z.string(),
        tags: z.array(z.string()),
      }),
    }),
    videos: defineCollection({
      source: 'videos/*.md',
      type: 'page',
      schema: z.object({
        title: z.string(),
        date: z.string(),
        description: z.string(),
        video: z.string(),
        start: z.number().optional(),
        tags: z.array(z.string()),
        host: z.string().optional(),
        conference: z.string().optional(),
        chapters: z.array(z.object({
          time: z.number(),
          title: z.string(),
        })).optional(),
        image: z.string(),
        featured: z.boolean().optional(),
        featuredOrder: z.number().optional(),
      }),
    }),
    about: defineCollection({
      source: 'about.md',
      type: 'page',
      schema: z.object({
        title: z.string(),
      }),
    }),
    prompts: defineCollection({
      source: 'prompts/*.yml',
      type: 'data',
      schema: z.object({
        slug: z.string(),
        title: z.string(),
        prompt: z.string(),
        bot: z.string(),
        outcome: z.string(),
        tags: z.array(z.string()),
        tweetUrl: z.string().url().optional(),
        date: z.string(),
        featured: z.boolean().optional(),
        note: z.string().optional(),
        proof: z.object({
          url: z.string().url(),
          viewsLabel: z.string().optional(),
          elon: z.enum(['quoted', 'reposted', 'liked']).optional(),
          elonUrl: z.string().url().optional(),
        }).optional(),
      }),
    }),
  },
})
