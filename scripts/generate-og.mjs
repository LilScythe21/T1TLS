/**
 * Generates per-page Open Graph preview images (1200x630 PNG) from actual
 * published content, straight into `dist/og/` after the Astro build.
 *
 * Sources of truth:
 *   - src/content/updates/*.md      -> dist/og/updates/<slug>.png
 *   - src/content/collections/*.json -> dist/og/collections/<slug>.png
 *
 * Drafts and future-dated (scheduled) updates are skipped so no private or
 * unpublished content ever gets a shareable preview. The homepage and other
 * static pages keep using public/og.png as their default card.
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const UPDATES_DIR = "src/content/updates";
const COLLECTIONS_DIR = "src/content/collections";
const DIST_OG = "dist/og";

const INK = "#0b0b0d";
const SURFACE = "#17171b";
const LINE = "#27272f";
const PAPER = "#f4f1ea";
const MIST = "#a3a0a8";
const FAINT = "#8b8890";
const VERMILLION = "#e8442f";

if (!existsSync("dist")) {
  console.error("dist/ missing — run the Astro build before generate-og");
  process.exit(1);
}

function escapeXml(value) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

function parseFrontmatter(source) {
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(source);
  if (!match) return null;
  const data = {};
  for (const line of match[1].split(/\r?\n/)) {
    const m = /^([A-Za-z_][\w-]*):\s*(.*)$/.exec(line.trim());
    if (!m) continue;
    const [, key, raw] = m;
    let value = raw.trim();
    if (value.startsWith('"') && value.endsWith('"')) {
      value = value.slice(1, -1).replaceAll('\\"', '"');
    } else if (value === "true") value = true;
    else if (value === "false") value = false;
    data[key] = value;
  }
  return data;
}

function wrapTitle(title, maxCharsPerLine = 26, maxLines = 3) {
  const words = title.split(/\s+/);
  const lines = [];
  let current = "";
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (candidate.length > maxCharsPerLine && current) {
      lines.push(current);
      current = word;
      if (lines.length === maxLines) break;
    } else {
      current = candidate;
    }
  }
  if (lines.length < maxLines && current) lines.push(current);
  if (lines.length === maxLines) {
    const consumed = lines.join(" ").split(/\s+/).length;
    if (consumed < words.length) lines[maxLines - 1] = `${lines[maxLines - 1].trimEnd()}…`;
  }
  return lines;
}

function cardSvg({ eyebrow, title, meta }) {
  const lines = wrapTitle(title);
  const font = lines.length > 2 ? 64 : 76;
  const started = new Date().getFullYear();
  const body = lines
    .map(
      (line, i) =>
        `<text x="96" y="${300 + i * (font + 14)}" font-family="'Zen Kaku Gothic New','Hiragino Kaku Gothic ProN',sans-serif" font-size="${font}" font-weight="700" fill="${PAPER}">${escapeXml(line)}</text>`,
    )
    .join("\n");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <rect width="1200" height="630" fill="${INK}"/>
  <rect x="40" y="40" width="1120" height="550" rx="18" fill="none" stroke="${LINE}" stroke-width="1.5"/>
  <rect x="96" y="150" width="64" height="5" fill="${VERMILLION}"/>
  <text x="96" y="128" font-family="'Zen Kaku Gothic New',sans-serif" font-size="26" font-weight="600" letter-spacing="6" fill="${VERMILLION}">${escapeXml(eyebrow.toUpperCase())}</text>
  ${body}
  <text x="96" y="540" font-family="'Zen Kaku Gothic New',sans-serif" font-size="24" fill="${MIST}">${escapeXml(meta)}</text>
  <text x="1104" y="540" text-anchor="end" font-family="'Shippori Mincho',serif" font-size="22" letter-spacing="8" fill="${FAINT}">最後の狂戦士</text>
  <text x="1104" y="88" text-anchor="end" font-family="'Zen Kaku Gothic New',sans-serif" font-size="24" font-weight="700" letter-spacing="4" fill="${MIST}">T1TLS · ${started}</text>
  <rect x="96" y="560" width="1008" height="1" fill="${SURFACE}"/>
</svg>`;
}

async function render(svg, outPath) {
  const { default: sharp } = await import("sharp");
  const png = await sharp(Buffer.from(svg), { density: 72 }).png({ quality: 90 }).toBuffer();
  writeFileSync(outPath, png);
}

async function main() {
  let generated = 0;

  if (existsSync(UPDATES_DIR)) {
    mkdirSync(join(DIST_OG, "updates"), { recursive: true });
    const now = Date.now();
    for (const file of readdirSync(UPDATES_DIR).filter((f) => f.endsWith(".md"))) {
      const slug = file.replace(/\.md$/, "");
      const data = parseFrontmatter(readFileSync(join(UPDATES_DIR, file), "utf8"));
      if (!data || data.draft === true) continue;
      const pubDate = data.pubDate ? new Date(data.pubDate) : null;
      if (!pubDate || Number.isNaN(pubDate.valueOf()) || pubDate.valueOf() > now) continue;
      const svg = cardSvg({
        eyebrow: data.category ? `Update · ${data.category}` : "Update",
        title: String(data.title ?? slug),
        meta: pubDate.toLocaleDateString("en-GB", {
          day: "numeric",
          month: "long",
          year: "numeric",
        }),
      });
      await render(svg, join(DIST_OG, "updates", `${slug}.png`));
      generated++;
    }
  }

  if (existsSync(COLLECTIONS_DIR)) {
    mkdirSync(join(DIST_OG, "collections"), { recursive: true });
    for (const file of readdirSync(COLLECTIONS_DIR).filter((f) => f.endsWith(".json"))) {
      const slug = file.replace(/\.json$/, "");
      let data;
      try {
        data = JSON.parse(readFileSync(join(COLLECTIONS_DIR, file), "utf8"));
      } catch {
        continue;
      }
      if (data.visibility && data.visibility !== "published") continue;
      const count = Array.isArray(data.entries) ? data.entries.length : 0;
      const svg = cardSvg({
        eyebrow: "Collection",
        title: String(data.title ?? slug),
        meta: `${count} curated ${count === 1 ? "link" : "links"} · t1tls.pages.dev/collections/${slug}`,
      });
      await render(svg, join(DIST_OG, "collections", `${slug}.png`));
      generated++;
    }
  }

  console.log(`generated ${generated} social preview image(s) in dist/og/`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
