import type { UndergroundSection } from "./types";

/**
 * THE UNDERGROUND — brands, independent creators and the DIY / modding scene.
 * Every entry below is an editable placeholder — replace the sample content
 * with real brands, creators and projects. Set `url` to make a card link out,
 * `image` to replace the pattern header with a real visual, and `status` to
 * show what the entry is currently doing (e.g. "Open commissions").
 */
export const underground: UndergroundSection[] = [
  {
    id: "brands",
    title: "Underground Brands",
    jp: "地下ブランド",
    lead: "Small-batch gear and apparel labels building outside the mainstream — pads, keys, boards and merch made by the scene, for the scene.",
    entries: [
      {
        name: "Add the first underground brand",
        category: "Brand",
        description:
          "Placeholder entry — a boutique peripheral or apparel label worth spotlighting: what they make, what runs, and where to buy.",
        tags: ["Gear", "Replace me"],
        status: "Independent",
      },
      {
        name: "Add a small-batch accessory label",
        category: "Brand",
        description:
          "Placeholder entry — mousepads, cables, keycaps or desk mats produced in limited runs by an independent maker.",
        tags: ["Accessories", "Replace me"],
        status: "Limited runs",
      },
      {
        name: "Add a community merch project",
        category: "Brand",
        description:
          "Placeholder entry — drops, pre-orders and collabs from labels inside the community rather than outside it.",
        tags: ["Merch", "Replace me"],
        status: "Drops",
      },
    ],
  },
  {
    id: "creators",
    title: "Independent Creators",
    jp: "個人クリエイター",
    lead: "Solo designers, artists, editors and builders grinding without a label — people whose work deserves a signal boost.",
    entries: [
      {
        name: "Add the first independent creator",
        category: "Creator",
        description:
          "Placeholder entry — an artist, editor or designer in the scene: what they make, where they post and how to support them.",
        tags: ["Art", "Replace me"],
        status: "Open commissions",
      },
      {
        name: "Add a video or motion editor",
        category: "Creator",
        description:
          "Placeholder entry — montage editors, thumbnail artists and clip channel operators shaping how the scene looks.",
        tags: ["Video", "Replace me"],
        status: "Booking",
      },
      {
        name: "Add a builder or coder",
        category: "Creator",
        description:
          "Placeholder entry — tool developers, web builders and firmware contributors shipping free work for the community.",
        tags: ["Tools", "Replace me"],
        status: "Open source",
      },
    ],
  },
  {
    id: "diy",
    title: "DIY & Modding Scene",
    jp: "自作・改造",
    lead: "Hand-built boards, springs, skates, grip tape and firmware — the mods and guides that keep the gear culture alive.",
    entries: [
      {
        name: "Add a featured DIY project",
        category: "DIY",
        description:
          "Placeholder entry — a hand-wired board, a custom pad or a full build log, with the parts list and the process.",
        tags: ["Build", "Replace me"],
        status: "Build log",
      },
      {
        name: "Add a mod guide or tutorial",
        category: "Guide",
        description:
          "Placeholder entry — step-by-step mods: tape, film, lube, bungees and grip work, written by and for the scene.",
        tags: ["Guide", "Replace me"],
        status: "Guide",
      },
      {
        name: "Add a firmware or software mod",
        category: "Modding",
        description:
          "Placeholder entry — custom firmware, DPI curves, layout tools and community software that push stock hardware further.",
        tags: ["Firmware", "Replace me"],
        status: "Open source",
      },
    ],
  },
];
