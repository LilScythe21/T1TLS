# T1TLS — Gaming Portfolio & Link Hub

A Japanese-inspired, single-destination portfolio and link hub for the creator **T1TLS**.
Built with Astro, TypeScript and Tailwind CSS — fully static, fast and deployment-ready.

## Stack

- [Astro](https://astro.build) 5 — static site generation, zero-JS by default
- [TypeScript](https://www.typescriptlang.org) (strict mode)
- [Tailwind CSS](https://tailwindcss.com) 4 — theme tokens defined in `src/styles/global.css`
- [Simple Icons](https://simpleicons.org) — official brand glyphs (CC0)
- [Fontsource](https://fontsource.org) — self-hosted fonts (Shippori Mincho, Zen Kaku Gothic New)

No frameworks, no analytics, no backend.

## Commands

| Command           | Action                                     |
| ----------------- | ------------------------------------------ |
| `npm install`     | Install dependencies                       |
| `npm run dev`     | Start local dev server at `localhost:4321` |
| `npm run build`   | Production build to `./dist/`              |
| `npm run preview` | Preview the production build locally       |
| `npm run check`   | Type-check all `.astro`/`.ts` files        |
| `npm run lint`    | Prettier check                             |
| `npm run format`  | Prettier write                             |
| `npm run assets`  | Regenerate `public/og.png` + touch icon    |

## Editing your content

Everything on the site is generated from files in **`src/config/`** — you should never
need to touch a component to change content.

| File                      | Controls                                                         |
| ------------------------- | ---------------------------------------------------------------- |
| `src/config/site.ts`      | Site name, metadata, navigation, homepage section toggles        |
| `src/config/profile.ts`   | Name, handle, avatar, tagline, status, about, contact, community |
| `src/config/links.ts`     | Every social link card (order = display order)                   |
| `src/config/portfolio.ts` | Portfolio highlights (achievements, milestones)                  |
| `src/config/projects.ts`  | Project cards                                                    |
| `src/config/setup.ts`     | Gaming setup groups and specs                                    |

### Common tasks

**Add a social link** — append an entry to `socialLinks` in `src/config/links.ts`:

```ts
{
  id: "youtube",
  platform: "youtube", // twitch | youtube | tiktok | instagram | x | discord | steam | github
  label: "YouTube",
  description: "Highlights and VOD reviews",
  url: "https://youtube.com/@yourhandle",
  featured: true, // optional — pins the card near the top
}
```

**Set a profile photo** — drop an image into `public/images/` and set
`profile.avatar = "/images/avatar.jpg"` in `src/config/profile.ts`. Without it, a
monogram placeholder is shown.

**Enable/disable homepage sections** — flip flags in `site.sections`
(`links`, `highlights`, `setup`, `about`, `community`, `contact`).

**Replace placeholders** — portfolio highlights, projects and setup specs ship as
clearly labelled placeholders. Replace them with real content; nothing on the site
claims to be a real achievement until you add it.

## Before going live

1. Set the production domain in **two places**: `astro.config.mjs` (`SITE_URL`) and
   `src/config/site.ts` (`site.url`). Also update `public/robots.txt`.
2. Replace placeholder usernames/URLs in `src/config/links.ts` and
   `src/config/profile.ts` (email, Discord invite, location).
3. Regenerate social images after editing `public/social-card.svg`:
   `npm run assets` (produces `public/og.png` and `public/apple-touch-icon.png`).

## Structure

```
src/
├── config/        # ← all site content lives here
├── components/
│   ├── icons/     # PlatformIcon (simple-icons), UiIcon (in-house set)
│   ├── links/     # social link cards
│   ├── portfolio/ # highlight cards
│   ├── projects/  # project cards
│   ├── setup/     # setup groups
│   ├── ui/        # buttons, headings, avatar, page header
│   └── home/      # hero
├── layouts/       # Base.astro — <head>, SEO, reveal script
├── pages/         # /, /portfolio, /setup, /projects, /contact, 404
├── styles/        # Tailwind theme + design system
└── utils/         # link helpers
```

## Design system

- **Palette** — sumi charcoal base (`#0b0b0d`), off-white type (`#f4f1ea`),
  shu-iro vermillion accent (`#e8442f`), muted sakura detail. Tokens live in the
  `@theme` block of `src/styles/global.css`.
- **Type** — Shippori Mincho for display headings, Zen Kaku Gothic New for UI/body,
  both self-hosted with unicode-range subsetting.
- **Motion** — IntersectionObserver scroll reveals, CSS-only transitions, all gated
  behind `prefers-reduced-motion`; content is never hidden when JavaScript is off.
