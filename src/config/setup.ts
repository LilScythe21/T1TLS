import type { SetupCategory } from "./types";

/**
 * Gaming setup. Edit values freely; remove a category object to drop the
 * whole group from /setup and the homepage teaser.
 * Placeholder values are clearly marked — swap in your real hardware.
 */
export const setup: SetupCategory[] = [
  {
    id: "pc",
    title: "Main PC",
    icon: "cpu",
    specs: [
      { label: "CPU", value: "Add CPU", note: "placeholder" },
      { label: "GPU", value: "Add GPU", note: "placeholder" },
      { label: "Memory", value: "Add RAM", note: "placeholder" },
      { label: "Storage", value: "Add SSD / NVMe", note: "placeholder" },
      { label: "Case & cooling", value: "Add case / cooling", note: "placeholder" },
    ],
  },
  {
    id: "peripherals",
    title: "Peripherals",
    icon: "keyboard",
    specs: [
      { label: "Keyboard", value: "Add keyboard", note: "placeholder" },
      { label: "Mouse", value: "Add mouse", note: "placeholder" },
      { label: "Mousepad", value: "Add mousepad", note: "placeholder" },
      { label: "Controller", value: "Add controller", note: "placeholder" },
    ],
  },
  {
    id: "display",
    title: "Display",
    icon: "monitor",
    specs: [
      { label: "Main monitor", value: "Add monitor", note: "placeholder" },
      { label: "Second monitor", value: "Add monitor", note: "placeholder" },
      { label: "Capture", value: "Add capture card", note: "placeholder" },
    ],
  },
  {
    id: "audio",
    title: "Audio",
    icon: "audio",
    specs: [
      { label: "Headset", value: "Add headset", note: "placeholder" },
      { label: "Microphone", value: "Add microphone", note: "placeholder" },
      { label: "Interface / mixer", value: "Add interface", note: "placeholder" },
    ],
  },
  {
    id: "studio",
    title: "Stream & desk",
    icon: "spark",
    specs: [
      { label: "Camera", value: "Add camera", note: "placeholder" },
      { label: "Lighting", value: "Add key light", note: "placeholder" },
      { label: "Chair", value: "Add chair", note: "placeholder" },
      { label: "Desk", value: "Add desk", note: "placeholder" },
    ],
  },
];

export const setupFootnote =
  "Specs are placeholder entries — edit src/config/setup.ts to publish your real hardware.";
