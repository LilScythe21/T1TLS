/**
 * T1TLS Content Studio — private, local-only administration interface.
 *
 * Run with `npm run studio`, then open the printed URL. The server binds to
 * 127.0.0.1 only, so it is unreachable from the network by construction; a
 * random session token (printed once, stored in .studio/) gates every page
 * and API route server-side.
 *
 * Content lives in the repository (src/content/**), so publishing is a git
 * commit + push, which triggers the Cloudflare Pages rebuild. Nothing here
 * runs on or is exposed to the public website.
 */
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { join, normalize } from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";

const exec = promisify(execFile);

const HOST = "127.0.0.1";
const PORT = Number(process.env.STUDIO_PORT ?? 4328);
const ROOT = process.cwd();
const UPDATES_DIR = join(ROOT, "src/content/updates");
const COLLECTIONS_DIR = join(ROOT, "src/content/collections");
const DIST_DIR = join(ROOT, "dist");
const STATE_DIR = join(ROOT, ".studio");
const TOKEN_FILE = join(STATE_DIR, "token");

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".xml": "application/xml; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".webmanifest": "application/manifest+json",
};

// ---------------------------------------------------------------------------
// Session handling
// ---------------------------------------------------------------------------

mkdirSync(STATE_DIR, { recursive: true });
const TOKEN = existsSync(TOKEN_FILE)
  ? readFileSync(TOKEN_FILE, "utf8").trim()
  : randomBytes(24).toString("hex");
if (!existsSync(TOKEN_FILE)) writeFileSync(TOKEN_FILE, TOKEN, { mode: 0o600 });

const sessions = new Map();
const loginAttempts = [];

function createSession() {
  const id = randomBytes(16).toString("hex");
  sessions.set(id, { expires: Date.now() + 12 * 60 * 60 * 1000 });
  return id;
}

function sessionFromCookie(cookieHeader) {
  if (!cookieHeader) return null;
  const match = /(?:^|;\s*)t1tls_studio=([^;]+)/.exec(cookieHeader);
  if (!match) return null;
  const session = sessions.get(match[1]);
  if (!session || session.expires < Date.now()) {
    sessions.delete(match[1]);
    return null;
  }
  return match[1];
}

function tokenMatches(candidate) {
  const a = Buffer.from(String(candidate ?? ""));
  const b = Buffer.from(TOKEN);
  return a.length === b.length && timingSafeEqual(a, b);
}

function rateLimited() {
  const cutoff = Date.now() - 10 * 60 * 1000;
  while (loginAttempts.length > 0 && loginAttempts[0] < cutoff) loginAttempts.shift();
  return loginAttempts.length >= 5;
}

// ---------------------------------------------------------------------------
// Content model helpers
// ---------------------------------------------------------------------------

const SLUG_RE = /^[a-z0-9][a-z0-9-]{0,79}$/;

function safeSlug(value) {
  return typeof value === "string" && SLUG_RE.test(value) ? value : null;
}

