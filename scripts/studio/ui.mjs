/**
 * Control Center shared UI: layout shell, sidebar navigation (5 groups),
 * tables, status pills, widget shells and small client helpers.
 */
import { escapeHtml } from "./content.mjs";

const e = escapeHtml;

export const NAV_GROUPS = [
  {
    label: "Dashboard",
    items: [
      ["/", "Overview"],
      ["/health", "System health"],
      ["/notifications", "Notifications"],
      ["/dashboard-settings", "Customize"],
    ],
  },
  {
    label: "Content",
    items: [
      ["/content/updates", "Updates"],
      ["/content/collections", "Collections"],
      ["/content/pages", "Pages & sections"],
      ["/content/compare", "Compare versions"],
      ["/media", "Media library"],
      ["/content/translations", "Translation inventory"],
    ],
  },
  {
    label: "Security",
    items: [
      ["/security", "Access & lockdown"],
      ["/sessions", "Active sessions"],
      ["/audit", "Audit log"],
    ],
  },
  {
    label: "Operations",
    items: [
      ["/operations", "Maintenance & flags"],
      ["/links", "Link integrity"],
      ["/tasks", "Scheduled tasks"],
    ],
  },
  {
    label: "Advanced",
    items: [
      ["/data", "Data store"],
      ["/releases", "Releases & deploys"],
      ["/backups", "Backups"],
      ["/preview", "Preview site"],
    ],
  },
];

