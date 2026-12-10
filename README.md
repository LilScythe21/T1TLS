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

| Command           | Action                                              |
| ----------------- | --------------------------------------------------- |
| `npm install`     | Install dependencies                                |
| `npm run dev`     | Start local dev server at `localhost:4321`          |
| `npm run build`   | Production build to `./dist/`                       |
| `npm run preview` | Preview the production build locally                |
| `npm run check`   | Type-check all `.astro`/`.ts` files                 |
| `npm run lint`    | Prettier check                                      |
| `npm run format`  | Prettier write                                      |
| `npm run assets`  | Regenerate `public/og.png` + touch icon             |
| `npm run fonts`   | Regenerate `src/styles/fonts.generated.css`         |
| `npm run budgets` | Enforce performance budgets over `dist/`            |
| `npm run og`      | Regenerate per-page social previews into `dist/og/` |
| `npm run studio`  | Open the private Content Studio (see below)         |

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
   `npm run assets`.

## Brand assets

All logo/icon sources live in **`src/assets/brand/`** (`logo-twenty1.png`,
`icon-ls21.png`, `avatar-source.jpg`). `npm run assets` derives every optimized
raster from them: header logo (`public/brand/logo-twenty1.png|.webp`), favicon
PNGs + `public/favicon.ico`, `apple-touch-icon.png`, the homepage avatar
(`public/brand/avatar.jpg`) and `public/og.png`. Swap a source file and re-run
the script — never hand-edit the generated outputs.

## Fonts & performance

**Fonts are generated — do not edit `src/styles/fonts.generated.css`.**
`scripts/generate-fonts.mjs` scans every character actually used under `src/`
and emits only the WOFF2 `@font-face` slices (with `unicode-range`) that cover
them, so browsers download a handful of ~10 kB slices instead of megabytes of
Japanese glyph data. It runs automatically on `npm run dev` and
`npm run build`; any new text you add gets its slices on the next build. A
small safety margin (ASCII, punctuation) is always kept; missing glyphs
degrade gracefully to system fonts.

Other performance measures:

- `npm run build` enforces gzip budgets (`scripts/check-budgets.mjs`):
  CSS ≤ 50 KiB, JS ≤ 100 KiB, HTML ≤ 30 KiB/page, zero third-party scripts.
- Internal links are prefetched on hover (`prefetch` in `astro.config.mjs`).
- `public/_headers` ships immutable caching for hashed `/_astro/*` output and
  security headers (Cloudflare Pages / Netlify compatible).

## Creator platform

### Updates feed

`src/content/updates/*.md` — one Markdown file per update, filename = slug
(`/updates/<slug>`). Frontmatter: `title`, `description` (10–300 chars, used for
SEO and previews), `pubDate`, optional `category` and `cover`, and `draft: true`
to keep a post private. Posts with a future `pubDate` are scheduled — they go
public automatically at the first build after that moment. Published posts are
listed on `/updates`, exposed as RSS at `/rss.xml`, and excluded from sitemap
while private.

### Curated collections

`src/content/collections/*.json` — one file per collection, filename = slug
(`/collections/<slug>`). Shape: `title`, `description`, `visibility`
(`published`/`draft`), and ordered `entries` (`id`, `title`, `url`,
`description?`, `active`). Only `http(s)` URLs are accepted.

### Favorites

Visitors can save updates, collections and collection links with the heart
button. Stored only in their browser (`localStorage`, versioned schema,
validated on read) — no accounts, no tracking, nothing is sent to the server.
Saved items appear on `/favorites`.

### Social previews

Every published update and collection gets its own 1200×630 PNG preview,
generated at build time from the actual content into `dist/og/`. Pages without
one fall back to the default `public/og.png` card.

### Content Studio (superseded by the Control Center)

```bash
npm run studio
```

A private administration interface for the content above: dashboard, updates
editor (draft/publish/schedule), collections editor (entries, visibility),
preview of the built site, and a Publish action that commits and pushes content
so the hosting rebuild picks it up.

The studio binds to `127.0.0.1` only and is protected by a random session token
printed in the terminal (stored in `.studio/`, git-ignored). It never runs on
and is never reachable from the public website; credentials live only on your
machine.

### Control Center

The same command now opens the full **T1TLS Control Center** — a 20-feature
administration platform organized in five groups:

1. **Dashboard** — customizable widget dashboard, system health monitor,
   admin notification center.
2. **Content** — updates & collections with a real publishing workflow
   (draft → review → approved → published → archived), bulk actions, version
   history with diff/restore, page & section flags, media library with usage
   tracking and WebP conversion, translation inventory.
