/**
 * Health monitoring, link integrity scanning, media library operations and
 * backup/restore. All checks run on demand with timeouts and batched external
 * requests — nothing polls continuously and nothing hammers third parties.
 */
import { execFileSync } from "node:child_process";
import {
  existsSync,
  readdirSync,
  readFileSync,
  statSync,
  writeFileSync,
  renameSync,
  mkdirSync,
  rmSync,
} from "node:fs";
import { join, extname, basename } from "node:path";
import { gzipSync } from "node:zlib";
import { ROOT, statePath, readJson, writeJson, notify, audit } from "./store.mjs";

const DIST = join(ROOT, "dist");
const PUBLIC = join(ROOT, "public");
const MEDIA_EXT = new Set([".png", ".jpg", ".jpeg", ".webp", ".avif", ".svg", ".ico", ".gif"]);
const CRITICAL_ASSETS = ["favicon.ico", "og.png", "apple-touch-icon.png"];

function walk(dir, files = [], base = dir) {
  if (!existsSync(dir)) return files;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, entry.name);
    if (entry.isDirectory()) walk(p, files, base);
    else files.push(p);
  }
  return files;
}

// --- Health ------------------------------------------------------------------

export async function runHealthChecks() {
  const results = [];
  const add = (id, label, status, detail = "", action = "") => {
    results.push({ id, label, status, detail, action, at: new Date().toISOString() });
  };

  add(
    "build",
    "Production build",
    existsSync(DIST) ? "healthy" : "error",
    existsSync(DIST) ? "dist/ present" : "dist/ missing — run a build",
    "Run Preview → Rebuild",
  );

  if (existsSync(DIST)) {
    const srcNewest = Math.max(...walk(join(ROOT, "src")).map((f) => statSync(f).mtimeMs), 0);
    const distAge = Date.now() - statSync(DIST).mtimeMs;
    const stale = srcNewest > statSync(DIST).mtimeMs;
    add(
      "fresh",
      "Build freshness",
      stale ? "warning" : "healthy",
      stale ? "Source changed after last build" : `Built ${Math.round(distAge / 60000)} min ago`,
      stale ? "Rebuild" : "",
    );
  }

  for (const route of [
    "index.html",
    "404.html",
    "updates/index.html",
    "collections/index.html",
    "favorites/index.html",
    "offline/index.html",
  ]) {
    const ok = existsSync(join(DIST, route));
    add(
      `route:${route}`,
      `Route ${route}`,
      ok ? "healthy" : "error",
      ok ? "Present in dist/" : "Missing from dist/",
      ok ? "" : "Rebuild the site",
    );
  }

  try {
    const manifest = JSON.parse(readFileSync(join(PUBLIC, "manifest.webmanifest"), "utf8"));
    const icons = (manifest.icons ?? []).every((i) =>
      existsSync(join(PUBLIC, i.src.replace(/^\//, ""))),
    );
    add(
      "manifest",
      "PWA manifest",
      icons ? "healthy" : "warning",
      `${(manifest.icons ?? []).length} icons declared`,
      icons ? "" : "Check icon paths",
    );
  } catch {
    add(
      "manifest",
      "PWA manifest",
      "error",
      "manifest.webmanifest missing or invalid",
      "Regenerate brand assets",
    );
  }

  add(
    "sw",
    "Service worker",
    existsSync(join(DIST, "sw.js")) ? "healthy" : "error",
    existsSync(join(DIST, "sw.js")) ? "dist/sw.js generated" : "dist/sw.js missing",
    "Rebuild",
  );

  const rssOk =
    existsSync(join(DIST, "rss.xml")) &&
    readFileSync(join(DIST, "rss.xml"), "utf8").startsWith("<?xml");
  add(
    "rss",
    "RSS feed",
    rssOk ? "healthy" : "warning",
    rssOk ? "dist/rss.xml valid" : "rss.xml missing or malformed",
    "Rebuild",
  );

  const canonical = /url:\s*"(https?:\/\/[^"]+)"/.exec(
    readFileSync(join(ROOT, "src/config/site.ts"), "utf8"),
  );
  const goodDomain = canonical?.[1]?.includes("t1tls.pages.dev");
  add(
    "canonical",
    "Canonical domain",
    goodDomain ? "healthy" : "warning",
    canonical?.[1] ?? "not found",
    goodDomain ? "" : "Set the production domain in src/config/site.ts",
  );

  let gitStatus = "healthy";
  let gitDetail = "";
  try {
    const dirty = execFileSync("git", ["status", "--porcelain"], {
      cwd: ROOT,
      encoding: "utf8",
    }).trim();
    gitStatus = dirty ? "warning" : "healthy";
    gitDetail = dirty ? `${dirty.split("\n").length} uncommitted files` : "Working tree clean";
  } catch {
    gitStatus = "unknown";
    gitDetail = "git not available";
  }
  add(
    "git",
    "Git working tree",
    gitStatus,
    gitDetail,
    gitDetail.includes("uncommitted") ? "Commit & push to deploy" : "",
  );

  const previous = readJson("health.json", { results: [] });
  for (const result of results) {
    const before = previous.results.find((r) => r.id === result.id);
    if (
      before &&
      before.status !== result.status &&
      (result.status === "error" || result.status === "warning")
    ) {
      notify({
        category: "system",
        severity: result.status === "error" ? "error" : "warning",
        title: `Health check ${result.status}: ${result.label}`,
        body: result.detail,
        dedupeKey: `health:${result.id}`,
        dedupeMs: 60 * 60 * 1000,
      });
    }
  }
  writeJson("health.json", { results, ranAt: new Date().toISOString() });
  return { results, ranAt: new Date().toISOString() };
}