export function css(density = "comfortable") {
  return `
:root { color-scheme: dark; }
* { box-sizing: border-box; }
body { margin: 0; background: #0b0b0d; color: #f4f1ea; font: 14px/1.55 system-ui, -apple-system, sans-serif; }
a { color: #e8442f; text-decoration: none; }
a:hover { text-decoration: underline; }
.layout { display: flex; min-height: 100vh; }
.sidebar { width: 15rem; flex-shrink: 0; border-right: 1px solid #27272f; background: #0e0e11; padding: 1rem 0.75rem; position: sticky; top: 0; height: 100vh; overflow-y: auto; }
.brand { font-weight: 700; letter-spacing: 0.08em; padding: 0.25rem 0.75rem 0.75rem; }
.brand span { color: #e8442f; }
.group { margin-top: 1rem; }
.group-label { font-size: 0.68rem; font-weight: 700; letter-spacing: 0.12em; color: #6b6870; padding: 0 0.75rem; text-transform: uppercase; }
.group a { display: flex; justify-content: space-between; align-items: center; color: #a3a0a8; padding: 0.35rem 0.75rem; border-radius: 8px; font-size: 0.86rem; }
.group a:hover { color: #f4f1ea; background: #17171b; text-decoration: none; }
.group a.active { color: #f4f1ea; background: #1d1d23; }
.badge { background: #e8442f; color: #f4f1ea; border-radius: 999px; font-size: 0.66rem; padding: 0 0.4rem; font-weight: 700; }
.main { flex: 1; min-width: 0; padding: ${density === "compact" ? "1.25rem 1.5rem 3rem" : "1.75rem 2rem 3.5rem"}; }
.topbar { display: flex; align-items: center; justify-content: space-between; gap: 1rem; margin-bottom: 1.25rem; flex-wrap: wrap; }
h1 { font-size: 1.35rem; margin: 0; }
h2 { font-size: 1rem; margin: 1.75rem 0 0.6rem; }
.crumbs { color: #6b6870; font-size: 0.78rem; margin-bottom: 0.25rem; }
.card { border: 1px solid #27272f; border-radius: 12px; background: #121215; padding: 1rem 1.15rem; }
.grid { display: grid; gap: 0.85rem; }
.cols-2 { grid-template-columns: repeat(auto-fit, minmax(19rem, 1fr)); }
.cols-3 { grid-template-columns: repeat(auto-fit, minmax(13rem, 1fr)); }
.stats { display: grid; grid-template-columns: repeat(auto-fit, minmax(8.5rem, 1fr)); gap: 0.75rem; }
.stat { border: 1px solid #27272f; border-radius: 12px; background: #121215; padding: 0.85rem 1rem; }
.stat b { display: block; font-size: 1.45rem; line-height: 1.2; }
.stat span { color: #a3a0a8; font-size: 0.76rem; }
table { width: 100%; border-collapse: collapse; font-size: 0.85rem; }
th { text-align: left; color: #6b6870; font-size: 0.72rem; letter-spacing: 0.06em; text-transform: uppercase; padding: 0.4rem 0.6rem; border-bottom: 1px solid #27272f; }
td { padding: 0.5rem 0.6rem; border-bottom: 1px solid #1f1f25; vertical-align: top; }
tr:last-child td { border-bottom: 0; }
.pill { display: inline-block; border: 1px solid #27272f; border-radius: 999px; padding: 0.05rem 0.55rem; font-size: 0.7rem; color: #a3a0a8; white-space: nowrap; }
.pill.published, .pill.ok, .pill.healthy { color: #8fdc9a; border-color: #2f4a33; }
.pill.draft, .pill.scheduled { color: #e8c46b; border-color: #4a3f2f; }
.pill.review, .pill.warning, .pill.degraded, .pill.redirect, .pill.inconclusive, .pill.unchecked { color: #e8c46b; border-color: #4a3f2f; }
.pill.error, .pill.broken, .pill.critical { color: #e3b0b8; border-color: #4a2f34; }
.pill.archived, .pill.rejected, .pill.unknown { color: #8b8890; }
.pill.approved { color: #8fdc9a; border-color: #2f4a33; }
button { background: #17171b; color: #f4f1ea; border: 1px solid #27272f; border-radius: 999px; padding: 0.4rem 1rem; font: inherit; font-weight: 600; cursor: pointer; }
button:hover { border-color: #e8442f; color: #e8442f; }
button.primary { background: #e8442f; border-color: #e8442f; color: #f4f1ea; }
button.primary:hover { background: #bf3120; color: #f4f1ea; }
button.danger:hover { border-color: #e3b0b8; color: #e3b0b8; }
button.small { padding: 0.2rem 0.65rem; font-size: 0.78rem; }
label { display: block; font-size: 0.78rem; font-weight: 600; color: #a3a0a8; margin: 0.7rem 0 0.25rem; }
input, textarea, select { width: 100%; background: #17171b; color: #f4f1ea; border: 1px solid #27272f; border-radius: 8px; padding: 0.45rem 0.7rem; font: inherit; }
textarea { min-height: 5.5rem; resize: vertical; }
textarea.body { min-height: 15rem; font-family: ui-monospace, monospace; font-size: 0.82rem; }
form.inline { display: inline; }
.error { color: #e3b0b8; background: #1d1215; border: 1px solid #4a2f34; border-radius: 8px; padding: 0.5rem 0.75rem; margin: 0.6rem 0; white-space: pre-wrap; }
.notice { color: #a3a0a8; background: #121215; border: 1px solid #27272f; border-radius: 8px; padding: 0.5rem 0.75rem; margin: 0.6rem 0; font-size: 0.82rem; }
.empty { color: #8b8890; text-align: center; padding: 2rem 0; }
.muted { color: #8b8890; }
.mono { font-family: ui-monospace, monospace; font-size: 0.8rem; }
.row { display: flex; align-items: center; justify-content: space-between; gap: 0.75rem; flex-wrap: wrap; }
.actions { display: flex; gap: 0.4rem; flex-wrap: wrap; align-items: center; }
pre.log { background: #0e0e11; border: 1px solid #27272f; border-radius: 8px; padding: 0.7rem; overflow-x: auto; font-size: 0.76rem; color: #a3a0a8; max-height: 24rem; overflow-y: auto; }
.diff-add { color: #8fdc9a; background: #10190f; display: block; white-space: pre-wrap; }
.diff-remove { color: #e3b0b8; background: #190f11; display: block; white-space: pre-wrap; text-decoration: line-through; }
.diff-same { color: #6b6870; display: block; white-space: pre-wrap; }
.widget[draggable="true"] { cursor: grab; }
.widget.drag-over { outline: 1px dashed #e8442f; outline-offset: 4px; }
.toolbar { display: flex; gap: 0.5rem; flex-wrap: wrap; align-items: center; margin: 0.75rem 0; }
input[type="checkbox"] { width: auto; }
@media (max-width: 860px) {
  .layout { flex-direction: column; }
  .sidebar { width: 100%; height: auto; position: static; display: flex; flex-wrap: wrap; gap: 0.25rem; }
  .group { margin: 0; }
  .group-label { display: none; }
  .main { padding: 1rem; }
  table { display: block; overflow-x: auto; }
}`;
}

