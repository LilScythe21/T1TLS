/**
 * Control Center page renderers. Every renderer reads real state (files,
 * git, dist) at request time and renders server-side HTML. Nothing here is a
 * mock: numbers come from the content store, health/link results come from
 * checks.mjs, and honest "not configured" notices replace fake integrations.
 */
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, extname } from "node:path";
import {
  readJson,
  readPrefs,
  readNotifications,
  unreadCount,
  readLockdown,
  readUsers,
  readTasks,
  readAudit,
  readSecurityEvents,
  audit,
} from "./store.mjs";
import {
  readUpdates,
  updateStatus,
  readCollections,
  readFlags,
  listVersions,
  escapeHtml,
} from "./content.mjs";
import {
  listMedia,
  findUsage,
  lastHealthRun,
  lastLinkCheck,
  listBackups,
  inspectBackup,
} from "./checks.mjs";
import { widget, stat, pill, table, row } from "./ui.mjs";

const e = escapeHtml;
const ROOT = process.cwd();
const DIST = join(ROOT, "dist");

function time(iso) {
  if (!iso) return "—";
  try {
    return new Date(iso).toISOString().replace("T", " ").slice(0, 16) + " UTC";
  } catch {
    return String(iso);
  }
}

function form(action, body, { method = "POST", cls = "inline", attrs = "", raw = false } = {}) {
  const api = method === "POST" && !raw ? " data-api-form" : "";
  return `<form class="${cls}" method="${method}" action="${e(action)}"${api} ${attrs}>${body}</form>`;
}

// --- 01 Dashboard -------------------------------------------------------------

export const WIDGET_TITLES = {
  overview: "Website overview",
  system: "System",
  health: "System health",
  content: "Recent content",
  activity: "Recent activity",
  security: "Security",
  tasks: "Scheduled tasks",
  backups: "Backups",
};

function builtPagesCount() {
  if (!existsSync(DIST)) return 0;
  return readdirSync(DIST).filter((f) => f.endsWith(".html")).length;
}

function contentStats() {
  const updates = readUpdates();
  const collections = readCollections();
  const counts = { published: 0, draft: 0, scheduled: 0, review: 0, other: 0 };
  for (const u of updates) {
    const s = updateStatus(u);
    if (s in counts) counts[s]++;
    else counts.other++;
  }
  const entries = collections.reduce((sum, c) => sum + (c.entries?.length ?? 0), 0);
  return { updates, collections, counts, entries };
}

function gitInfo() {
  const info = { branch: "unknown", dirty: 0, ahead: null, behind: null, commit: "unknown" };
  try {
    info.branch = execFileSync("git", ["rev-parse", "--abbrev-ref", "HEAD"], {
      cwd: ROOT,
      encoding: "utf8",
    }).trim();
    info.commit = execFileSync("git", ["rev-parse", "--short", "HEAD"], {
      cwd: ROOT,
      encoding: "utf8",
    }).trim();
    const status = execFileSync("git", ["status", "--porcelain"], {
      cwd: ROOT,
      encoding: "utf8",
    }).trim();
    info.dirty = status ? status.split("\n").length : 0;
    try {
      const counts = execFileSync(
        "git",
        ["rev-list", "--left-right", "--count", "origin/main...HEAD"],
        { cwd: ROOT, encoding: "utf8" },
      ).trim();
      const [behind, ahead] = counts.split("\t").map(Number);
      info.ahead = ahead;
      info.behind = behind;
    } catch {}
  } catch {}
  return info;
}

