import rss from "@astrojs/rss";
import { getCollection } from "astro:content";
import { site } from "@config";

export async function GET(context) {
  const now = new Date();
  const updates = (await getCollection("updates"))
    .filter((u) => !u.data.draft && u.data.status === "published" && u.data.pubDate <= now)
    .sort((a, b) => b.data.pubDate.valueOf() - a.data.pubDate.valueOf());

  return rss({
    title: `${site.name} — Updates`,
    description: `News, announcements and progress notes from ${site.brand.title}.`,
    site: context.site,
    items: updates.map((update) => ({
      title: update.data.title,
      description: update.data.description,
      pubDate: update.data.pubDate,
      link: `/updates/${update.id}/`,
      categories: update.data.category ? [update.data.category] : [],
    })),
    customData: "<language>en</language>",
  });
}