const CLIENT = `
const once = sessionStorage.getItem("viewer-token-once");
if (once) { const el = document.getElementById("viewer-once"); if (el) { el.textContent = "New viewer token (shown once): " + once; el.hidden = false; } sessionStorage.removeItem("viewer-token-once"); }
document.addEventListener("click", async (e) => {
  const el = e.target.closest("[data-confirm]");
  if (!el) return;
  if (!confirm(el.dataset.confirm)) { e.preventDefault(); e.stopPropagation(); }
});
document.addEventListener("submit", async (e) => {
  const form = e.target;
  if (!form.matches("[data-api-form]")) return;
  e.preventDefault();
  const err = form.querySelector(".error");
  if (err) err.hidden = true;
  const payload = {};
  for (const [key, value] of new FormData(form)) {
    if (payload[key] === undefined) payload[key] = value;
    else if (Array.isArray(payload[key])) payload[key].push(value);
    else payload[key] = [payload[key], value];
  }
  form.querySelectorAll("[type=checkbox]").forEach((c) => { if (!Array.isArray(payload[c.name])) payload[c.name] = c.checked; });
  if (form.dataset.bulk) {
    payload.slugs = [...form.querySelectorAll("input[name=select]:checked")].map((c) => c.value);
  }
  const res = await fetch(form.action, { method: form.dataset.method ?? "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload) });
  const data = await res.json().catch(() => ({}));
  if (res.ok && data.ok !== false) { if (data.token) sessionStorage.setItem("viewer-token-once", data.token); location.href = data.redirect ?? location.pathname; }
  else { if (err) { err.textContent = (data.errors ?? [data.error ?? "Request failed"]).join("\\n"); err.hidden = false; } else alert((data.errors ?? [data.error ?? "Request failed"]).join("\\n")); }
});
window.addEventListener("beforeunload", (e) => {
  if (document.querySelector("[data-unsaved]:not([data-unsaved='done'])")) { e.preventDefault(); e.returnValue = ""; }
});
document.addEventListener("input", (e) => {
  const form = e.target.closest("[data-unsaved]");
  if (form) form.dataset.unsaved = "changed";
});
document.addEventListener("submit", (e) => { const f = e.target.closest("[data-unsaved]"); if (f) f.dataset.unsaved = "done"; }, true);
document.querySelectorAll("[data-drag-list]")?.forEach((list) => {
  let dragged = null;
  list.addEventListener("dragstart", (e) => { dragged = e.target.closest(".widget"); });
  list.addEventListener("dragover", (e) => { e.preventDefault(); const over = e.target.closest(".widget"); if (over && over !== dragged) over.classList.add("drag-over"); });
  list.addEventListener("dragleave", (e) => e.target.closest(".widget")?.classList.remove("drag-over"));
  list.addEventListener("drop", (e) => {
    e.preventDefault();
    const over = e.target.closest(".widget");
    if (over && dragged && over !== dragged) { over.before(dragged); saveOrder(list); }
    list.querySelectorAll(".widget").forEach((w) => w.classList.remove("drag-over"));
  });
});
async function saveOrder(list) {
  const order = [...list.querySelectorAll(".widget")].map((w) => w.dataset.widget);
  await fetch("/api/prefs", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ order }) });
}`;

export function layout({
  path,
  title,
  crumbs = [],
  body,
  density = "comfortable",
  unread = 0,
  extraHead = "",
}) {
  const nav = NAV_GROUPS.map((group) => {
    const items = group.items
      .map(([href, label]) => {
        const active = href === "/" ? path === "/" : path.startsWith(href);
        const badge =
          href === "/notifications" && unread > 0 ? `<span class="badge">${unread}</span>` : "";
        return `<a href="${href}" class="${active ? "active" : ""}">${e(label)}${badge}</a>`;
      })
      .join("\n");
    return `<div class="group"><div class="group-label">${e(group.label)}</div>${items}</div>`;
  }).join("\n");

  const crumbHtml =
    crumbs.length > 0
      ? `<div class="crumbs">${crumbs.map((c, i) => (i < crumbs.length - 1 ? `${e(c)} /` : e(c))).join(" ")}</div>`
      : "";

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>${e(title)} — T1TLS Control Center</title>
<style>${css(density)}</style>
${extraHead}
</head>
<body>
<div class="layout">
<aside class="sidebar">
  <div class="brand">T1TLS <span>Control Center</span></div>
  ${nav}
</aside>
<main class="main">
  <div class="topbar">
    <div>${crumbHtml}<h1>${e(title)}</h1></div>
    <div class="actions">
      <form class="inline" data-api-form action="/api/preview-build"><button type="submit" class="small">Rebuild preview</button></form>
      <a href="/logout"><button type="button" class="small">Log out</button></a>
    </div>
  </div>
  ${body}
</main>
</div>
<script>${CLIENT}</script>
</body>
</html>`;
}

export function widget({ id, title, actions = "", body }) {
  return `<div class="widget" data-widget="${e(id)}" draggable="true">
  <div class="row" style="margin-bottom:0.5rem"><h2 style="margin:0">${e(title)}</h2><span class="actions">${actions}</span></div>
  ${body}
</div>`;
}

export function stat(value, label) {
  return `<div class="stat"><b>${e(String(value))}</b><span>${e(label)}</span></div>`;
}

export function pill(status) {
  return `<span class="pill ${e(status)}">${e(status)}</span>`;
}

export function table(headers, rows, emptyText = "Nothing here yet") {
  if (rows.length === 0) return `<div class="empty">${e(emptyText)}</div>`;
  return `<div class="card" style="padding:0.25rem 0.75rem"><table>
<thead><tr>${headers.map((h) => `<th>${e(h)}</th>`).join("")}</tr></thead>
<tbody>${rows.join("")}</tbody></table></div>`;
}

export function row(...cells) {
  return `<tr>${cells.map((c) => `<td>${c}</td>`).join("")}</tr>`;
}

export function errorBox(id = "form-error") {
  return `<div class="error" id="${e(id)}" hidden></div>`;
}
