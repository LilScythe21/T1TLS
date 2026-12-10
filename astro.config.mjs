import { defineConfig } from "astro/config";
import sitemap from "@astrojs/sitemap";
import tailwindcss from "@tailwindcss/vite";

// `site` is used for the sitemap, canonical URLs and Open Graph metadata.
// Keep in sync with `site.url` in src/config/site.ts.
const SITE_URL = "https://t1tls.pages.dev";

export default defineConfig({
  site: SITE_URL,
  trailingSlash: "never",
  integrations: [sitemap()],
  prefetch: {
    prefetchAll: true,
    defaultStrategy: "hover",
  },
  vite: {
    plugins: [tailwindcss()],
  },
});