function escapeFrontmatter(value) {
  return `"${String(value).replaceAll("\\", "\\\\").replaceAll('"', '\\"')}"`;
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function readUpdates() {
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

function writeUpdate({ slug, title, description, category, pubDate, draft, body }) {
  const lines = [
    "title: " + escapeFrontmatter(title),
    "description: " + escapeFrontmatter(description),
    "pubDate: " + escapeFrontmatter(new Date(pubDate).toISOString()),
  ];
  if (category) lines.push("category: " + escapeFrontmatter(category));
  if (draft) lines.push("draft: true");
  const content = `---\n${lines.join("\n")}\n---\n\n${body.trim()}\n`;
  writeFileSync(join(UPDATES_DIR, `${slug}.md`), content);
}

function readCollections() {
  if (!existsSync(COLLECTIONS_DIR)) return [];
  return readdirSync(COLLECTIONS_DIR)
    .filter((f) => f.endsWith(".json"))
    .map((file) => ({
      slug: file.replace(/\.json$/, ""),
      ...JSON.parse(readFileSync(join(COLLECTIONS_DIR, file), "utf8")),
    }))
    .sort((a, b) => a.title.localeCompare(b.title));
}

function writeCollection(slug, data) {
  const now = new Date().toISOString();
  writeFileSync(
    join(COLLECTIONS_DIR, `${slug}.json`),
    `${JSON.stringify({ ...data, updatedAt: now }, null, 2)}\n`,
  );
}

function validateUpdatePayload(payload) {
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
  if (errors.length > 0) return { errors };
  return {
    errors,
    value: {
      slug,
      title,
      description,
      category,
      pubDate: pubDate.toISOString(),
      draft: payload.draft === true,
      body: String(payload.body ?? ""),
    },
  };
}

function validateCollectionPayload(payload) {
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

function updateStatus(update) {
  if (update.draft === true || update.draft === "true") return "draft";
  if (update.pubDate && new Date(update.pubDate).valueOf() > Date.now()) return "scheduled";
  return "published";
}

// ---------------------------------------------------------------------------
// Preview (serves the built dist/ after running a fresh build)
// ---------------------------------------------------------------------------

let previewBuilding = false;

async function runPreviewBuild() {
  if (previewBuilding) return { ok: false, error: "A build is already running." };
  previewBuilding = true;
  try {
    const { stdout } = await exec("npm", ["run", "build"], { cwd: ROOT, timeout: 300_000 });
    return { ok: true, output: stdout.slice(-2000) };
  } catch (error) {
    return { ok: false, error: String(error.stderr ?? error.message).slice(-2000) };
  } finally {
    previewBuilding = false;
  }
}

function serveDist(res, urlPath) {
  let pathname = decodeURIComponent(urlPath.replace(/^\/preview/, "") || "/");
  pathname = normalize(pathname).replace(/^(\.\.[/\\])+/, "");
  let file = join(DIST_DIR, pathname);
  if (!file.startsWith(DIST_DIR)) {
    res.writeHead(403).end("Forbidden");
    return;
  }
  if (existsSync(file) && !file.endsWith("/") && existsSync(join(file, "index.html")))
    file = join(file, "index.html");
  else if (!existsSync(file) || file === DIST_DIR) file = join(file, "index.html");
  if (!existsSync(file) || !file.startsWith(DIST_DIR)) {
    res.writeHead(404, { "content-type": "text/plain" }).end("Not built");
    return;
  }
  const ext = file.slice(file.lastIndexOf("."));
  res.writeHead(200, { "content-type": MIME[ext] ?? "application/octet-stream" });
  res.end(readFileSync(file));
}

// ---------------------------------------------------------------------------
// Publishing (git commit + push triggers the hosting rebuild)
// ---------------------------------------------------------------------------

async function publish() {
  const results = [];
  try {
    const { stdout: status } = await exec("git", ["status", "--porcelain"], { cwd: ROOT });
    if (!status.trim())
      return { ok: true, message: "Nothing to publish — content already committed." };
    results.push(status.trim());
    await exec("git", ["add", "src/content"], { cwd: ROOT });
    const { stdout } = await exec(
      "git",
      ["commit", "-m", `Content Studio: publish updates ${new Date().toISOString()}`],
      { cwd: ROOT },
    );
    results.push(stdout.trim());
    const { stdout: pushed } = await exec("git", ["push"], { cwd: ROOT });
    results.push(pushed.trim());
    return { ok: true, message: results.join("\n").slice(-2000) };
  } catch (error) {
    return { ok: false, error: String(error.stderr ?? error.message).slice(-2000) };
  }
}

// ---------------------------------------------------------------------------
// UI
// ---------------------------------------------------------------------------

function page(title, body) {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>${escapeHtml(title)} — T1TLS Content Studio</title>
<style>
  :root { color-scheme: dark; }
  * { box-sizing: border-box; }
  body { margin: 0; background: #0b0b0d; color: #f4f1ea; font: 15px/1.6 system-ui, sans-serif; }
  a { color: #e8442f; }
  .shell { max-width: 60rem; margin: 0 auto; padding: 2rem 1.25rem 4rem; }
  h1 { font-size: 1.5rem; margin: 0 0 0.25rem; }
  h2 { font-size: 1.1rem; margin: 2rem 0 0.75rem; }
  nav.top { display: flex; gap: 1rem; flex-wrap: wrap; padding: 0.75rem 0; border-bottom: 1px solid #27272f; margin-bottom: 1.5rem; }
  nav.top a { color: #a3a0a8; text-decoration: none; font-weight: 600; }
  nav.top a:hover { color: #f4f1ea; }
  .card { border: 1px solid #27272f; border-radius: 14px; background: #121215; padding: 1rem 1.25rem; margin-bottom: 0.75rem; }
  .row { display: flex; align-items: center; justify-content: space-between; gap: 1rem; flex-wrap: wrap; }
  .pill { display: inline-block; border: 1px solid #27272f; border-radius: 999px; padding: 0.1rem 0.6rem; font-size: 0.72rem; color: #a3a0a8; }
  .pill.published { color: #8fdc9a; border-color: #2f4a33; }
  .pill.draft { color: #e3b0b8; border-color: #4a2f34; }
  .pill.scheduled { color: #e8c46b; border-color: #4a3f2f; }
  label { display: block; font-size: 0.8rem; font-weight: 600; color: #a3a0a8; margin: 0.75rem 0 0.25rem; }
  input, textarea, select { width: 100%; background: #17171b; color: #f4f1ea; border: 1px solid #27272f; border-radius: 8px; padding: 0.5rem 0.75rem; font: inherit; }
  textarea { min-height: 6rem; }
  textarea.body { min-height: 16rem; font-family: ui-monospace, monospace; }
  button { background: #17171b; color: #f4f1ea; border: 1px solid #27272f; border-radius: 999px; padding: 0.45rem 1.1rem; font: inherit; font-weight: 600; cursor: pointer; }
  button:hover { border-color: #e8442f; color: #e8442f; }
  button.primary { background: #e8442f; border-color: #e8442f; color: #f4f1ea; }
  button.primary:hover { background: #bf3120; color: #f4f1ea; }
  button.small { padding: 0.25rem 0.7rem; font-size: 0.8rem; }
  .error { color: #e3b0b8; background: #1d1215; border: 1px solid #4a2f34; border-radius: 8px; padding: 0.5rem 0.75rem; margin: 0.5rem 0; white-space: pre-wrap; }
  .ok { color: #8fdc9a; }
  .stats { display: grid; grid-template-columns: repeat(auto-fit, minmax(9rem, 1fr)); gap: 0.75rem; }
  .stat { border: 1px solid #27272f; border-radius: 14px; background: #121215; padding: 1rem; }
  .stat b { display: block; font-size: 1.6rem; }
  .stat span { color: #a3a0a8; font-size: 0.8rem; }
  .entry-grid { display: grid; grid-template-columns: 8rem 1fr 1fr 2rem; gap: 0.5rem; align-items: center; }
  @media (max-width: 640px) { .entry-grid { grid-template-columns: 1fr; } }
  pre.log { background: #17171b; border: 1px solid #27272f; border-radius: 8px; padding: 0.75rem; overflow-x: auto; font-size: 0.78rem; color: #a3a0a8; }
</style>
</head>
<body>
<div class="shell">
<nav class="top">
  <a href="/">Dashboard</a>
  <a href="/updates">Updates</a>
  <a href="/collections">Collections</a>
  <a href="/preview">Preview site</a>
  <a href="#" data-publish>Publish (git push)</a>
  <a href="/logout" style="margin-left:auto">Log out</a>
</nav>
${body}
</div>
<script>
document.querySelector("[data-publish]")?.addEventListener("click", async (e) => {
  e.preventDefault();
  if (!confirm("Commit and push all content changes? This triggers a site rebuild.")) return;
  const el = e.target;
  el.textContent = "Publishing…";
  const res = await fetch("/api/publish", { method: "POST" });
  const data = await res.json();
  alert(data.ok ? "Published — the site will rebuild shortly.\\n\\n" + (data.message ?? "") : "Publish failed:\\n" + (data.error ?? ""));
  el.textContent = "Publish (git push)";
});
document.querySelectorAll("form[data-warn-unsaved]").forEach((form) => {
  const warn = (e) => { e.preventDefault(); e.returnValue = ""; };
  form.addEventListener("input", () => window.addEventListener("beforeunload", warn), { once: true });
  form.addEventListener("submit", () => window.removeEventListener("beforeunload", warn));
});
</script>
</body>
</html>`;
}

function loginPage(message) {
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex"><title>T1TLS Content Studio</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#0b0b0d;color:#f4f1ea;font:15px/1.6 system-ui,sans-serif}
form{background:#121215;border:1px solid #27272f;border-radius:14px;padding:2rem;width:min(24rem,90vw)}
h1{margin:0 0 0.5rem;font-size:1.25rem}p{color:#a3a0a8;font-size:0.85rem;margin:0 0 1rem}
input{width:100%;background:#17171b;color:#f4f1ea;border:1px solid #27272f;border-radius:8px;padding:0.6rem 0.75rem;font:inherit}
button{margin-top:1rem;width:100%;background:#e8442f;border:none;border-radius:999px;padding:0.6rem;color:#f4f1ea;font:inherit;font-weight:600;cursor:pointer}
.error{color:#e3b0b8;font-size:0.85rem;margin-top:0.75rem}</style></head>
<body><form method="POST" action="/login">
<h1>T1TLS Content Studio</h1><p>Private, local-only administration. Enter the session token printed in the terminal.</p>
<input type="password" name="token" placeholder="Session token" autofocus required>
${message ? `<div class="error">${escapeHtml(message)}</div>` : ""}
<button type="submit">Sign in</button></form></body></html>`;
}

function dashboardBody() {
  const updates = readUpdates();
  const collections = readCollections();
  const entries = collections.reduce((n, c) => n + (c.entries?.length ?? 0), 0);
  const stats = [
    [updates.filter((u) => updateStatus(u) === "published").length, "Published updates"],
    [updates.filter((u) => updateStatus(u) === "draft").length, "Draft updates"],
    [updates.filter((u) => updateStatus(u) === "scheduled").length, "Scheduled updates"],
    [collections.length, "Collections"],
    [entries, "Collection entries"],
  ];
  return `<h1>Dashboard</h1>
<div class="stats">
${stats.map(([n, label]) => `<div class="stat"><b>${n}</b><span>${label}</span></div>`).join("\n")}
</div>
<h2>Recent updates</h2>
${
  updates.length === 0
    ? '<div class="card">No updates yet — <a href="/updates/new">create the first one</a>.</div>'
    : updates
        .slice(0, 5)
        .map(
          (u) =>
            `<div class="card row"><span><a href="/updates/edit?slug=${u.slug}">${escapeHtml(u.title ?? u.slug)}</a> <span class="pill ${updateStatus(u)}">${updateStatus(u)}</span></span><small>${escapeHtml(String(u.pubDate ?? ""))}</small></div>`,
        )
        .join("\n")
}
<h2>Collections</h2>
${
  collections.length === 0
    ? '<div class="card">No collections yet — <a href="/collections/new">create one</a>.</div>'
    : collections
        .map(
          (c) =>
            `<div class="card row"><span><a href="/collections/edit?slug=${c.slug}">${escapeHtml(c.title)}</a> <span class="pill ${c.visibility === "draft" ? "draft" : "published"}">${c.visibility}</span></span><small>${c.entries?.length ?? 0} entries</small></div>`,
        )
        .join("\n")
}`;
}

function updateFormBody(update) {
  const isNew = !update;
  return `<h1>${isNew ? "New update" : `Edit update`}</h1>
<form method="POST" action="/api/updates" data-warn-unsaved onsubmit="return submitForm(event)">
  <input type="hidden" name="originalSlug" value="${escapeHtml(update?.slug ?? "")}">
  <label for="slug">Slug (URL: /updates/&lt;slug&gt;)</label>
  <input id="slug" name="slug" required pattern="[a-z0-9][a-z0-9-]*" value="${escapeHtml(update?.slug ?? "")}">
  <label for="title">Title</label>
  <input id="title" name="title" required maxlength="120" value="${escapeHtml(update?.title ?? "")}">
  <label for="description">Description (10-300 chars, used for SEO & previews)</label>
  <textarea id="description" name="description" required maxlength="300">${escapeHtml(update?.description ?? "")}</textarea>
  <label for="category">Category (optional)</label>
  <input id="category" name="category" maxlength="40" value="${escapeHtml(update?.category ?? "")}">
  <label for="pubDate">Publication date (future date = scheduled)</label>
  <input id="pubDate" name="pubDate" type="datetime-local" value="${escapeHtml(
    update?.pubDate ? String(update.pubDate).slice(0, 16) : new Date().toISOString().slice(0, 16),
  )}">
  <label><input type="checkbox" name="draft" style="width:auto" ${update?.draft === true || update?.draft === "true" ? "checked" : ""}> Save as draft (never shown publicly)</label>
  <label for="body">Content (Markdown)</label>
  <textarea id="body" name="body" class="body">${escapeHtml(update?.body ?? "")}</textarea>
  <div class="error" id="form-error" hidden></div>
  <div class="row" style="margin-top:1rem">
    <button class="primary" type="submit">${isNew ? "Create update" : "Save changes"}</button>
    ${isNew ? "" : `<button type="button" class="small" data-delete data-slug="${escapeHtml(update.slug)}">Delete…</button>`}
  </div>
</form>
<script>
async function submitForm(event) {
  event.preventDefault();
  const form = event.target;
  const error = form.querySelector("#form-error");
  error.hidden = true;
  const payload = Object.fromEntries(new FormData(form));
  payload.draft = form.draft.checked;
  const res = await fetch("/api/updates", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload) });
  const data = await res.json();
  if (data.ok) { location.href = "/updates"; return false; }
  error.textContent = (data.errors ?? [data.error]).join("\\n");
  error.hidden = false;
  return false;
}
document.querySelector("[data-delete]")?.addEventListener("click", async (e) => {
  if (!confirm("Delete this update permanently?")) return;
  const res = await fetch("/api/updates?slug=" + encodeURIComponent(e.target.dataset.slug), { method: "DELETE" });
  const data = await res.json();
  if (data.ok) location.href = "/updates";
  else alert(data.error ?? "Delete failed");
});
</script>`;
}

function collectionFormBody(collection) {
  const isNew = !collection;
  const entries = collection?.entries ?? [];
  return `<h1>${isNew ? "New collection" : "Edit collection"}</h1>
<form method="POST" action="/api/collections" data-warn-unsaved onsubmit="return submitCollection(event)">
  <input type="hidden" name="originalSlug" value="${escapeHtml(collection?.slug ?? "")}">
  <label for="slug">Slug (URL: /collections/&lt;slug&gt;)</label>
  <input id="slug" name="slug" required pattern="[a-z0-9][a-z0-9-]*" value="${escapeHtml(collection?.slug ?? "")}">
  <label for="title">Title</label>
  <input id="title" name="title" required maxlength="80" value="${escapeHtml(collection?.title ?? "")}">
  <label for="description">Description</label>
  <textarea id="description" name="description" maxlength="300">${escapeHtml(collection?.description ?? "")}</textarea>
  <label for="visibility">Visibility</label>
  <select id="visibility" name="visibility">
    <option value="published" ${collection?.visibility !== "draft" ? "selected" : ""}>Published</option>
    <option value="draft" ${collection?.visibility === "draft" ? "selected" : ""}>Draft (hidden from the site)</option>
  </select>
  <h2>Entries</h2>
  <div id="entries">
  ${entries
    .map(
      (entry) => `<div class="card entry-grid">
      <input name="entry-id" placeholder="id" value="${escapeHtml(entry.id)}" required>
      <input name="entry-title" placeholder="Title" value="${escapeHtml(entry.title)}" required>
      <input name="entry-url" placeholder="https://…" value="${escapeHtml(entry.url)}" required>
      <button type="button" class="small" data-remove-entry aria-label="Remove entry">×</button>
    </div>`,
    )
    .join("\n")}
  </div>
  <button type="button" class="small" data-add-entry>Add entry</button>
  <div class="error" id="form-error" hidden></div>
  <div class="row" style="margin-top:1rem">
    <button class="primary" type="submit">${isNew ? "Create collection" : "Save changes"}</button>
    ${isNew ? "" : `<button type="button" class="small" data-delete data-slug="${escapeHtml(collection.slug)}">Delete…</button>`}
  </div>
</form>
<script>
const entries = document.getElementById("entries");
document.querySelector("[data-add-entry]").addEventListener("click", () => {
  const div = document.createElement("div");
  div.className = "card entry-grid";
  div.innerHTML = '<input name="entry-id" placeholder="id" required><input name="entry-title" placeholder="Title" required><input name="entry-url" placeholder="https://…" required><button type="button" class="small" data-remove-entry aria-label="Remove entry">×</button>';
  entries.append(div);
});
entries.addEventListener("click", (e) => {
  if (e.target.matches("[data-remove-entry]")) e.target.closest(".entry-grid").remove();
});
function collectEntries() {
  const ids = [...form.querySelectorAll("[name=entry-id]")];
  return ids.map((id, i) => ({
    id: id.value.trim(),
    title: form.querySelectorAll("[name=entry-title]")[i].value.trim(),
    url: form.querySelectorAll("[name=entry-url]")[i].value.trim(),
    active: true,
  }));
}
const form = document.querySelector("form");
async function submitCollection(event) {
  event.preventDefault();
  const error = document.getElementById("form-error");
  error.hidden = true;
  const payload = Object.fromEntries(new FormData(form));
  payload.entries = collectEntries();
  const res = await fetch("/api/collections", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload) });
  const data = await res.json();
  if (data.ok) { location.href = "/collections"; return false; }
  error.textContent = (data.errors ?? [data.error]).join("\\n");
  error.hidden = false;
  return false;
}
document.querySelector("[data-delete]")?.addEventListener("click", async (e) => {
  if (!confirm("Delete this collection permanently?")) return;
  const res = await fetch("/api/collections?slug=" + encodeURIComponent(e.target.dataset.slug), { method: "DELETE" });
  const data = await res.json();
  if (data.ok) location.href = "/collections";
  else alert(data.error ?? "Delete failed");
});
</script>`;
}

function updatesListBody() {
  const updates = readUpdates();
  return `<div class="row"><h1 style="margin:0">Updates</h1><a href="/updates/new"><button class="primary">New update</button></a></div>
${
  updates.length === 0
    ? '<div class="card" style="margin-top:1rem">No updates yet.</div>'
    : updates
        .map(
          (u) =>
            `<div class="card row" style="margin-top:0.75rem"><span><a href="/updates/edit?slug=${u.slug}">${escapeHtml(u.title ?? u.slug)}</a> <span class="pill ${updateStatus(u)}">${updateStatus(u)}</span></span><small>${escapeHtml(String(u.pubDate ?? ""))}</small></div>`,
        )
        .join("\n")
}`;
}

function collectionsListBody() {
  const collections = readCollections();
  return `<div class="row"><h1 style="margin:0">Collections</h1><a href="/collections/new"><button class="primary">New collection</button></a></div>
${
  collections.length === 0
    ? '<div class="card" style="margin-top:1rem">No collections yet.</div>'
    : collections
        .map(
          (c) =>
            `<div class="card row" style="margin-top:0.75rem"><span><a href="/collections/edit?slug=${c.slug}">${escapeHtml(c.title)}</a> <span class="pill ${c.visibility === "draft" ? "draft" : "published"}">${c.visibility}</span></span><small>${c.entries?.length ?? 0} entries</small></div>`,
        )
        .join("\n")
}`;
}

// ---------------------------------------------------------------------------
// HTTP server
// ---------------------------------------------------------------------------

function json(res, status, data) {
  res.writeHead(status, { "content-type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(data));
}

function redirect(res, location, cookie) {
  res.writeHead(302, {
    location,
    ...(cookie ? { "set-cookie": cookie } : {}),
  });
  res.end();
}

async function readBody(req) {
  let body = "";
  for await (const chunk of req) body += chunk;
  return body;
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", `http://${HOST}:${PORT}`);
  const path = url.pathname;

  if (path === "/login" && req.method === "GET") {
    if (sessionFromCookie(req.headers.cookie) || tokenMatches(url.searchParams.get("token"))) {
      return redirect(
        res,
        "/",
        `t1tls_studio=${createSession()}; HttpOnly; SameSite=Strict; Path=/; Max-Age=43200`,
      );
    }
    return res.writeHead(200, { "content-type": "text/html; charset=utf-8" }).end(loginPage());
  }

  if (path === "/login" && req.method === "POST") {
    if (rateLimited()) {
      return res
        .writeHead(200, { "content-type": "text/html; charset=utf-8" })
        .end(loginPage("Too many attempts — wait 10 minutes."));
    }
    const params = new URLSearchParams(await readBody(req));
    if (!tokenMatches(params.get("token"))) {
      loginAttempts.push(Date.now());
      return res
        .writeHead(200, { "content-type": "text/html; charset=utf-8" })
        .end(loginPage("Invalid token."));
    }
    return redirect(
      res,
      "/",
      `t1tls_studio=${createSession()}; HttpOnly; SameSite=Strict; Path=/; Max-Age=43200`,
    );
  }

  if (path === "/logout") {
    const sid = sessionFromCookie(req.headers.cookie);
    if (sid) sessions.delete(sid);
    return redirect(res, "/login", "t1tls_studio=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0");
  }

  const sid = sessionFromCookie(req.headers.cookie);
  if (!sid) return redirect(res, "/login");

  // APIs -------------------------------------------------------------------
  if (path === "/api/updates" && req.method === "POST") {
    let payload;
    try {
      payload = JSON.parse(await readBody(req));
    } catch {
      return json(res, 400, { error: "Invalid JSON body." });
    }
    if (!payload.slug && payload.originalSlug) payload.slug = payload.originalSlug;
    const { errors, value } = validateUpdatePayload(payload);
    if (errors.length > 0) return json(res, 422, { errors });
    if (
      payload.originalSlug &&
      payload.originalSlug !== value.slug &&
      existsSync(join(UPDATES_DIR, `${payload.originalSlug}.md`))
    ) {
      rmSync(join(UPDATES_DIR, `${payload.originalSlug}.md`));
    }
    writeUpdate(value);
    return json(res, 200, { ok: true, slug: value.slug });
  }

  if (path === "/api/updates" && req.method === "DELETE") {
    const slug = safeSlug(url.searchParams.get("slug"));
    if (!slug) return json(res, 422, { error: "Invalid slug." });
    const file = join(UPDATES_DIR, `${slug}.md`);
    if (!existsSync(file)) return json(res, 404, { error: "Update not found." });
    rmSync(file);
    return json(res, 200, { ok: true });
  }

  if (path === "/api/collections" && req.method === "POST") {
    let payload;
    try {
      payload = JSON.parse(await readBody(req));
    } catch {
      return json(res, 400, { error: "Invalid JSON body." });
    }
    if (!payload.slug && payload.originalSlug) payload.slug = payload.originalSlug;
    const { errors, value } = validateCollectionPayload(payload);
    if (errors.length > 0) return json(res, 422, { errors });
    if (
      payload.originalSlug &&
      payload.originalSlug !== value.slug &&
      existsSync(join(COLLECTIONS_DIR, `${payload.originalSlug}.json`))
    ) {
      rmSync(join(COLLECTIONS_DIR, `${payload.originalSlug}.json`));
    }
    writeCollection(value.slug, {
      title: value.title,
      description: value.description,
      visibility: value.visibility,
      entries: value.entries,
      createdAt:
        readCollections().find((c) => c.slug === value.slug)?.createdAt ?? new Date().toISOString(),
    });
    return json(res, 200, { ok: true, slug: value.slug });
  }

  if (path === "/api/collections" && req.method === "DELETE") {
    const slug = safeSlug(url.searchParams.get("slug"));
    if (!slug) return json(res, 422, { error: "Invalid slug." });
    const file = join(COLLECTIONS_DIR, `${slug}.json`);
    if (!existsSync(file)) return json(res, 404, { error: "Collection not found." });
    rmSync(file);
    return json(res, 200, { ok: true });
  }

  if (path === "/api/publish" && req.method === "POST") {
    return json(res, 200, await publish());
  }

  if (path === "/api/preview-build" && req.method === "POST") {
    return json(res, 200, await runPreviewBuild());
  }

  // Pages -------------------------------------------------------------------
  if (path === "/preview") {
    return serveDist(res, "/");
  }
  if (path.startsWith("/preview/")) {
    return serveDist(res, path);
  }
  if (path === "/")
    return res
      .writeHead(200, { "content-type": "text/html; charset=utf-8" })
      .end(page("Dashboard", dashboardBody()));
  if (path === "/updates")
    return res
      .writeHead(200, { "content-type": "text/html; charset=utf-8" })
      .end(page("Updates", updatesListBody()));
  if (path === "/updates/new")
    return res
      .writeHead(200, { "content-type": "text/html; charset=utf-8" })
      .end(page("New update", updateFormBody(null)));
  if (path === "/updates/edit") {
    const update = readUpdates().find((u) => u.slug === url.searchParams.get("slug"));
    if (!update) return res.writeHead(404).end("Update not found");
    return res
      .writeHead(200, { "content-type": "text/html; charset=utf-8" })
      .end(page("Edit update", updateFormBody(update)));
  }
  if (path === "/collections")
    return res
      .writeHead(200, { "content-type": "text/html; charset=utf-8" })
      .end(page("Collections", collectionsListBody()));
  if (path === "/collections/new")
    return res
      .writeHead(200, { "content-type": "text/html; charset=utf-8" })
      .end(page("New collection", collectionFormBody(null)));
  if (path === "/collections/edit") {
    const collection = readCollections().find((c) => c.slug === url.searchParams.get("slug"));
    if (!collection) return res.writeHead(404).end("Collection not found");
    return res
      .writeHead(200, { "content-type": "text/html; charset=utf-8" })
      .end(page("Edit collection", collectionFormBody(collection)));
  }

  res.writeHead(404, { "content-type": "text/plain" }).end("Not found");
});

server.listen(PORT, HOST, () => {
  console.log(`T1TLS Content Studio — http://${HOST}:${PORT}/login`);
  console.log(`Session token: ${TOKEN}`);
  console.log("The studio is bound to 127.0.0.1 only — it is not reachable from the network.");
  console.log(
    "Content changes publish via the Publish action (git commit + push), which triggers the hosting rebuild.",
  );
});