export function dashboardBody() {
  const prefs = readPrefs();
  const { updates, collections, counts, entries } = contentStats();
  const info = gitInfo();
  const health = lastHealthRun();
  const lockdown = readLockdown();
  const tasks = readTasks();
  const backups = listBackups();
  const maintenance = readJson("maintenance.json", { active: false });

  const bodies = {
    overview: () =>
      `<div class="stats">${stat(updates.filter((u) => updateStatus(u) === "published").length, "Published updates")}${stat(counts.draft + counts.review, "Drafts & in review")}${stat(counts.scheduled, "Scheduled")}${stat(collections.length, "Collections")}${stat(entries, "Collection entries")}${stat(builtPagesCount(), "Built pages")}</div>`,
    system: () =>
      table(
        ["Item", "Value"],
        [
          row("Version", e(readJson("version.json", { version: null }).version ?? "not recorded")),
          row(
            "Branch / commit",
            `${e(info.branch)} @ ${e(info.commit)}${info.dirty ? ` <span class="pill warning">${info.dirty} uncommitted</span>` : ""}`,
          ),
          row(
            "vs origin/main",
            info.ahead === null ? "unknown" : `${info.ahead} ahead / ${info.behind} behind`,
          ),
          row(
            "Data store",
            "File-based content store (.studio state + git-tracked content) — no SQL database",
          ),
          row(
            "Maintenance mode",
            maintenance.active
              ? '<span class="pill error">active</span>'
              : '<span class="pill ok">inactive</span>',
          ),
          row(
            "Lockdown",
            lockdown.active
              ? '<span class="pill error">active</span>'
              : '<span class="pill ok">inactive</span>',
          ),
        ],
      ),
    health: () => {
      if (!health)
        return '<div class="notice">No health run recorded yet — run checks from <a href="/health">System health</a>.</div>';
      const bad = health.results.filter((r) => r.status === "error" || r.status === "warning");
      return (
        `<div class="row"><span>Last run ${e(time(health.ranAt))}</span><a href="/health"><button class="small">Open monitor</button></a></div>` +
        (bad.length === 0
          ? '<div class="notice">All recorded checks healthy.</div>'
          : `<div class="error">${bad.map((r) => `${e(r.status)}: ${e(r.label)} — ${e(r.detail)}`).join("\n")}</div>`)
      );
    },
    content: () =>
      table(
        ["Update", "Status", "Date"],
        updates
          .slice(0, 5)
          .map((u) =>
            row(
              `<a href="/content/updates/${e(u.slug)}/edit">${e(u.title ?? u.slug)}</a>`,
              pill(updateStatus(u)),
              e(String(u.pubDate ?? "").slice(0, 10)),
            ),
          ),
        "No updates yet",
      ),
    activity: () =>
      table(
        ["When", "Event", "Resource"],
        readAudit(8).map((a) => row(e(time(a.at)), pill(a.type), e(a.resource || a.type))),
        "No activity recorded",
      ),
    security: () =>
      table(
        ["When", "Result", "Reason"],
        readSecurityEvents(5).map((s) =>
          row(
            e(time(s.at)),
            pill(s.ok ? "ok" : "error"),
            e(s.reason || (s.ok ? "login ok" : "failed login")),
          ),
        ),
        "No login events",
      ),
    tasks: () =>
      table(
        ["Task", "Enabled", "Last run", "Result"],
        Object.entries(tasks).map(([id, t]) =>
          row(
            e(t.label),
            pill(t.enabled ? "ok" : "unknown"),
            e(time(t.lastRun)),
            pill(t.lastResult ?? "unknown"),
          ),
        ),
        "No tasks configured",
      ),
    backups: () =>
      table(
        ["Backup", "Size", ""],
        backups
          .slice(0, 3)
          .map((b) =>
            row(
              e(b.file),
              `${(b.size / 1024).toFixed(1)} KiB`,
              '<a href="/backups"><button class="small">Manage</button></a>',
            ),
          ),
        "No backups yet",
      ),
  };

  const order = prefs.order.filter((id) => bodies[id]);
  for (const id of Object.keys(bodies)) if (!order.includes(id)) order.push(id);
  const widgets = order
    .filter((id) => !prefs.hidden.includes(id))
    .map((id) => widget({ id, title: WIDGET_TITLES[id], body: bodies[id]() }))
    .join("\n");
  return `<div class="row"><span class="muted">Drag widget headers to reorder · <a href="/dashboard-settings">customize</a></span></div>
<div class="grid cols-2" data-drag-list>${widgets}</div>`;
}

export function healthBody() {
  const health = lastHealthRun();
  const head = `<div class="row"><span class="muted">${health ? `Last run ${e(time(health.ranAt))}` : "Never run"}</span>
  ${form("/api/health", '<button type="submit" class="primary">Run checks now</button>')}</div>`;
  if (!health) return head + '<div class="empty">No health results yet.</div>';
  const rows = health.results.map((r) =>
    row(pill(r.status), e(r.label), e(r.detail), e(r.action || "—")),
  );
  return head + table(["Status", "Check", "Detail", "Suggested action"], rows);
}

export function notificationsBody() {
  const items = readNotifications();
  const rows = items.map(
    (n) =>
      `<tr><td>${e(time(n.at))}</td><td>${pill(n.severity)}</td><td>${pill(n.category)}</td><td><b>${e(n.title)}</b>${n.body ? `<div class="muted" style="white-space:pre-wrap">${e(n.body)}</div>` : ""}</td>
<td class="actions">${n.read ? '<span class="muted">read</span>' : form("/api/notifications", '<button class="small">Mark read</button>', { attrs: `<input type="hidden" name="action" value="read"><input type="hidden" name="id" value="${e(n.id)}">` })}${form("/api/notifications", '<button class="small danger" data-confirm="Dismiss this notification?">Dismiss</button>', { attrs: `<input type="hidden" name="action" value="dismiss"><input type="hidden" name="id" value="${e(n.id)}">` })}</td></tr>`,
  );
  const readAll = items.some((n) => !n.read)
    ? form("/api/notifications", '<button class="small">Mark all read</button>', {
        attrs: '<input type="hidden" name="action" value="read-all">',
      })
    : "";
  return `${readAll}${table(["When", "Severity", "Category", "Notification", "Actions"], rows, "No notifications")}`;
}

export function dashboardSettingsBody() {
  const prefs = readPrefs();
  const boxes = Object.keys(WIDGET_TITLES)
    .map(
      (id) =>
        `<label style="display:flex;gap:0.5rem;align-items:center;font-weight:400"><input type="checkbox" name="widget" value="${id}" ${prefs.hidden.includes(id) ? "" : "checked"}> ${e(WIDGET_TITLES[id])}</label>`,
    )
    .join("");
  const presets = [
    ["default", "Default layout"],
    ["content", "Content-focused"],
    ["security", "Security-focused"],
    ["system", "System-focused"],
  ]
    .map(([id, label]) =>
      form("/api/prefs", `<button class="small">${e(label)}</button>`, {
        attrs: `<input type="hidden" name="action" value="preset"><input type="hidden" name="preset" value="${id}">`,
      }),
    )
    .join(" ");
  return `<div class="card"><h2 style="margin-top:0">Widgets</h2>
${form("/api/prefs", `${boxes}<label>Density</label><select name="density"><option value="comfortable" ${prefs.density === "comfortable" ? "selected" : ""}>Comfortable</option><option value="compact" ${prefs.density === "compact" ? "selected" : ""}>Compact</option></select><div class="toolbar"><button type="submit" class="primary">Save preferences</button></div>`, { attrs: "data-api-form" })}</div>
<div class="card"><h2 style="margin-top:0">Presets & reset</h2><div class="toolbar">${presets}
${form("/api/prefs", '<button class="small danger" data-confirm="Restore the default dashboard layout?">Restore default layout</button>', { attrs: '<input type="hidden" name="action" value="reset">' })}</div></div>`;
}

