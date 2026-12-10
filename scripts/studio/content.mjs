/**
 * Content model operations for updates (Markdown) and curated collections
 * (JSON): validated writes, workflow statuses, version history, diffing,
 * bulk actions and config-flag surgery with snapshots.
 */
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
  statSync,
} from "node:fs";
import { join } from "node:path";
import { ROOT, statePath, writeJson, audit } from "./store.mjs";

export const UPDATES_DIR = join(ROOT, "src/content/updates");
export const COLLECTIONS_DIR = join(ROOT, "src/content/collections");
export const CONFIG_SITE = join(ROOT, "src/config/site.ts");

const SLUG_RE = /^[a-z0-9][a-z0-9-]{0,79}$/;

export function safeSlug(value) {
  return typeof value === "string" && SLUG_RE.test(value) ? value : null;
}

export function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export function escapeFrontmatter(value) {
  return `"${String(value).replaceAll("\\", "\\\\").replaceAll('"', '\\"')}"`;
}

// --- History -----------------------------------------------------------------

export function snapshot(kind, slug) {
  const source =
    kind === "updates" ? join(UPDATES_DIR, `${slug}.md`) : join(COLLECTIONS_DIR, `${slug}.json`);
  if (!existsSync(source)) return null;
  const dir = statePath("history", kind, slug);
  mkdirSync(dir, { recursive: true });
  const ts = new Date().toISOString().replace(/[:.]/g, "-");
  const target = join(dir, ts + (kind === "updates" ? ".md" : ".json"));
  writeFileSync(target, readFileSync(source));
  pruneHistory(kind, slug);
  return target;
}

function pruneHistory(kind, slug, keep = 20) {
  const dir = statePath("history", kind, slug);
  if (!existsSync(dir)) return;
  const files = readdirSync(dir).sort().reverse();
  for (const file of files.slice(keep)) rmSync(join(dir, file));
}

export function listVersions(kind, slug) {
  const dir = statePath("history", kind, slug);
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((f) => f.endsWith(".md") || f.endsWith(".json"))
    .sort()
    .reverse()
    .map((file) => {
      const full = join(dir, file);
      return {
        ts: file
          .replace(/\.(md|json)$/, "")
          .replace(/-/g, ".")
          .replace(/T/, " ")
          .replace(/\.\d+Z/, "Z"),
        file,
        size: statSync(full).size,
      };
    });
}

export function readVersion(kind, slug, file) {
  const safe = /^[a-z0-9-]+(\.(md|json))$/i.test(file) ? file : null;
  if (!safe) return null;
  const full = statePath("history", kind, slug, safe);
  if (!existsSync(full)) return null;
  return readFileSync(full, "utf8");
}

export function restoreVersion(kind, slug, file) {
  const content = readVersion(kind, slug, file);
  if (content === null) return false;
  snapshot(kind, slug);
  const target =
    kind === "updates" ? join(UPDATES_DIR, `${slug}.md`) : join(COLLECTIONS_DIR, `${slug}.json`);
  writeFileSync(target, content);
  audit("content.restore", { resource: `${kind}/${slug}`, meta: { version: file } });
  return true;
}

// --- Unified line diff ---------------------------------------------------------

export function diffLines(previousText, currentText) {
  const a = previousText.split("\n");
  const b = currentText.split("\n");
  const n = a.length;
  const m = b.length;
  const lcs = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      lcs[i][j] = a[i] === b[j] ? lcs[i + 1][j + 1] + 1 : Math.max(lcs[i + 1][j], lcs[i][j + 1]);
    }
  }
  const out = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) {
      out.push({ type: "same", text: a[i] });
      i++;
      j++;
    } else if (lcs[i + 1][j] >= lcs[i][j + 1]) {
      out.push({ type: "removed", text: a[i++] });
    } else {
      out.push({ type: "added", text: b[j++] });
    }
  }
  while (i < n) out.push({ type: "removed", text: a[i++] });
  while (j < m) out.push({ type: "added", text: b[j++] });
  return out;
}

// --- Updates ---------------------------------------------------------------------

