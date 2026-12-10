/**
 * Generates all raster brand assets from the originals in `src/assets/brand/`.
 *
 * Sources of truth (edit these, then run `npm run assets`):
 *   - logo-twenty1.png   header wordmark (white on transparent)
 *   - icon-ls21.png      LS21 icon -> favicons / touch icon
 *   - avatar-source.jpg  homepage avatar portrait
 *   - ../public/social-card.svg  social preview card (og.png)
 *
 * Outputs:
 *   public/brand/logo-twenty1.png|webp   header logo (h=96, 2x+ retina)
 *   public/brand/icon-ls21-{16,32,48}.png
 *   public/favicon.ico                   16 + 32 + 48 (PNG-in-ICO)
 *   public/apple-touch-icon.png          180x180 on ink background
 *   public/brand/avatar.jpg              400x400 square crop
 *   public/og.png                        1200x630 social card
 */
import { existsSync } from "node:fs";
import { readFile, writeFile } from "node:fs/promises";

const LOGO_SRC = "src/assets/brand/logo-twenty1.png";
const ICON_SRC = "src/assets/brand/icon-ls21.png";
const AVATAR_SRC = "src/assets/brand/avatar-source.jpg";
const CARD_SRC = "public/social-card.svg";
const INK = { r: 11, g: 11, b: 13, alpha: 1 };

async function trimmed(source) {
  const { default: sharp } = await import("sharp");
  return sharp(source).trim().toBuffer();
}

async function brandPngs() {
  const { default: sharp } = await import("sharp");
  if (!existsSync(LOGO_SRC) || !existsSync(ICON_SRC) || !existsSync(AVATAR_SRC)) {
    console.error(
      "missing brand sources in src/assets/brand/ — see scripts/generate-assets.mjs header",
    );
    process.exit(1);
  }

  const logo = await trimmed(LOGO_SRC);
  const logoMeta = await sharp(logo).metadata();
  const logoH = 96;
  const logoW = Math.round((logoMeta.width / logoMeta.height) * logoH);
  const logoPng = await sharp(logo)
    .resize(logoW, logoH, { fit: "inside" })
    .png({ compressionLevel: 9 })
    .toBuffer();
  const logoWebp = await sharp(logo)
    .resize(logoW, logoH, { fit: "inside" })
    .webp({ quality: 90, alphaQuality: 90 })
    .toBuffer();
  await writeFile("public/brand/logo-twenty1.png", logoPng);
  await writeFile("public/brand/logo-twenty1.webp", logoWebp);
  console.log(
    `generated public/brand/logo-twenty1.png (${logoW}x${logoH}, ${(logoPng.length / 1024).toFixed(1)} kB) + .webp`,
  );

  const icon = await trimmed(ICON_SRC);
  for (const size of [16, 32, 48]) {
    const png = await sharp(icon)
      .resize(size, size, { fit: "inside" })
      .sharpen({ sigma: 1, m1: 0.5, m2: 2 })
      .png({ compressionLevel: 9 })
      .toBuffer();
    await writeFile(`public/brand/icon-ls21-${size}.png`, png);
  }
  console.log("generated public/brand/icon-ls21-{16,32,48}.png");

  const icoSizes = [16, 32, 48];
  const icoPngs = await Promise.all(
    icoSizes.map((s) =>
      sharp(icon)
        .resize(s, s, { fit: "inside" })
        .sharpen({ sigma: 1, m1: 0.5, m2: 2 })
        .png({ compressionLevel: 9 })
        .toBuffer(),
    ),
  );
  await writeFile("public/favicon.ico", buildIco(icoSizes, icoPngs));
  console.log("generated public/favicon.ico (16+32+48)");

  const touch = await sharp(icon)
    .resize(160, 160, { fit: "inside" })
    .sharpen({ sigma: 1, m1: 0.5, m2: 2 })
    .extend({ top: 10, bottom: 10, left: 10, right: 10, background: INK })
    .flatten({ background: INK })
    .png({ compressionLevel: 9 })
    .toBuffer();
  await writeFile("public/apple-touch-icon.png", touch);
  console.log(
    `generated public/apple-touch-icon.png (180x180, ${(touch.length / 1024).toFixed(1)} kB)`,
  );

  const avatar = await sharp(AVATAR_SRC)
    .resize(400, 400, { fit: "cover", position: "centre" })
    .jpeg({ quality: 85, mozjpeg: true })
    .toBuffer();
  await writeFile("public/brand/avatar.jpg", avatar);
  console.log(
    `generated public/brand/avatar.jpg (400x400, ${(avatar.length / 1024).toFixed(1)} kB)`,
  );

  await pwaIcons(icon);
}