// --- 05/06/07/08/09 Content -----------------------------------------------------

export function updatesListBody() {
  const updates = readUpdates();
  const rows = updates.map((u) => {
    const s = updateStatus(u);
    return `<tr><td><input type="checkbox" name="select" value="${e(u.slug)}"></td><td><a href="/content/updates/${e(u.slug)}/edit">${e(u.title ?? u.slug)}</a><div class="muted mono">/updates/${e(u.slug)}</div></td><td>${pill(s)}</td><td>${e(u.category || "—")}</td><td>${e(String(u.pubDate ?? "").slice(0, 10))}</td>
<td class="actions"><a href="/content/updates/${e(u.slug)}/edit"><button class="small">Edit</button></a>${form("/api/status", '<button class="small danger" data-confirm="Delete this update? A version snapshot is kept.">Delete</button>', { attrs: `<input type="hidden" name="kind" value="updates"><input type="hidden" name="slug" value="${e(u.slug)}"><input type="hidden" name="action" value="delete">` })}</td></tr>`;
  });
  const bulk = `<div class="toolbar"><span class="muted">Bulk:</span>
  ${form("/api/bulk", '<button class="small">Publish</button>', { attrs: 'data-bulk="publish"' })}
  ${form("/api/bulk", '<button class="small">Set draft</button>', { attrs: 'data-bulk="draft"' })}
  ${form("/api/bulk", '<button class="small">Archive</button>', { attrs: 'data-bulk="archive"' })}
  ${form("/api/bulk", '<button class="small danger" data-confirm="Delete all selected updates?">Delete</button>', { attrs: 'data-bulk="delete"' })}</div>`;
  const head = `<div class="row"><a href="/content/updates/new"><button class="primary">New update</button></a></div>`;
  return (
    head +
    bulk +
    table(["", "Title", "Status", "Category", "Date", "Actions"], rows, "No updates yet")
  );
}

export function updateFormBody({ slug = null, values = {}, errors = [] } = {}) {
  const v = (key) => e(String(values[key] ?? ""));
  const statuses = ["draft", "review", "approved", "published", "archived", "rejected"];
  const statusOptions = statuses
    .map((s) => `<option value="${s}" ${values.status === s ? "selected" : ""}>${s}</option>`)
    .join("");
  const errHtml = errors.length ? `<div class="error">${errors.map(e).join("\n")}</div>` : "";
  return `${errHtml}
<form method="POST" action="/api/updates" data-api-form data-unsaved>
  <input type="hidden" name="original" value="${e(slug ?? "")}">
  <label>Slug (URL)</label><input name="slug" value="${v("slug")}" required pattern="[a-z0-9][a-z0-9-]{0,79}">
  <label>Title</label><input name="title" value="${v("title")}" required minlength="3" maxlength="120">
  <label>Description</label><textarea name="description" required minlength="10" maxlength="300">${v("description")}</textarea>
  <label>Category (optional)</label><input name="category" value="${v("category")}" maxlength="40">
  <label>Publication date (future dates schedule the update)</label><input name="pubDate" type="datetime-local" value="${v("pubDate")}" required>
  <label>Status</label><select name="status">${statusOptions}</select>
  <label>Content (Markdown)</label><textarea name="body" class="body" required>${v("body")}</textarea>
  <div class="toolbar"><button type="submit" class="primary">${slug ? "Save changes" : "Create update"}</button><a href="/content/updates"><button type="button">Cancel</button></a></div>
</form>`;
}

export function collectionsListBody() {
  const collections = readCollections();
  const rows = collections.map(
    (c) =>
      `<tr><td><a href="/content/collections/${e(c.slug)}/edit">${e(c.title)}</a><div class="muted mono">/collections/${e(c.slug)}</div></td><td>${pill(c.visibility ?? "published")}</td><td>${c.entries?.length ?? 0}</td><td>${e(String(c.updatedAt ?? "").slice(0, 10))}</td>
<td class="actions"><a href="/content/collections/${e(c.slug)}/edit"><button class="small">Edit</button></a>${form("/api/status", '<button class="small danger" data-confirm="Delete this collection? A version snapshot is kept.">Delete</button>', { attrs: `<input type="hidden" name="kind" value="collections"><input type="hidden" name="slug" value="${e(c.slug)}"><input type="hidden" name="action" value="delete">` })}</td></tr>`,
  );
  return (
    `<div class="row"><a href="/content/collections/new"><button class="primary">New collection</button></a></div>` +
    table(["Title", "Visibility", "Entries", "Updated", "Actions"], rows, "No collections yet")
  );
}

