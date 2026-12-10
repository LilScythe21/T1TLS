import type { SocialLink } from "./types";

/**
 * Every link card across the site is generated from this list.
 * Add, remove or reorder entries here — components update automatically.
 * `featured: true` pins a card at the top of the grid.
 */
export const socialLinks: SocialLink[] = [
  {
    id: "twitch",
    platform: "twitch",
    label: "Twitch",
    description: "Live most evenings from 20:00 JST",
    url: "https://www.twitch.tv/t1tls",
    featured: true,
  },
  {
    id: "youtube",
    platform: "youtube",
    label: "YouTube",
    description: "Highlights, VOD reviews & montages",
    url: "https://www.youtube.com/@t1tls",
    featured: true,
  },
  {
    id: "tiktok",
    platform: "tiktok",
    label: "TikTok",
    description: "Short clips and stream moments",
    url: "https://www.tiktok.com/@t1tls",
  },
  {
    id: "x",
    platform: "x",
    label: "X",
    description: "Announcements and stream alerts",
    url: "https://x.com/t1tls",
  },
  {
    id: "instagram",
    platform: "instagram",
    label: "Instagram",
    description: "Offline life, events and setup shots",
    url: "https://www.instagram.com/t1tls",
  },
  {
    id: "discord",
    platform: "discord",
    label: "Discord",
    description: "Community server — schedules & LFG",
    url: "https://discord.gg/t1tls",
    featured: true,
  },
  {
    id: "steam",
    platform: "steam",
    label: "Steam",
    description: "What I'm playing right now",
    url: "https://steamcommunity.com/id/t1tls",
  },
  {
    id: "github",
    platform: "github",
    label: "GitHub",
    description: "Overlays, tools and stream widgets",
    url: "https://github.com/t1tls",
  },
];
