import type { SetupCategory } from "./types";

/**
 * Gaming setup. Edit values freely; remove a category object to drop the
 * whole group from /setup and the homepage teaser.
 * Entries still marked "placeholder" await real hardware.
 */
export const setup: SetupCategory[] = [
  {
    id: "pc",
    title: "Main PC",
    icon: "cpu",
    specs: [
      { label: "CPU", value: "Intel Core i5-10400F" },
      { label: "GPU", value: "NVIDIA GeForce RTX 2080 8GB" },
      { label: "Memory", value: "16GB RAM" },
      { label: "Storage", value: "Add SSD / NVMe", note: "placeholder" },
      { label: "Case", value: "XPG VALOR MESH" },
      { label: "CPU cooling", value: "Fox Spirit AIO 240" },
    ],
  },
  {
    id: "peripherals",
    title: "Peripherals",
    icon: "keyboard",
    specs: [
      { label: "Keyboard", value: "MADLIONS MAD60HE" },
      { label: "Mouse", value: "Endgame Gear OP1 8K V2" },
      { label: "Mousepad", value: "Hitscan Hyperlight X" },
      { label: "Controller", value: "PlayStation 5 DualSense Controller" },
    ],
  },
  {
    id: "display",
    title: "Display",
    icon: "monitor",
    specs: [
      { label: "Main monitor", value: "AOC 27G2G8" },
      { label: "Second monitor", value: "Add monitor", note: "placeholder" },
      { label: "Capture", value: "Add capture card", note: "placeholder" },
    ],
  },
  {
    id: "audio",
    title: "Audio",
    icon: "audio",
    specs: [
      { label: "Headset", value: "Sony INZONE H9 II" },
      { label: "Microphone", value: "Add microphone", note: "placeholder" },
      { label: "Interface / mixer", value: "Add interface", note: "placeholder" },
      { label: "Accessories", value: "Aeperion Chrysolite" },
    ],
  },
  {
    id: "studio",
    title: "Stream & desk",
    icon: "spark",
    specs: [
      { label: "Camera", value: "Logitech C922 Pro Stream" },
      { label: "Lighting", value: "Add key light", note: "placeholder" },
      { label: "Chair", value: "Add chair", note: "placeholder" },
      { label: "Desk", value: "Add desk", note: "placeholder" },
    ],
  },
];

export const setupFootnote =
  "Entries marked placeholder haven't been added yet \u2014 edit src/config/setup.ts to fill them in.";