export function collectionFormBody({ slug = null, values = {}, errors = [] } = {}) {
  const v = (key) => e(String(values[key] ?? ""));
  const entriesJson = values.entries
    ? e(JSON.stringify(values.entries, null, 2))
    : e(
        JSON.stringify(
          [
            {
              id: "example-entry",
              title: "Example title",
              url: "https://example.com",
              description: "",
              active: true,
            },
          ],
          null,
          2,
        ),
      );
  const errHtml = errors.length ? `<div class="error">${errors.map(e).join("\n")}</div>` : "";
  return `${errHtml}
<form method="POST" action="/api/collections" data-api-form data-unsaved>
  <input type="hidden" name="original" value="${e(slug ?? "")}">
  <label>Slug (URL)</label><input name="slug" value="${v("slug")}" required pattern="[a-z0-9][a-z0-9-]{0,79}">
  <label>Title</label><input name="title" value="${v("title")}" required minlength="2" maxlength="80">
  <label>Description (optional)</label><textarea name="description" maxlength="300">${v("description")}</textarea>
  <label>Visibility</label><select name="visibility"><option value="published" ${values.visibility !== "draft" ? "selected" : ""}>published</option><option value="draft" ${values.visibility === "draft" ? "selected" : ""}>draft</option></select>
  <label>Entries (JSON array — id, title, url, description?, active?)</label><textarea name="entries" class="body">${entriesJson}</textarea>
  <div class="toolbar"><button type="submit" class="primary">${slug ? "Save changes" : "Create collection"}</button><a href="/content/collections"><button type="button">Cancel</button></a></div>
</form>`;
}

export function pagesBody() {
  const flags = readFlags();
  const sectionRows = Object.entries(flags.sections).map(
    ([key, value]) =>
      `<tr><td class="mono">${e(key)}</td><td>${pill(value ? "ok" : "unknown")}</td><td>${form("/api/flags", `<button class="small">${value ? "Disable" : "Enable"}</button>`, { attrs: `<input type="hidden" name="target" value="sections:${e(key)}"><input type="hidden" name="value" value="${value ? "false" : "true"}">` })}</td></tr>`,
  );
  const navRows = Object.entries(flags.navPlatform).map(
    ([label, present]) =>
      `<tr><td class="mono">${e(label)}</td><td>${pill(present ? "ok" : "unknown")}</td><td>${form("/api/flags", `<button class="small">${present ? "Remove from nav" : "Add to nav"}</button>`, { attrs: `<input type="hidden" name="target" value="nav:${e(label)}"><input type="hidden" name="value" value="${present ? "false" : "true"}">` })}</td></tr>`,
  );
  const distPages = existsSync(DIST)
    ? readdirSync(DIST)
        .filter((f) => f.endsWith(".html"))
        .map((f) => {
          const html = readFileSync(join(DIST, f), "utf8");
          const title = /<title>([^<]*)<\/title>/.exec(html)?.[1] ?? "";
          return row(
            e("/" + f.replace(/\.html$/, "")),
            e(title),
            `<a href="/preview/${e(f)}" target="_blank"><button class="small">Preview</button></a>`,
          );
        })
    : [];
  return `<div class="notice">This panel exposes only configuration that the existing architecture genuinely supports: homepage sections and platform navigation links in <span class="mono">src/config/site.ts</span>, each change snapshotted and audited. Full drag-and-drop section reordering would require component changes and is deliberately not faked here.</div>
<h2>Homepage sections</h2>${table(["Section key", "State", "Action"], sectionRows, "No configurable sections found")}
<h2>Platform navigation links</h2>${table(["Nav item", "In header", "Action"], navRows)}
<h2>Built pages (dist/)</h2>${table(["Route", "Title", "Preview"], distPages, "No build output — run a rebuild")}`;
}

export function compareBody({ kind, slug, versions, selected, diff }) {
  const back = kind === "updates" ? "/content/updates" : "/content/collections";
  const versionRows = versions.map(
    (v) =>
      `<tr><td class="mono">${e(v.ts)}</td><td>${v.size} B</td><td class="actions"><a href="${back}?compare=${encodeURIComponent(slug)}&kind=${kind}&version=${encodeURIComponent(v.file)}"><button class="small">Compare</button></a>${form("/api/restore", `<button class="small danger" data-confirm="Restore this version? The current file is snapshotted first.">Restore</button>`, { attrs: `<input type="hidden" name="kind" value="${e(kind)}"><input type="hidden" name="slug" value="${e(slug)}"><input type="hidden" name="file" value="${e(v.file)}">` })}</td></tr>`,
  );
  let diffHtml = '<div class="empty">Select a version to compare it with the current file.</div>';
  if (diff) {
    diffHtml = `<div class="card mono">${diff
      .map((d) =>
        d.type === "same"
          ? `<span class="diff-same">  ${e(d.text)}</span>`
          : d.type === "added"
            ? `<span class="diff-add">+ ${e(d.text)}</span>`
            : `<span class="diff-remove">- ${e(d.text)}</span>`,
      )
      .join("\n")}</div>`;
  }
  return `<div class="notice">Comparing version <b>${e(selected ?? "—")}</b> against the current file. Restoring snapshots the current file first, so no newer change is silently overwritten.</div>
<h2>Versions</h2>${table(["Timestamp (UTC)", "Size", "Actions"], versionRows, "No saved versions yet")}
<h2>Diff</h2>${diffHtml}`;
}

