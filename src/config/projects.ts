import type { Project } from "./types";

/**
 * Selected projects. Replace the sample entries with real work —
 * stream overlays, community tools, maps, videos, anything public.
 * Projects without a `url` render as cards without an external link.
 */
export const projects: Project[] = [
  {
    title: "Stream overlay kit",
    summary:
      "Placeholder entry — describe an overlay pack, alerts setup or OBS scene collection you built for the stream.",
    tags: ["OBS", "Design"],
    status: "In use",
    year: "2025",
  },
  {
    title: "Community clip bot",
    summary:
      "Placeholder entry — describe a Discord bot, widget or automation that supports the community.",
    tags: ["Discord", "Automation"],
    status: "In development",
    year: "2025",
  },
  {
    title: "VOD review series",
    summary:
      "Placeholder entry — describe a recurring series such as ranked VOD breakdowns or coaching sessions.",
    tags: ["YouTube", "Series"],
    status: "Ongoing",
    year: "2025",
  },
];
