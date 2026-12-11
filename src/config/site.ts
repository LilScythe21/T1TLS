export const site = {
  /** Production origin — used for canonical URLs, Open Graph and the sitemap. Keep in sync with astro.config.mjs */
  url: "https://t1tls.pages.dev",
  name: "T1TLS",
  monogram: "T1",
  title: "T1TLS — Gaming Portfolio & Links",
  titleTemplate: "%s — T1TLS",
  description:
    "Official link hub and gaming portfolio of T1TLS — live streams, videos, competitive play, projects and setup, all in one place.",
  locale: "en",
  /** Signature brand sequence shown by the page transitions. */
  brand: {
    title: "Twenty1 The Last Berserk",
    jp: "最後の狂戦士",
  },
  /** Display language of the Japanese accent text used across the layout. */
  jpAccent: "ポートフォリオ",
  nav: [
    { label: "Home", href: "/" },
    { label: "Portfolio", href: "/portfolio" },
    { label: "Setup", href: "/setup" },
    { label: "Projects", href: "/projects" },
    { label: "Updates", href: "/updates" },
    { label: "Collections", href: "/collections" },
    { label: "Favorites", href: "/favorites" },
    { label: "Mouse Tester", href: "/mouse-tester" },
    { label: "Contact", href: "/contact" },
  ],
  copyright: "T1TLS. All rights reserved.",
  /**
   * Homepage section visibility. Set a flag to `false` to remove that section
   * from the homepage without touching any component code.
   */
  sections: {
    links: true,
    highlights: true,
    setup: true,
    about: true,
    community: false,
    contact: false,
  },
} as const;

export type Site = typeof site;