export function translationsBody() {
  const files = [];
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const p = join(dir, entry.name);
      if (entry.isDirectory()) walk(p);
      else if (/\.(astro|ts|js|tsx)$/.test(entry.name)) files.push(p);
    }
  };
  walk(join(ROOT, "src"));
  const jp = /[\u3040-\u30ff\u4e00-\u9fff]+/g;
  const rows = [];
  let total = 0;
  for (const file of files) {
    const text = readFileSync(file, "utf8");
    const matches = [...new Set(text.match(jp) ?? [])];
    if (matches.length > 0) {
      total += matches.length;
      rows.push(
        row(
          e(file.slice(ROOT.length + 1)),
          matches.length,
          `<span class="mono">${e(matches.slice(0, 6).join(", "))}${matches.length > 6 ? " …" : ""}</span>`,
        ),
      );
    }
  }
  return `<div class="notice">T1TLS is a single-language site (Japanese-flavoured English copy is hardcoded in components). There is no i18n framework or translation catalogue in this architecture, so this panel is an honest <b>inventory</b> of embedded Japanese strings — not a translation editor. A full Translation Management Center would require introducing an i18n layer, which is out of scope for a non-breaking change.</div>
<div class="row"><a href="/api/translations/export"><button class="small">Export inventory (JSON)</button></a><span class="muted">${total} unique strings across ${rows.length} files</span></div>
${table(["File", "Strings", "Sample"], rows, "No Japanese strings found")}`;
}

// --- 06 Media --------------------------------------------------------------------

export function mediaBody({ query = "", usage = "" } = {}) {
  const { assets, sharpAvailable } = listMedia();
  const filtered = query
    ? assets.filter((a) => a.path.toLowerCase().includes(query.toLowerCase()))
    : assets;
  const usageHtml = usage
    ? (() => {
        const usages = findUsage(usage);
        return `<div class="card"><h2 style="margin-top:0">Usage: ${e(usage)}</h2>${usages.length ? `<ul>${usages.map((u) => `<li class="mono">${e(u)}</li>`).join("")}</ul>` : '<div class="muted">No references found in src/ or public/ metadata.</div>'}</div>`;
      })()
    : "";
  const rows = filtered.map(
    (a) =>
      `<tr><td class="mono">${e(a.path)}</td><td>${e(a.dir)}</td><td>${(a.size / 1024).toFixed(1)} KiB</td><td>${e(a.ext)}</td><td>${a.critical ? '<span class="pill error">critical</span>' : `<a href="/media?usage=${encodeURIComponent(a.path)}"><button class="small">Usage</button></a>`}</td>
<td class="actions">${/\.(png|jpe?g)$/i.test(a.path) ? form("/api/media/action", '<button class="small">→ WebP</button>', { attrs: `<input type="hidden" name="action" value="webp"><input type="hidden" name="name" value="${e(a.path)}">` }) : ""}${form("/api/media/action", '<button class="small danger" data-confirm="Delete this asset?">Delete</button>', { attrs: `<input type="hidden" name="action" value="delete"><input type="hidden" name="name" value="${e(a.path)}">` })}</td></tr>`,
  );
  return `${usageHtml}
<div class="card"><h2 style="margin-top:0">Upload</h2>
${form("/api/media/upload", '<input type="file" name="file" accept=".png,.jpg,.jpeg,.webp,.avif,.svg,.ico,.gif" required><div class="toolbar"><button type="submit" class="primary">Upload</button></div>', { cls: "", attrs: 'enctype="multipart/form-data"', raw: true })}
<div class="muted">Max 5 MB. Allowed: png, jpg, jpeg, webp, avif, svg (scripts rejected), ico, gif. Files land in public/media/.${sharpAvailable ? "" : " sharp not installed — WebP conversion disabled."}</div></div>
${form("/media", `<input name="q" value="${e(query)}" placeholder="Search assets…"><div class="toolbar"><button class="small">Search</button></div>`, { method: "GET" })}
${table(["Path", "Location", "Size", "Type", "Usage", "Actions"], rows, "No media assets")}`;
}

// --- 10/11/12/13 Security ----------------------------------------------------------

export function securityBody({ viewerCreated = null } = {}) {
  const users = readUsers();
  const lockdown = readLockdown();
  const events = readSecurityEvents(30);
  const eventRows = events.map((s) =>
    row(
      e(time(s.at)),
      pill(s.ok ? "ok" : "error"),
      e(s.reason || (s.ok ? "login ok" : "failed login")),
      `<span class="mono muted">${e(s.ua.slice(0, 60))}</span>`,
    ),
  );
  return `
<div class="grid cols-2">
${widget({ id: "roles", title: "Roles", body: table(["Role", "Access", "State"], [row("Owner", "Full administration (studio token)", pill("ok")), row("Viewer", "Read-only dashboard, no mutations", users.viewer ? pill("ok") : pill("unknown"))]) + `<div class="notice">Single-owner model: the studio token in <span class="mono">.studio/token</span> is the Owner. A separate read-only Viewer token can be issued below. Fine-grained multi-user accounts would require a real user database and are not faked.</div>` })}
${widget({ id: "viewer", title: "Viewer token", body: (viewerCreated ? `<div class="notice">New viewer token (shown once): <span class="mono">${e(viewerCreated)}</span></div>` : "") + (users.viewer ? `Created ${e(time(users.viewer.created))}` : "No viewer token issued") + `<div class="toolbar">${form("/api/viewer", '<button class="small">Generate token</button>', { attrs: '<input type="hidden" name="action" value="create">' })}${users.viewer ? form("/api/viewer", '<button class="small danger" data-confirm="Revoke the viewer token?">Revoke</button>', { attrs: '<input type="hidden" name="action" value="revoke">' }) : ""}</div>` })}
${widget({ id: "lockdown", title: "Emergency lockdown", body: (lockdown.active ? `<div class="error">ACTIVE since ${e(time(lockdown.at))} — reason: ${e(lockdown.reason || "not given")} (by ${e(lockdown.by ?? "owner")})</div>` : '<div class="notice">Inactive. All mutations allowed for the Owner.</div>') + `<div class="notice">While active, every mutating API returns 503 — except lockdown control, session revocation and dashboard preferences, so you cannot lock yourself out.</div>` + (lockdown.active ? form("/api/lockdown", '<button class="primary" data-confirm="Disable lockdown and restore normal administration?">Disable lockdown</button>', { attrs: '<input type="hidden" name="active" value="false">' }) : form("/api/lockdown", '<label>Reason</label><input name="reason" placeholder="Suspected incident" required><div class="toolbar"><button class="danger" data-confirm="Enable emergency lockdown? All content mutations will be blocked.">Enable lockdown</button></div>', { attrs: '<input type="hidden" name="active" value="true">' })) })}
</div>
<h2>Login security events</h2>
<p class="muted">Auth is protected with a 5-failure / 10-minute lockout plus progressive delay on repeated failures. Events below are also written to the audit log.</p>
${table(["When", "Result", "Detail", "Client"], eventRows, "No login events recorded")}`;
}