/**
 * PWA application icons generated from the LS21 icon source.
 * `any` variants fill an 86% stage on solid black; `maskable` variants keep
 * the artwork inside the 80% safe zone so launchers can crop freely.
 */
async function pwaIcons(icon) {
  const { default: sharp } = await import("sharp");
  const artwork = await sharp(icon).trim().toBuffer();

  for (const size of [192, 512]) {
    for (const purpose of ["any", "maskable"]) {
      // Fit the wide LS21 mark inside a square stage. Maskable stays within
      // the 80% safe-zone circle; `any` uses a slightly larger stage.
      const box = Math.round(size * (purpose === "any" ? 0.92 : 0.8));
      const art = await sharp(artwork)
        .resize(box, box, { fit: "inside" })
        .sharpen({ sigma: 1, m1: 0.5, m2: 2 })
        .png()
        .toBuffer();
      const png = await sharp({
        create: {
          width: size,
          height: size,
          channels: 4,
          background: { r: 0, g: 0, b: 0, alpha: 1 },
        },
      })
        .composite([{ input: art, gravity: "centre" }])
        .png({ compressionLevel: 9 })
        .toBuffer();
      const name =
        purpose === "any"
          ? `public/brand/icon-${size}.png`
          : `public/brand/icon-maskable-${size}.png`;
      await writeFile(name, png);
    }
  }
  console.log(`generated public/brand/icon-{192,512}.png + icon-maskable-{192,512}.png`);
}

function buildIco(sizes, pngs) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(sizes.length, 4);
  const entries = [];
  let offset = 6 + sizes.length * 16;
  for (let i = 0; i < sizes.length; i++) {
    const size = sizes[i];
    const entry = Buffer.alloc(16);
    entry.writeUInt8(size === 256 ? 0 : size, 0);
    entry.writeUInt8(size === 256 ? 0 : size, 1);
    entry.writeUInt8(0, 2);
    entry.writeUInt8(0, 3);
    entry.writeUInt16LE(1, 4);
    entry.writeUInt16LE(32, 6);
    entry.writeUInt32LE(pngs[i].length, 8);
    entry.writeUInt32LE(offset, 12);
    entries.push(entry);
    offset += pngs[i].length;
  }
  return Buffer.concat([header, ...entries, ...pngs]);
}

async function socialCard() {
  if (!existsSync(CARD_SRC)) {
    console.warn(`missing ${CARD_SRC} — skipping og.png`);
    return;
  }
  const { default: sharp } = await import("sharp");
  const card = await readFile(CARD_SRC, "utf8");
  const png = await sharp(Buffer.from(card), { density: 144 })
    .resize(1200, 630)
    .png({ compressionLevel: 9 })
    .toBuffer();
  await writeFile("public/og.png", png);
  console.log(`generated public/og.png (${(png.length / 1024).toFixed(1)} kB)`);
}

try {
  await brandPngs();
  await socialCard();
} catch (error) {
  console.warn(
    "Could not generate raster assets (sharp unavailable). Run `npm install` first, then `npm run assets`.",
  );
  console.warn(String(error));
  process.exit(1);
}
