import { defineCollection, z } from "astro:content";
import { glob } from "astro/loaders";

/**
 * Creator content model.
 *
 * Updates are Markdown files, curated collections are JSON files — both live
 * in the repository, are edited through the Content Studio (`npm run studio`)
 * and become static pages at build time. Filenames are the public slugs.
 */

const updates = defineCollection({
  loader: glob({ pattern: "**/*.md", base: "./src/content/updates" }),
  schema: z.object({
    title: z.string().min(3).max(120),
    description: z.string().min(10).max(300),
    pubDate: z.coerce.date(),
    category: z.string().min(2).max(40).optional(),
    cover: z.string().optional(),
    draft: z.boolean().default(false),
    status: z
      .enum(["draft", "review", "approved", "published", "archived", "rejected"])
      .default("published"),
  }),
});

const curated = defineCollection({
  loader: glob({ pattern: "**/*.json", base: "./src/content/collections" }),
  schema: z.object({
    title: z.string().min(2).max(80),
    description: z.string().max(300).default(""),
    visibility: z.enum(["published", "draft"]).default("published"),
    entries: z
      .array(
        z.object({
          id: z.string().min(1).max(80),
          title: z.string().min(1).max(120),
          url: z.string().url(),
          description: z.string().max(300).optional(),
          active: z.boolean().default(true),
        }),
      )
      .default([]),
    createdAt: z.coerce.date().default(() => new Date()),
    updatedAt: z.coerce.date().default(() => new Date()),
  }),
});

export const collections = { updates, curated };