export function sessionsBody(sessions, currentSid) {
  const rows = Object.entries(sessions).map(
    ([sid, s]) =>
      `<tr><td class="mono">${e(sid.slice(0, 8))}…</td><td>${pill(s.role)}</td><td>${e(time(s.created))}</td><td>${e(time(s.last))}</td><td>${e(s.expires)}</td><td>${sid === currentSid ? '<span class="pill ok">current session</span>' : ""}</td>
<td>${sid === currentSid ? "" : form("/api/sessions", '<button class="small danger" data-confirm="Revoke this session?">Revoke</button>', { attrs: `<input type="hidden" name="action" value="revoke"><input type="hidden" name="sid" value="${e(sid)}">` })}</td></tr>`,
  );
  const others =
    Object.keys(sessions).length > 1
      ? form(
          "/api/sessions",
          '<button class="danger" data-confirm="Revoke every session except this one?">Revoke all other sessions</button>',
          { attrs: '<input type="hidden" name="action" value="revoke-others">' },
        )
      : "";
  return `<div class="notice">Sessions are HttpOnly SameSite=Strict cookies with 12-hour server-side expiry. Identifiers are only ever shown truncated.</div>${others}
${table(["Session", "Role", "Created", "Last activity", "Expires", "", "Actions"], rows)}`;
}

export function auditBody(filter = "") {
  const entries = readAudit(300).filter(
    (a) => !filter || a.type.includes(filter) || a.resource.includes(filter),
  );
  const rows = entries.map(
    (a) =>
      `<tr><td>${e(time(a.at))}</td><td class="mono">${e(a.type)}</td><td>${a.ok ? pill("ok") : pill("error")}</td><td>${e(a.user)}</td><td class="mono">${e(a.resource)}</td><td class="mono muted">${e(JSON.stringify(a.meta ?? {}).slice(0, 90))}</td></tr>`,
  );
  return `${form("/audit", `<input name="q" value="${e(filter)}" placeholder="Filter by type or resource…"><div class="toolbar"><button class="small">Filter</button></div>`, { method: "GET" })}
<div class="row"><span class="muted">${entries.length} entries (latest 300)</span><a href="/api/audit/export"><button class="small">Export JSONL</button></a></div>
${table(["When (UTC)", "Event", "Result", "User", "Resource", "Meta"], rows, "No audit entries")}`;
}

// --- 14/15/16 Operations -------------------------------------------------------------

export function operationsBody() {
  const maintenance = readJson("maintenance.json", {
    active: false,
    title: "",
    message: "",
    until: "",
  });
  const flags = readFlags();
  const sectionRows = Object.entries(flags.sections).map(
    ([key, value]) =>
      `<tr><td class="mono">${e(key)}</td><td>${pill(value ? "ok" : "unknown")}</td><td>${form("/api/flags", `<button class="small">${value ? "Disable" : "Enable"}</button>`, { attrs: `<input type="hidden" name="target" value="sections:${e(key)}"><input type="hidden" name="value" value="${value ? "false" : "true"}">` })}</td></tr>`,
  );
  const navRows = Object.entries(flags.navPlatform).map(
    ([label, present]) =>
      `<tr><td class="mono">${e(label)}</td><td>${pill(present ? "ok" : "unknown")}</td><td>${form("/api/flags", `<button class="small">${present ? "Remove from nav" : "Add to nav"}</button>`, { attrs: `<input type="hidden" name="target" value="nav:${e(label)}"><input type="hidden" name="value" value="${present ? "false" : "true"}">` })}</td></tr>`,
  );
  return `
<div class="grid cols-2">
${widget({
  id: "maintenance",
  title: "Maintenance mode",
  body:
    (maintenance.active
      ? `<div class="error">MAINTENANCE ACTIVE — the studio's built-in preview server serves the maintenance page with HTTP 503 for public routes.</div>`
      : '<div class="notice">Inactive.</div>') +
    `<form method="POST" action="/api/maintenance" data-api-form>
<label>Title</label><input name="title" value="${e(maintenance.title ?? "")}" maxlength="80">
<label>Message</label><textarea name="message" maxlength="400">${e(maintenance.message ?? "")}</textarea>
<label>Estimated completion (optional — leave empty if unknown)</label><input name="until" value="${e(maintenance.until ?? "")}" placeholder="e.g. 2025-01-15 18:00 UTC">
<div class="toolbar"><button type="submit" name="active" value="${maintenance.active ? "false" : "true"}" class="${maintenance.active ? "primary" : "danger"}" ${maintenance.active ? "" : 'data-confirm="Enable maintenance mode? Public preview routes will serve a 503 maintenance page."'}>${maintenance.active ? "End maintenance" : "Enable maintenance"}</button></div>
</form><div class="notice"><b>Hosting limitation (honest scope):</b> t1tls.pages.dev is fully static. Cloudflare Pages cannot read this local state file, so production maintenance enforcement requires a platform feature (e.g. Cloudflare Access or a Pages project pause) — it is <b>blocked by external configuration</b> and is not faked here. A ready-to-upload <a href="/api/maintenance/export">maintenance.html</a> is provided for manual use.</div>`,
})}
</div>
<h2>Feature flags</h2>
<div class="notice">Flags are real configuration in <span class="mono">src/config/site.ts</span> (snapshotted to <span class="mono">.studio/history/config/</span> before every change) and take effect on the next build. Homepage sections can be toggled without code edits; navigation links likewise. Critical functionality (auth, recovery, security pages) is deliberately not flag-gated.</div>
<h3>Homepage sections</h3>${table(["Key", "Enabled", "Action"], sectionRows, "No sections found")}
<h3>Header navigation</h3>${table(["Item", "Present", "Action"], navRows)}`;
}

export function linksBody() {
  const last = lastLinkCheck();
  const head = `<div class="row"><span class="muted">${last ? `Last scan ${e(time(last.ranAt))}` : "Never scanned"}</span>
  ${form("/api/links", '<button type="submit" class="primary">Run scan</button>')}</div>`;
  if (!last) return head + '<div class="empty">No link check has run yet.</div>';
  const rows = last.results.map(
    (r) =>
      `<tr><td class="mono" style="max-width:22rem;overflow-wrap:anywhere">${e(r.url)}</td><td>${pill(r.kind)}</td><td>${pill(r.status)}</td><td>${r.code ?? "—"}</td><td>${r.pages}</td></tr>`,
  );
  return (
    head +
    `<div class="stats">${stat(last.total, "Links found")}${stat(last.ok, "Healthy")}${stat(last.broken, "Broken")}${stat(last.inconclusive, "Inconclusive")}${stat(last.unchecked, "Unchecked (batch cap)")}</div>