export function readUpdates() {
  if (!existsSync(UPDATES_DIR)) return [];
  return readdirSync(UPDATES_DIR)
    .filter((f) => f.endsWith(".md"))
    .map((file) => {
      const slug = file.replace(/\.md$/, "");
      const raw = readFileSync(join(UPDATES_DIR, file), "utf8");
      const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/.exec(raw);
      const data = {};
      let body = raw;
      if (match) {
        body = match[2];
        for (const line of match[1].split(/\r?\n/)) {
          const m = /^([A-Za-z_][\w-]*):\s*(.*)$/.exec(line.trim());
          if (m) data[m[1]] = m[2].replace(/^"|"$/g, "");
        }
      }
      return { slug, ...data, body };
    })
    .sort((a, b) => String(b.pubDate ?? "").localeCompare(String(a.pubDate ?? "")));
}

export function updateStatus(update) {
  const now = Date.now();
  if (update.draft === true || update.draft === "true") return "draft";
  const status = String(update.status ?? "published");
  if (["draft", "review", "approved", "archived", "rejected"].includes(status)) return status;
  if (update.pubDate && new Date(update.pubDate).valueOf() > now) return "scheduled";
  return "published";
}

export function writeUpdate({ slug, title, description, category, pubDate, status, draft, body }) {
  const lines = [
    "title: " + escapeFrontmatter(title),
    "description: " + escapeFrontmatter(description),
    "pubDate: " + escapeFrontmatter(new Date(pubDate).toISOString()),
  ];
  if (category) lines.push("category: " + escapeFrontmatter(category));
  if (draft) lines.push("draft: true");
  if (status && status !== "published") lines.push("status: " + escapeFrontmatter(status));
  const content = `---\n${lines.join("\n")}\n---\n\n${body.trim()}\n`;
  writeFileSync(join(UPDATES_DIR, `${slug}.md`), content);
}

export function validateUpdatePayload(payload) {
  const errors = [];
  const slug = safeSlug(payload.slug);
  if (!slug) errors.push("Slug must be lowercase letters, numbers and dashes.");
  const title = String(payload.title ?? "").trim();
  if (title.length < 3 || title.length > 120) errors.push("Title must be 3-120 characters.");
  const description = String(payload.description ?? "").trim();
  if (description.length < 10 || description.length > 300)
    errors.push("Description must be 10-300 characters.");
  const pubDate = new Date(payload.pubDate ?? "");
  if (Number.isNaN(pubDate.valueOf())) errors.push("Publication date is invalid.");
  const category = String(payload.category ?? "").trim();
  if (category && (category.length < 2 || category.length > 40))
    errors.push("Category must be 2-40 characters.");
  const status = ["draft", "review", "approved", "published", "archived", "rejected"].includes(
    payload.status,
  )
    ? payload.status
    : payload.draft
      ? "draft"
      : "published";
  if (errors.length > 0) return { errors };
  return {
    errors,
    value: {
      slug,
      title,
      description,
      category,
      pubDate: pubDate.toISOString(),
      status,
      draft: status === "draft" || payload.draft === true,
      body: String(payload.body ?? ""),
    },
  };
}

export function deleteUpdate(slug) {
  const file = join(UPDATES_DIR, `${slug}.md`);
  if (!existsSync(file)) return false;
  snapshot("updates", slug);
  rmSync(file);
  return true;
}

// --- Collections ------------------------------------------------------------------

export function readCollections() {
  if (!existsSync(COLLECTIONS_DIR)) return [];
  return readdirSync(COLLECTIONS_DIR)
    .filter((f) => f.endsWith(".json"))
    .map((file) => ({
      slug: file.replace(/\.json$/, ""),
      ...JSON.parse(readFileSync(join(COLLECTIONS_DIR, file), "utf8")),
    }))
    .sort((a, b) => a.title.localeCompare(b.title));
}

export function writeCollection(slug, data) {
  const now = new Date().toISOString();
  const existing = readCollections().find((c) => c.slug === slug);
  const target = join(COLLECTIONS_DIR, `${slug}.json`);
  writeFileSync(
    target,
    `${JSON.stringify(
      {
        title: data.title,
        description: data.description,
        visibility: data.visibility,
        entries: data.entries,
        createdAt: existing?.createdAt ?? now,
        updatedAt: now,
      },
      null,
      2,
    )}\n`,
  );
}