export function lastHealthRun() {
  return readJson("health.json", null);
}

// --- Link integrity ------------------------------------------------------------

const INCONCLUSIVE = new Set([401, 403, 405, 406, 409, 415, 429, 500, 501, 502, 503, 999]);

function extractLinks(html) {
  const links = new Set();
  for (const m of html.matchAll(/(?:href|src)="([^"]+)"/g)) links.add(m[1]);
  return [...links];
}

function checkInternal(url) {
  const clean = url.split("#")[0].split("?")[0];
  if (clean === "/" || clean === "") return existsSync(join(DIST, "index.html"));
  const candidates = [
    join(DIST, clean.replace(/^\//, ""), "index.html"),
    join(DIST, `${clean.replace(/^\//, "")}.html`),
    join(DIST, clean.replace(/^\//, "")),
  ];
  return candidates.some((c) => existsSync(c));
}

async function checkExternal(url, timeoutMs = 6000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { method: "HEAD", redirect: "follow", signal: controller.signal });
    if (res.ok) return { status: "ok", code: res.status };
    if (INCONCLUSIVE.has(res.status)) return { status: "inconclusive", code: res.status };
    if ([301, 302, 303, 307, 308].includes(res.status))
      return { status: "redirect", code: res.status };
    if (res.status === 404 || res.status === 410) return { status: "broken", code: res.status };
    // Some hosts reject HEAD — retry once with GET.
    const get = await fetch(url, { method: "GET", redirect: "follow", signal: controller.signal });
    if (get.ok) return { status: "ok", code: get.status };
    if (INCONCLUSIVE.has(get.status)) return { status: "inconclusive", code: get.status };
    return {
      status: get.status === 404 || get.status === 410 ? "broken" : "inconclusive",
      code: get.status,
    };
  } catch (error) {
    return {
      status: "inconclusive",
      code: 0,
      detail: String(error?.cause?.code ?? error?.name ?? "error"),
    };
  } finally {
    clearTimeout(timer);
  }
}

export function collectLinks() {
  const internal = new Map();
  const external = new Map();
  for (const file of walk(DIST).filter((f) => f.endsWith(".html"))) {
    for (const link of extractLinks(readFileSync(file, "utf8"))) {
      if (
        link.startsWith("#") ||
        link.startsWith("mailto:") ||
        link.startsWith("data:") ||
        link.startsWith("tel:")
      )
        continue;
      if (/^https?:\/\//.test(link)) external.set(link, (external.get(link) ?? 0) + 1);
      else internal.set(link, (internal.get(link) ?? 0) + 1);
    }
  }
  return { internal: [...internal.entries()], external: [...external.entries()] };
}

export async function runLinkCheck({ maxExternal = 25 } = {}) {
  const { internal, external } = collectLinks();
  const results = [];
  let broken = 0;
  let inconclusive = 0;

  for (const [url, count] of internal) {
    const ok = checkInternal(url);
    if (!ok) broken++;
    results.push({
      url,
      kind: "internal",
      pages: count,
      status: ok ? "ok" : "broken",
      code: ok ? 200 : 404,
    });
  }

  let checked = 0;
  for (const [url, count] of external) {
    if (checked >= maxExternal) {
      results.push({ url, kind: "external", pages: count, status: "unchecked", code: null });
      continue;
    }
    checked++;
    await new Promise((r) => setTimeout(r, 120));
    const result = await checkExternal(url);
    if (result.status === "broken") broken++;
    if (result.status === "inconclusive") inconclusive++;
    results.push({ url, kind: "external", pages: count, ...result });
  }

  const summary = {
    ranAt: new Date().toISOString(),
    total: results.length,
    ok: results.filter((r) => r.status === "ok").length,
    broken,
    inconclusive,
    unchecked: results.filter((r) => r.status === "unchecked").length,
    results,
  };
  writeJson("linkcheck.json", summary);
  if (broken > 0) {
    notify({
      category: "operations",
      severity: "warning",
      title: `Link check: ${broken} broken link${broken === 1 ? "" : "s"}`,
      body: results
        .filter((r) => r.status === "broken")
        .map((r) => r.url)
        .slice(0, 5)
        .join("\n"),
      link: "/links",
    });
  }
  return summary;
}

export function lastLinkCheck() {
  return readJson("linkcheck.json", null);
}

// --- Media library ----------------------------------------------------------------

export function listMedia() {
  const assets = [];
  const sharpAvailable = existsSync(join(ROOT, "node_modules", "sharp"));
  for (const rootDir of [PUBLIC, join(ROOT, "src/assets")]) {
    for (const file of walk(rootDir)) {
      const ext = extname(file).toLowerCase();
      const rel = file.slice(rootDir.length + 1).replaceAll("\\", "/");
      const isPublic = rootDir === PUBLIC;
      assets.push({
        path: rel,
        url: isPublic ? `/${rel}` : null,
        dir: isPublic ? "public" : "src/assets",
        ext: ext.slice(1),
        size: statSync(file).size,
        critical: CRITICAL_ASSETS.includes(basename(file)),
      });
    }
  }
  return { assets, sharpAvailable };
}

export function findUsage(name) {
  const usages = [];
  for (const file of walk(join(ROOT, "src")).concat(
    walk(PUBLIC).filter((f) => f.endsWith(".json") || f.endsWith(".svg") || f.endsWith(".xml")),
  )) {
    if (file.includes(name)) continue;
    try {
      const content = readFileSync(file, "utf8");
      if (content.includes(name)) usages.push(file.slice(ROOT.length + 1));
    } catch {}
  }
  return usages;
}

export function mediaDimensions(file) {
  return (async () => {
    try {
      const { default: sharp } = await import("sharp");
      const meta = await sharp(file).metadata();
      return meta.width ? `${meta.width}×${meta.height}` : null;
    } catch {
      return null;
    }
  })();
}

export function safeMediaName(name) {
  const base = basename(name).replaceAll("\\", "/").split("/").pop();
  return base && /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,80}$/.test(base) ? base : null;
}

export function saveMedia(fileName, buffer) {
  const ext = extname(fileName).toLowerCase();
  if (!MEDIA_EXT.has(ext)) throw new Error(`Unsupported file type ${ext}`);
  if (buffer.length > 5 * 1024 * 1024) throw new Error("File exceeds the 5 MB limit");
  if (ext === ".svg") {
    const text = buffer.toString("utf8");
    if (/<script|onload\s*=|javascript:/i.test(text))
      throw new Error("SVG contains executable content — rejected");
  }
  const target = join(PUBLIC, "media", fileName);
  mkdirSync(join(PUBLIC, "media"), { recursive: true });
  writeFileSync(target, buffer);
  audit("media.upload", { resource: `public/media/${fileName}`, meta: { size: buffer.length } });
  return target;
}

function resolveMedia(name) {
  const safe = safeMediaName(name);
  if (!safe) return null;
  for (const dir of [PUBLIC, join(PUBLIC, "media")]) {
    const file = join(dir, safe);
    if (existsSync(file)) return file;
  }
  return null;
}

export function renameMedia(oldName, newName) {
  const from = resolveMedia(oldName);
  const safeNew = safeMediaName(newName);
  if (!from || !safeNew) throw new Error("Invalid rename");
  const usage = findUsage(basename(from));
  if (usage.length > 0)
    throw new Error(`Asset is referenced in ${usage.length} file(s) — update references first`);
  renameSync(from, join(from, "..", safeNew));
  audit("media.rename", { resource: oldName, meta: { to: safeNew } });
}

export function deleteMedia(name, { force = false } = {}) {
  const file = resolveMedia(name);
  const safe = basename(file ?? "");
  if (!file) throw new Error("Asset not found");
  if (CRITICAL_ASSETS.includes(safe) && !force)
    throw new Error("This is a critical brand/PWA asset — pass force to confirm deletion");
  const usage = findUsage(safe);
  if (usage.length > 0 && !force)
    throw new Error(
      `Asset is referenced in: ${usage.slice(0, 3).join(", ")} — use force to delete anyway`,
    );
  const dir = statePath("history", "media");
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, `${Date.now()}-${safe}`), readFileSync(file));
  rmSync(file);
  audit("media.delete", {
    resource: `public/${safe}`,
    meta: { forced: force, usages: usage.length },
  });
}