3. **Security** — owner/viewer RBAC, session manager, login security monitor,
   emergency lockdown.
4. **Operations** — maintenance mode (with honest static-hosting limits),
   feature flags, link integrity scanner, scheduled tasks.
5. **Advanced** — data-store inspector, release history (git-based, no
   fabricated deploy status), verified backup/restore, audit log with export.

All state lives in `.studio/` (git-ignored): `audit.jsonl`, `notifications.json`,
`security.jsonl`, `preferences.json`, `tasks.json`, backups under
`.studio/backups/`, content snapshots under `.studio/history/`.

Known limits, stated honestly: scheduled tasks run only while the studio is
open; production maintenance enforcement is blocked by static hosting (a
ready-made `maintenance.html` is exported instead); there is no SQL database,
so the data panel inspects the file-based store; deployment status is never
faked — push via the Releases panel and verify in Cloudflare.

## Structure

```
src/
├── config/        # ← static site content lives here
├── content/       # ← studio-managed content: updates (md) + collections (json)
├── components/
│   ├── icons/     # PlatformIcon (simple-icons), UiIcon (in-house set)
│   ├── links/     # social link cards
│   ├── portfolio/ # highlight cards
│   ├── projects/  # project cards
│   ├── setup/     # setup groups
│   ├── ui/        # buttons, headings, avatar, page header
│   ├── updates/   # update cards
│   ├── collections/ # collection cards
│   └── home/      # hero
├── layouts/       # Base.astro — <head>, SEO, reveal script
├── pages/         # /, /portfolio, /setup, /projects, /updates, /collections,
│                  # /favorites, /contact, /rss.xml, 404, 500
├── scripts/       # favorites.ts, recovery.ts — client-side modules
├── styles/        # Tailwind theme + design system
└── utils/         # link helpers
```

## Page transitions

The site opens directly into the homepage — no entry intro. A cinematic brand
sequence — **"Twenty1 The Last Berserk" / 最後の狂戦士** — plays as the transition
between page navigations. It is built into the site architecture (no separate
transition page, no stored visit state):

- **Astro `<ClientRouter />`** handles client-side navigation (no full reloads,
  correct back/forward history, direct URLs work).
- **Motion engine** (`src/components/brand/BrandIntro.astro`): all animation runs
  on the native Web Animations API — cancelable, GPU-friendly (opacity/transform
  only), zero bundle cost. The overlay persists via `transition:persist`.
- **Visual treatment**: a pure black (`#000000`) overlay — off-white serif
  title, subtle grey Japanese subtitle, thin vermillion separator. No glow,
  gradients, or colored lighting; the browser `theme-color` matches so there is
  no brightness flash at any resolution.
- **Adaptive profiles** (`desktop / tablet / mobile`) pick durations from viewport
  size, device memory, CPU cores, connection quality (Save-Data / 2G) and a one-shot
  frame-rate sample during the first transition; slow sessions are downgraded
  automatically for the rest of the visit.
- **Adaptive contexts**: internal navigation uses a shorter sequence; rapid
  repeated navigation and back/forward get compressed timings (~60 %) with the
  latest destination winning.
- **Content-aware reveals**: the destination's entrance is chosen per route —
  homepage lifts in cinematically, portfolio/projects/setup get restrained
  staggered card reveals (max 6 items), everything else a consistent fade.
- **Robustness**: generation counters cancel superseded sequences, a watchdog and
  `visibilitychange`/`pagehide` handlers release the overlay, scroll is locked
  only while covered, loader errors propagate after release, and a 7 s inline
  failsafe un-gates content if scripts never load.
- **Accessibility**: `prefers-reduced-motion` disables the overlay entirely
  (instant swaps, no gating), and `main` receives focus after each navigation
  for screen-reader context.

Edit the wording in `src/config/site.ts` (`site.brand`) and the timing table
(`TIMINGS`) in `BrandIntro.astro`.

## Design system

- **Palette** — sumi charcoal base (`#0b0b0d`), off-white type (`#f4f1ea`),
  shu-iro vermillion accent (`#e8442f`), muted sakura detail. Tokens live in the
  `@theme` block of `src/styles/global.css`.
- **Type** — Shippori Mincho for display headings, Zen Kaku Gothic New for UI/body,
  both self-hosted with unicode-range subsetting.
- **Motion** — IntersectionObserver scroll reveals, CSS-only transitions, all gated
  behind `prefers-reduced-motion`; content is never hidden when JavaScript is off.