export function validateCollectionPayload(payload) {
  const errors = [];
  const slug = safeSlug(payload.slug);
  if (!slug) errors.push("Slug must be lowercase letters, numbers and dashes.");
  const title = String(payload.title ?? "").trim();
  if (title.length < 2 || title.length > 80) errors.push("Title must be 2-80 characters.");
  const description = String(payload.description ?? "").trim();
  if (description.length > 300) errors.push("Description must be at most 300 characters.");
  const visibility = payload.visibility === "draft" ? "draft" : "published";
  const entries = [];
  if (Array.isArray(payload.entries)) {
    for (const entry of payload.entries) {
      const id = safeSlug(entry?.id);
      const entryTitle = String(entry?.title ?? "").trim();
      let url;
      try {
        url = new URL(String(entry?.url ?? ""));
      } catch {
        url = null;
      }
      if (!id) errors.push(`Entry id "${entry?.id}" is not a valid slug.`);
      else if (!entryTitle) errors.push(`Entry "${id}" needs a title.`);
      else if (!url || !/^https?:$/.test(url.protocol))
        errors.push(`Entry "${id}" needs a valid http(s) URL.`);
      else
        entries.push({
          id,
          title: entryTitle,
          url: url.toString(),
          description:
            String(entry?.description ?? "")
              .trim()
              .slice(0, 300) || undefined,
          active: entry?.active !== false,
        });
    }
  }
  if (errors.length > 0) return { errors };
  return { errors, value: { slug, title, description, visibility, entries } };
}

export function deleteCollection(slug) {
  const file = join(COLLECTIONS_DIR, `${slug}.json`);
  if (!existsSync(file)) return false;
  snapshot("collections", slug);
  rmSync(file);
  return true;
}

// --- Site config flags (homepage sections + platform nav links) ---------------------

export function readFlags() {
  const source = readFileSync(CONFIG_SITE, "utf8");
  const sections = {};
  const sectionMatch = /sections:\s*\{([^}]*)\}/s.exec(source);
  if (sectionMatch) {
    for (const m of sectionMatch[1].matchAll(/(\w+):\s*(true|false)/g)) {
      sections[m[1]] = m[2] === "true";
    }
  }
  const navPlatform = {};
  for (const key of ["Updates", "Collections", "Favorites"]) {
    navPlatform[key] = new RegExp(`\\{ label: "${key}", href: `).test(source);
  }
  return { sections, navPlatform };
}

export function writeFlags(changes) {
  let source = readFileSync(CONFIG_SITE, "utf8");
  const dir = statePath("history", "config");
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, `site-${new Date().toISOString().replace(/[:.]/g, "-")}.ts`), source);

  if (changes.sections && typeof changes.sections === "object") {
    const sectionMatch = /sections:\s*\{([^}]*)\}/s.exec(source);
    if (sectionMatch) {
      let block = sectionMatch[1];
      for (const [key, value] of Object.entries(changes.sections)) {
        if (!/^[a-z]+$/.test(key) || typeof value !== "boolean") continue;
        block = block.replace(new RegExp(`(${key}:\\s*)(true|false)`), `$1${value}`);
      }
      source = source.replace(sectionMatch[0], `sections: {${block}}`);
    }
  }

  if (changes.navPlatform && typeof changes.navPlatform === "object") {
    for (const [label, value] of Object.entries(changes.navPlatform)) {
      if (!["Updates", "Collections", "Favorites"].includes(label)) continue;
      const line = new RegExp(`^\\s*\\{ label: "${label}", href: "[^"]*" \\},\\n`, "m");
      if (value === false && line.test(source)) source = source.replace(line, "");
      if (value === true && !line.test(source)) {
        const anchor =
          label === "Updates"
            ? '{ label: "Projects", href: "/projects" },'
            : label === "Collections"
              ? '{ label: "Updates", href: "/updates" },'
              : '{ label: "Collections", href: "/collections" },';
        source = source.replace(
          anchor,
          `${anchor}\n    { label: "${label}", href: "/${label.toLowerCase()}" },`,
        );
      }
    }
  }

  if (!/sections:\s*\{/.test(source) || !/nav:\s*\[/.test(source)) {
    throw new Error("Refusing to write flags — site.ts structure not recognised");
  }
  writeFileSync(CONFIG_SITE, source);
  audit("flags.change", { resource: "site.ts", meta: changes });
  return readFlags();
}