<div class="notice">External requests are batched (max 25 per scan), rate-limited and time-boxed. Blocked/anti-bot responses are reported as <b>inconclusive</b>, never as broken.</div>
${table(["URL", "Kind", "Status", "HTTP", "Pages"], rows)}`
  );
}

export function tasksBody() {
  const tasks = readTasks();
  const rows = Object.entries(tasks).map(
    ([id, t]) =>
      `<tr><td class="mono">${e(id)}</td><td>${e(t.label)}</td><td>${pill(t.enabled ? "ok" : "unknown")}</td><td>every ${t.intervalHours}h</td><td>${e(time(t.lastRun))}</td><td>${pill(t.lastResult ?? "unknown")}</td>
<td class="actions">${form("/api/tasks", `<button class="small">${t.enabled ? "Disable" : "Enable"}</button>`, { attrs: `<input type="hidden" name="id" value="${e(id)}"><input type="hidden" name="action" value="${t.enabled ? "disable" : "enable"}">` })}${form("/api/tasks", '<button class="small">Run now</button>', { attrs: `<input type="hidden" name="id" value="${e(id)}"><input type="hidden" name="action" value="run">` })}</td></tr>`,
  );
  const historyRows = Object.entries(tasks)
    .flatMap(([id, t]) =>
      t.history
        .slice(0, 5)
        .map((h) => row(e(time(h.at)), e(id), h.ok ? pill("ok") : pill("error"), e(h.detail))),
    )
    .slice(0, 12);
  return `<div class="notice"><b>Reliability limitation (honest scope):</b> tasks execute inside the studio process while it is running (60 s scheduler tick, every ${"intervalHours"} against lastRun). They are <b>not</b> a hosting cron and do not run while the studio is closed. For always-on scheduling, wire these same functions to Cloudflare cron triggers or a CI cron — the task functions in <span class="mono">scripts/studio/checks.mjs</span> are importable and idempotent.</div>
${table(["ID", "Task", "Enabled", "Interval", "Last run", "Result", "Actions"], rows)}
<h2>Recent executions</h2>${table(["When", "Task", "Result", "Detail"], historyRows, "No executions recorded")}`;
}

// --- 18/19/20 Advanced ------------------------------------------------------------

export function dataBody() {
  const dirs = [
    ["src/content/updates", join(ROOT, "src/content/updates")],
    ["src/content/collections", join(ROOT, "src/content/collections")],
    [".studio (state)", join(ROOT, ".studio")],
    [".studio/backups", join(ROOT, ".studio", "backups")],
    [".studio/history", join(ROOT, ".studio", "history")],
  ];
  const rows = dirs.map(([label, dir]) => {
    if (!existsSync(dir)) return row(e(label), "0", "0 B", pill("unknown"));
    const files = readdirSync(dir, { withFileTypes: true }).flatMap((d) => {
      const p = join(dir, d.name);
      return d.isFile() ? [p] : [];
    });
    const bytes = files.reduce((sum, f) => sum + statSync(f).size, 0);
    let integrity = pill("ok");
    if (label.includes("collections")) {
      for (const f of files) {
        try {
          JSON.parse(readFileSync(f, "utf8"));
        } catch {
          integrity = `<span class="pill error">invalid JSON: ${e(f.split("/").pop())}</span>`;
          break;
        }
      }
    }
    return row(e(label), files.length, `${(bytes / 1024).toFixed(1)} KiB`, integrity);
  });
  const stateFiles = existsSync(join(ROOT, ".studio"))
    ? readdirSync(join(ROOT, ".studio")).filter((f) => f.endsWith(".json") || f.endsWith(".jsonl"))
    : [];
  const stateRows = stateFiles.map((f) =>
    row(e(f), `${(statSync(join(ROOT, ".studio", f)).size / 1024).toFixed(1)} KiB`),
  );
  return `<div class="notice"><b>Honest scope:</b> T1TLS has no SQL database — content is git-tracked files and administration state is JSON under <span class="mono">.studio/</span>. This panel is a real data-store inspector (sizes, counts, integrity). A SQL console would require an actual database and is deliberately not simulated.</div>
