import { defineConfig } from "astro/config";
import sitemap from "@astrojs/sitemap";
import tailwindcss from "@tailwindcss/vite";

// `site` is used for the sitemap, canonical URLs and Open Graph metadata.
// Replace it with the final production domain.
const SITE_URL = "https://t1tls.example.com";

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
