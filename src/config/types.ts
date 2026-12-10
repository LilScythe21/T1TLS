export type PlatformKey =
  "twitch" | "youtube" | "tiktok" | "instagram" | "x" | "discord" | "steam" | "github";

export type IconKey =
  | PlatformKey
  | "cpu"
  | "monitor"
  | "keyboard"
  | "mouse"
  | "audio"
  | "network"
  | "spark"
  | "arrow-right"
  | "arrow-up-right"
  | "mail"
  | "pin"
  | "download";

export type UiIconKey = Exclude<IconKey, PlatformKey>;

export interface CtaLink {
  label: string;
  href: string;
  external?: boolean;
}

export interface SocialLink {
  id: string;
  platform: PlatformKey;
  label: string;
  description: string;
  url: string;
  featured?: boolean;
}

export interface Highlight {
  title: string;
  category: string;
  description: string;
  tags: string[];
  url?: string;
  image?: string;
  year?: string;
}

export interface Project {
  title: string;
  summary: string;
  tags: string[];
  url?: string;
  year?: string;
  status?: string;
}

export interface SetupSpec {
  label: string;
  value: string;
  note?: string;
}

export interface SetupCategory {
  id: string;
  title: string;
  icon: UiIconKey;
  specs: SetupSpec[];
}

export interface ContactMethod {
  label: string;
  value: string;
  href: string;
  icon: UiIconKey;
  note?: string;
}
