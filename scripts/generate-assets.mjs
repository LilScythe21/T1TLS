import { existsSync } from "node:fs";
import { readFile, writeFile } from "node:fs/promises";

const svgPath = "public/social-card.svg";

async function render(svg, width, height, outFile) {
  const { default: sharp } = await import("sharp");
  const png = await sharp(Buffer.from(svg), { density: 144 })
    .resize(width, height)
    .png({ compressionLevel: 9 })
    .toBuffer();
  await writeFile(outFile, png);
  console.log(`generated ${outFile} (${(png.length / 1024).toFixed(1)} kB)`);
}

if (!existsSync(svgPath)) {
  console.error(`missing ${svgPath}`);
  process.exit(1);
}

try {
  const card = await readFile(svgPath, "utf8");
  await render(card, 1200, 630, "public/og.png");

  const touch = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 180 180">
  <rect width="180" height="180" fill="#e8442f"/>
  <text x="90" y="118" text-anchor="middle" font-family="Georgia, 'Times New Roman', serif" font-weight="700" font-size="72" fill="#f4f1ea">T1</text>
</svg>`;
  await render(touch, 180, 180, "public/apple-touch-icon.png");
} catch (error) {
  console.warn(
    "Could not generate raster assets (sharp unavailable). Run `npm install` first, then `npm run assets`.",
  );
  console.warn(String(error));
}
