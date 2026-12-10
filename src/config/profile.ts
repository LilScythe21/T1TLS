export const profile = {
  /** Display name used in the hero, footer and metadata. */
  name: "T1TLS",
  handle: "@t1tls",
  monogram: "T1",
  /**
   * Path to the profile photo, relative to `/public` (e.g. "/brand/avatar.jpg").
   * Leave `null` to use the built-in monogram avatar placeholder.
   */
  avatar: "/brand/avatar.jpg",
  tagline: "Competitive FPS player · Variety streamer",
  intro:
    "Competitive FPS player and content creator. Live most evenings — ranked grinds, scrims with the team, and the occasional variety night.",
  location: "Tunisia",
  /** Online status pill shown in the hero. */
  status: {
    show: true,
    online: true,
    label: "Online — schedule in Discord",
  },
  /** Platform promoted above the social links. */
  featuredPlatform: {
    platform: "twitch" as const,
    label: "Watch live on Twitch",
    url: "https://www.twitch.tv/t1tls",
  },
  /** Hero call-to-action buttons. */
  ctas: {
    primary: { label: "Watch the stream", href: "https://www.twitch.tv/t1tls" },
    secondary: { label: "All links", href: "#links" },
  },
  /** Short bio paragraphs used in the About section and the /contact page. */
  about: [
    "T1TLS is the competitive handle of a Tunisian FPS player and streamer, based in Tunisia. What started as ranked queue clips turned into a nightly stream, a growing community, and a spot in the starting roster of an amateur team.",
    "Expect ranked pushes, VOD reviews, aim routines and the honest chaos of a variety stream after midnight. This hub collects everything worth clicking — streams, videos, socials, gear and projects.",
    "If the Japanese-inspired look feels personal, that is because it is: Japan is my favourite country to visit and home to the tech places I love most. The site's whole identity is a nod to that.",
  ],
  /** Placeholder values — replace with real details. */
  contact: {
    email: "ryn20@tuta.io",
    responseTime: "Usually replies within 1–2 days",
    businessNote:
      "For sponsorships, collabs and tournament invites, use the email above with a short brief.",
  },
  community: {
    title: "Join the community",
    description:
      "The Discord server is home base: stream schedules, scrims LFG, clip channel and giveaway announcements.",
    url: "https://discord.gg/t1tls",
    ctaLabel: "Open Discord invite",
  },
};