export async function toWebp(name) {
  const source = resolveMedia(name);
  if (!source || !/\.(png|jpg|jpeg)$/i.test(source))
    throw new Error("Asset not found or not a raster image");
  const target = source.replace(/\.(png|jpg|jpeg)$/i, ".webp");
  const { default: sharp } = await import("sharp");
  const buf = await sharp(source).webp({ quality: 85 }).toBuffer();
  writeFileSync(target, buf);
  audit("media.webp", { resource: `public/${basename(source)}` });
  return target.slice(ROOT.length + 1).replaceAll("\\", "/");
}

// --- Backups ------------------------------------------------------------------------

export function createBackup() {
  const ts = new Date().toISOString().replace(/[:.]/g, "-");
  const file = statePath("backups", `backup-${ts}.tar.gz`);
  const args = ["-czf", file, "src/content", "src/config"];
  const stateFiles = readdirSync(statePath()).filter(
    (f) => f.endsWith(".json") || f.endsWith(".jsonl"),
  );
  for (const f of stateFiles) args.push(join(".studio", f));
  execFileSync("tar", args, { cwd: ROOT });
  const verify = execFileSync("tar", ["-tzf", file], { cwd: ROOT, encoding: "utf8" });
  const entries = verify.trim().split("\n").filter(Boolean).length;
  const size = statSync(file).size;
  if (entries < 5) throw new Error("Backup verification failed — archive unexpectedly small");
  audit("backup.create", { resource: basename(file), meta: { entries, size } });
  notify({
    category: "operations",
    severity: "info",
    title: "Backup completed",
    body: `${basename(file)} — ${entries} files, ${(size / 1024).toFixed(1)} KiB`,
  });
  return { file: basename(file), entries, size };
}