<h2>Stores</h2>${table(["Store", "Files", "Size", "Integrity"], rows)}
<h2>State files</h2>${table(["File", "Size"], stateRows, "No state yet")}
<h2>Backup coverage</h2>
<div class="notice">Backups archive <span class="mono">src/content</span>, <span class="mono">src/config</span> and all <span class="mono">.studio</span> JSON/JSONL state, and are verified with <span class="mono">tar -tzf</span> before success is reported.</div>`;
}

export function releasesBody() {
  const info = gitInfo();
  let log = [];
  try {
    log = execFileSync("git", ["log", "-20", "--date=iso", "--pretty=format:%h%x09%ad%x09%s"], {
      cwd: ROOT,
      encoding: "utf8",
    })
      .split("\n")
      .map((line) => line.split("\t"));
  } catch {}
  const rows = log.map(([hash, date, subject]) =>
    row(`<span class="mono">${e(hash)}</span>`, e(String(date).slice(0, 16)), e(subject)),
  );
  return `<div class="stats">${stat(info.branch, "Branch")}${stat(info.commit, "HEAD commit")}${stat(info.ahead === null ? "?" : info.ahead, "Ahead of origin/main")}${stat(info.behind === null ? "?" : info.behind, "Behind")}${stat(info.dirty, "Uncommitted files")}</div>
<div class="row">${form("/api/preview-build", '<button class="small">Rebuild preview (npm run build)</button>')}
${form("/api/publish", '<button class="danger" data-confirm="Commit src/content + src/config changes and push the current branch to origin?">Commit & push content</button>')}</div>
<div class="notice"><b>Deployment status: not configured.</b> This studio has no Cloudflare API token, so it cannot query or trigger t1tls.pages.dev deployments and will never pretend to. Pushing to the integrated branch triggers Cloudflare Pages' own Git integration; verify results in the Cloudflare dashboard. A GitHub token with Actions access could enable real deployment tracking later.</div>
<h2>Recent commits</h2>${table(["Commit", "Date (UTC)", "Subject"], rows, "git history unavailable")}`;
}

export function backupsBody() {
  const backups = listBackups();
  const rows = backups.map(
    (b) =>
      `<tr><td class="mono">${e(b.file)}</td><td>${(b.size / 1024).toFixed(1)} KiB</td><td class="actions"><a href="/backups/inspect?file=${encodeURIComponent(b.file)}"><button class="small">Inspect</button></a>
${form("/api/backup/restore", '<button class="small danger" data-confirm="Restoring will overwrite src/content and src/config with this backup. A safety backup is taken first. Continue?">Restore…</button>', { attrs: `<input type="hidden" name="file" value="${e(b.file)}"><input type="hidden" name="phase" value="restore">` })}</td></tr>`,
  );
  return `<div class="row">${form("/api/backup", '<button type="submit" class="primary">Create backup now</button>')}
${form("/api/backup", '<button class="small">Prune (keep 10)</button>', { attrs: '<input type="hidden" name="action" value="prune">' })}</div>
<div class="notice">Each backup archives <span class="mono">src/content</span>, <span class="mono">src/config</span> and <span class="mono">.studio</span> state into <span class="mono">.studio/backups/</span> and is verified by listing the archive before success is reported. Restores always take a safety backup of the current state first. Note: backups live on this machine only — there is no remote storage configured, and none is faked.</div>
${table(["Archive", "Size", "Actions"], rows, "No backups yet")}`;
}

export function backupInspectBody(file) {
  let listing = [];
  let error = "";
  try {
    listing = inspectBackup(file);
  } catch (err) {
    error = err.message;
  }
  return `<div class="row"><a href="/backups"><button class="small">← All backups</button></a><span class="mono">${e(file)}</span></div>
${error ? `<div class="error">${e(error)}</div>` : `<div class="notice">${listing.length} entries — verified readable archive.</div><pre class="log">${e(listing.join("\n"))}</pre>`}`;
}

// --- Maintenance page (served by studio preview with 503) --------------------------

export function maintenanceHtml() {
  const config = readJson("maintenance.json", { active: false, title: "", message: "", until: "" });
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Maintenance — T1TLS</title><style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#0b0b0d;color:#f4f1ea;font:15px/1.6 system-ui,sans-serif;text-align:center;padding:1.5rem}.card{max-width:26rem;border:1px solid #27272f;border-radius:14px;padding:2rem}h1{font-size:1.2rem;letter-spacing:.1em}h1 span{color:#e8442f}p{color:#a3a0a8}</style></head><body><div class="card"><h1>T1TLS <span>— MAINTENANCE</span></h1><p>${e(config.message || "The site is temporarily offline for maintenance. Please check back soon.")}</p>${config.until ? `<p class="mono">${e(config.until)}</p>` : ""}</div></body></html>`;
}