export function listBackups() {
  const dir = statePath("backups");
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((f) => f.endsWith(".tar.gz"))
    .sort()
    .reverse()
    .map((f) => ({ file: f, size: statSync(join(dir, f)).size }));
}

export function inspectBackup(file) {
  const safe = /^backup-[a-zA-Z0-9.-]+\.tar\.gz$/.test(file) ? file : null;
  if (!safe) throw new Error("Invalid backup name");
  const listing = execFileSync("tar", ["-tzf", statePath("backups", safe)], {
    cwd: ROOT,
    encoding: "utf8",
  });
  return listing.trim().split("\n").filter(Boolean);
}

export function restoreBackup(file) {
  const contents = inspectBackup(file);
  if (!contents.includes("src/content") && !contents.some((c) => c.startsWith("src/content/")))
    throw new Error("Backup does not contain content — refusing restore");
  createBackup();
  execFileSync("tar", ["-xzf", statePath("backups", file)], { cwd: ROOT });
  audit("backup.restore", { resource: file, meta: { entries: contents.length } });
  notify({
    category: "operations",
    severity: "warning",
    title: "Backup restored",
    body: `${file} — ${contents.length} entries extracted over the working tree`,
  });
  return { file, entries: contents.length };
}

export function pruneBackups(keep = 10) {
  const backups = listBackups();
  for (const old of backups.slice(keep)) {
    rmSync(statePath("backups", old.file));
    audit("backup.prune", { resource: old.file });
  }
  return backups.length - Math.min(backups.length, keep);
}
