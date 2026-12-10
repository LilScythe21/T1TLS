/**
 * T1TLS Control Center server. Localhost-only Node http server (no deps):
 * token auth with rotation + lockout, server-side RBAC (owner/viewer),
 * emergency lockdown, audit logging, scheduled tasks and a maintenance-aware
 * dist preview. Run: node scripts/studio/server.mjs (or npm run studio).
 */
import { createServer } from "node:http";
import { randomBytes } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  statSync,
  writeFileSync,
  chmodSync,
} from "node:fs";
import { execFileSync } from "node:child_process";
import { extname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  ROOT,
  ensureState,
  statePath,
  audit,
  notify,
  readPrefs,
  writePrefs,
  unreadCount,
  readNotifications,
  readLockdown,
  writeLockdown,
  readUsers,
  createViewerToken,
  revokeViewerToken,
  securityEvent,
  readTasks,
  writeTasks,
  recordTaskRun,
  runRetention,
  sha256,
} from "./store.mjs";
import {
  readUpdates,
  updateStatus,
  writeUpdate,
  validateUpdatePayload,
  deleteUpdate,
  readCollections,
  writeCollection,
  validateCollectionPayload,
  deleteCollection,
  readFlags,
  writeFlags,
  listVersions,
  restoreVersion,
  diffLines,
  safeSlug,
  escapeHtml,
} from "./content.mjs";
import {
  runHealthChecks,
  runLinkCheck,
  saveMedia,
  renameMedia,
  deleteMedia,
  toWebp,
  createBackup,
  listBackups,
  restoreBackup,
  pruneBackups,
} from "./checks.mjs";
import { layout } from "./ui.mjs";
import * as pages from "./pages.mjs";

const e = escapeHtml;
const HOST = "127.0.0.1";
const PORT = Number(process.env.STUDIO_PORT ?? 4328);
const STATE_DIR = statePath();
const TOKEN_FILE = statePath("token");
const COOKIE = "t1tls_studio";
const SESSION_TTL = 12 * 60 * 60 * 1000;

ensureState();
mkdirSync(STATE_DIR, { recursive: true });
if (!existsSync(TOKEN_FILE)) {
  writeFileSync(TOKEN_FILE, `${randomBytes(24).toString("hex")}\n`);
  chmodSync(TOKEN_FILE, 0o600);
}
const TOKEN = readFileSync(TOKEN_FILE, "utf8").trim();

function timingSafeEqual(a, b) {
  const ba = Buffer.from(String(a ?? ""));
  const bb = Buffer.from(String(b ?? ""));
  return ba.length === bb.length && ba.equals(bb);
}

// --- Sessions -------------------------------------------------------------------

const sessions = new Map();
const loginFailures = [];
const runningTasks = new Set();
let schedulerTimer = null;

function createSession(role, ua) {
  const sid = randomBytes(24).toString("hex");
  const now = new Date();
  sessions.set(sid, {
    role,
    created: now.toISOString(),
    last: now.toISOString(),
    expires: new Date(now.valueOf() + SESSION_TTL).toISOString(),
    ua: String(ua ?? "").slice(0, 200),
  });
  return sid;
}

function sessionFrom(req) {
  const cookie = req.headers.cookie ?? "";
  const sid = new RegExp(`${COOKIE}=([a-f0-9]+)`).exec(cookie)?.[1];
  if (!sid) return { session: null, sid: null };
  const session = sessions.get(sid);
  if (!session) return { session: null, sid: null };
  if (Date.parse(session.expires) < Date.now()) {
    sessions.delete(sid);
    return { session: null, sid: null };
  }
  session.last = new Date().toISOString();
  return { session, sid };
}

function setSessionCookie(res, sid) {
  res.setHeader(
    "Set-Cookie",
    `${COOKIE}=${sid}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${SESSION_TTL / 1000}`,
  );
}

function clearSessionCookie(res) {
  res.setHeader("Set-Cookie", `${COOKIE}=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0`);
}

// --- HTTP helpers ----------------------------------------------------------------

function send(res, code, body, headers = {}) {
  res.writeHead(code, { "content-type": "text/html; charset=utf-8", ...headers });
  res.end(body);
}

function json(res, code, data) {
  res.writeHead(code, { "content-type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(data));
}

function redirect(res, location) {
  res.writeHead(303, { location });
  res.end();
}

async function readBody(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 10 * 1024 * 1024) throw new Error("Request body too large");
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

async function readJsonBody(req) {
  const raw = await readBody(req);
  if (raw.length === 0) return {};
  try {
    return JSON.parse(raw.toString("utf8"));
  } catch {
    return {};
  }
}

// --- Guards ----------------------------------------------------------------------

const LOCKDOWN_ALLOWED = new Set(["/api/lockdown", "/api/sessions", "/api/prefs", "/logout"]);

function deny(res, message, code = 403, asJson = false) {
  if (asJson) return json(res, code, { ok: false, error: message });
  send(
    res,
    code,
    layout({
      path: "/",
      title: `Error ${code}`,
      body: `<div class="error">${e(message)}</div><a href="/"><button>Back to dashboard</button></a>`,
    }),
  );
}

function guard(req, res, { sid, session }, asJson) {
  if (!session) {
    redirect(res, "/login");
    return false;
  }
  if (session.role !== "owner") {
    audit("auth.denied", { user: "viewer", ok: false, resource: req.url });
    deny(
      res,
      "Your role has read-only access — this operation requires the Owner token.",
      403,
      asJson,
    );
    return false;
  }
  const lockdown = readLockdown();
  if (lockdown.active && !LOCKDOWN_ALLOWED.has(new URL(req.url, "http://x").pathname)) {
    audit("lockdown.block", { ok: false, resource: req.url });
    deny(
      res,
      "Emergency lockdown is active — this operation is blocked. Disable lockdown under Security first.",
      503,
      asJson,
    );
    return false;
  }
  return true;
}

// --- Auth pages --------------------------------------------------------------------

function loginBody(error = "", locked = false) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>Login — T1TLS Control Center</title><style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#0b0b0d;color:#f4f1ea;font:14px/1.55 system-ui,sans-serif;padding:1rem}form{width:min(22rem,100%);border:1px solid #27272f;border-radius:14px;background:#121215;padding:1.5rem}h1{font-size:1.05rem;letter-spacing:.08em;margin:0 0 .25rem}h1 span{color:#e8442f}label{display:block;font-size:.78rem;font-weight:600;color:#a3a0a8;margin:.9rem 0 .25rem}input,button{width:100%;box-sizing:border-box;background:#17171b;color:#f4f1ea;border:1px solid #27272f;border-radius:8px;padding:.5rem .7rem;font:inherit}button{margin-top:1rem;background:#e8442f;border-color:#e8442f;font-weight:600;cursor:pointer}.error{color:#e3b0b8;background:#1d1215;border:1px solid #4a2f34;border-radius:8px;padding:.5rem .7rem;margin-top:.9rem;white-space:pre-wrap}p{color:#6b6870;font-size:.78rem}</style></head><body><form method="POST" action="/login"><h1>T1TLS <span>Control Center</span></h1><p>Private administration. Enter the studio token from <span style="font-family:monospace">.studio/token</span>.</p><label>Access token</label><input type="password" name="token" autofocus required>${error ? `<div class="error">${e(error)}</div>` : ""}<button type="submit">Unlock</button></form></body></html>`;
}

async function handleLogin(req, res) {
  const ua = req.headers["user-agent"] ?? "";
  if (req.method === "GET") {
    const { session } = sessionFrom(req);
    return send(
      res,
      200,
      loginBody(session ? "You already have an active session — logging in again rotates it." : ""),
    );
  }
  const recent = loginFailures.filter((t) => Date.now() - t < 10 * 60 * 1000);
  loginFailures.length = 0;
  loginFailures.push(...recent);
  if (loginFailures.length >= 5) {
    securityEvent({ ok: false, reason: "locked out", ua });
    return send(res, 429, loginBody("Too many failed attempts. Locked for 10 minutes."), {});
  }
  const raw = (await readBody(req)).toString("utf8");
  const contentType = String(req.headers["content-type"] ?? "");
  let body = {};
  try {
    body = contentType.includes("application/json")
      ? JSON.parse(raw || "{}")
      : Object.fromEntries(new URLSearchParams(raw));
  } catch {
    body = {};
  }
  const token = String(body.token ?? "").trim();
  await new Promise((r) => setTimeout(r, Math.min(loginFailures.length, 8) * 300));
  let role = null;
  if (timingSafeEqual(token, TOKEN)) role = "owner";
  else if (readUsers().viewer && timingSafeEqual(sha256(token), readUsers().viewer.tokenHash))
    role = "viewer";
  if (!role) {
    loginFailures.push(Date.now());
    securityEvent({ ok: false, reason: "invalid token", ua });
    return send(res, 401, loginBody("Invalid token."));
  }
  loginFailures.length = 0;
  const sid = createSession(role, ua);
  setSessionCookie(res, sid);
  securityEvent({ ok: true, reason: `${role} login`, ua });
  audit("login", { user: role, resource: "session" });
  redirect(res, "/");
}

// --- Preview (dist) with maintenance enforcement --------------------------------------

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript",
  ".css": "text/css",
  ".json": "application/json",
  ".webmanifest": "application/manifest+json",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".xml": "application/xml",
  ".txt": "text/plain",
  ".woff2": "font/woff2",
};

function serveDist(req, res, urlPath) {
  const rel = urlPath.replace(/^\/preview\/?/, "");
  const clean = decodeURIComponent(rel.split("?")[0]);
  const candidates = [
    clean,
    clean === "" ? "index.html" : join(clean, "index.html"),
    `${clean}.html`,
  ];
  const file = candidates
    .map((c) => join(ROOT, "dist", c))
    .find((c) => existsSync(c) && statSync(c).isFile());
  const wantsHtml = file?.endsWith(".html");
  if (readJsonMaintenance().active && wantsHtml && !file.endsWith("maintenance.html")) {
    return send(res, 503, pages.maintenanceHtml());
  }
  if (!file)
    return send(res, 404, "<h1>404 in preview</h1><p>Rebuild the site to refresh dist/.</p>");
  res.writeHead(200, { "content-type": MIME[extname(file)] ?? "application/octet-stream" });
  res.end(readFileSync(file));
}

function readJsonMaintenance() {
  try {
    return JSON.parse(readFileSync(statePath("maintenance.json"), "utf8"));
  } catch {
    return { active: false };
  }
}

// --- Scheduler ---------------------------------------------------------------------

async function runTask(id) {
  if (runningTasks.has(id)) return { ok: false, detail: "already running" };
  runningTasks.add(id);
  try {
    let result;
    if (id === "backup") {
      const created = createBackup();
      const pruned = pruneBackups(10);
      result = { ok: true, detail: `${created.file} (${created.entries} files), ${pruned} pruned` };
    } else if (id === "linkcheck") {
      const summary = await runLinkCheck({ maxExternal: 10 });
      result = {
        ok: true,
        detail: `${summary.total} links, ${summary.broken} broken, ${summary.inconclusive} inconclusive`,
      };
    } else if (id === "cleanup") {
      result = runRetention();
    } else if (id === "healthcheck") {
      const health = await runHealthChecks();
      const bad = health.results.filter(
        (r) => r.status === "error" || r.status === "warning",
      ).length;
      result = { ok: true, detail: `${health.results.length} checks, ${bad} warnings/errors` };
    } else {
      result = { ok: false, detail: "unknown task" };
    }
    recordTaskRun(id, result.ok, result.detail);
    return result;
  } catch (err) {
    recordTaskRun(id, false, err.message);
    return { ok: false, detail: err.message };
  } finally {
    runningTasks.delete(id);
  }
}

function startScheduler() {
  if (schedulerTimer) return;
  schedulerTimer = setInterval(() => {
    const tasks = readTasks();
    for (const [id, task] of Object.entries(tasks)) {
      if (!task.enabled || runningTasks.has(id)) continue;
      const last = task.lastRun ? Date.parse(task.lastRun) : 0;
      if (Date.now() - last >= task.intervalHours * 3600 * 1000) {
        runTask(id).catch(() => {});
      }
    }
  }, 60 * 1000);
  schedulerTimer.unref();
}

// --- API handlers ---------------------------------------------------------------------

function setStatusUpdate(slug, newStatus) {
  const update = readUpdates().find((u) => u.slug === slug);
  if (!update) return false;
  writeUpdate({
    slug,
    title: update.title,
    description: update.description,
    category: update.category || "",
    pubDate: update.pubDate,
    status: newStatus,
    draft: newStatus === "draft",
    body: update.body,
  });
  return true;
}

function setStatusCollection(slug, newStatus) {
  const collections = readCollections();
  const collection = collections.find((c) => c.slug === slug);
  if (!collection) return false;
  writeCollection(slug, {
    ...collection,
    visibility: newStatus === "published" ? "published" : "draft",
  });
  return true;
}

async function handleApi(req, res, path, session) {
  const asJson = true;
  const owner = session.role === "owner";

  if (path === "/api/updates") {
    if (!guard(req, res, { session, sid: null }, asJson)) return;
    if (req.method === "POST") {
      const payload = await readJsonBody(req);
      const original = safeSlug(payload.original);
      const validated = validateUpdatePayload(payload);
      if (validated.errors.length > 0)
        return json(res, 400, { ok: false, errors: validated.errors });
      const { value } = validated;
      if (original && original !== value.slug) {
        if (existsSync(join(ROOT, "src/content/updates", `${value.slug}.md`)))
          return json(res, 400, { ok: false, errors: ["Target slug already exists."] });
        await import("./content.mjs").then((m) => m.deleteUpdate(original));
        audit("content.rename", { resource: `updates/${original}`, meta: { to: value.slug } });
      }
      if (existsSync(join(ROOT, "src/content/updates", `${value.slug}.md`))) {
        await import("./content.mjs").then((m) => m.snapshot("updates", value.slug));
      }
      writeUpdate(value);
      audit(value.status === "draft" ? "content.draft" : "content.write", {
        resource: `updates/${value.slug}`,
      });
      notify({
        category: "content",
        severity: "info",
        title:
          value.status === "draft"
            ? `Draft saved: ${value.title}`
            : `Update saved (${value.status}): ${value.title}`,
        dedupeKey: "",
      });
      return json(res, 200, { ok: true, redirect: "/content/updates" });
    }
    return json(res, 405, { ok: false, error: "Method not allowed" });
  }

  if (path === "/api/collections") {
    if (!guard(req, res, { session, sid: null }, asJson)) return;
    if (req.method === "POST") {
      const payload = await readJsonBody(req);
      const original = safeSlug(payload.original);
      let entries = payload.entries;
      if (typeof entries === "string") {
        try {
          entries = JSON.parse(entries || "[]");
        } catch {
          return json(res, 400, { ok: false, errors: ["Entries must be valid JSON."] });
        }
      }
      const validated = validateCollectionPayload({ ...payload, entries });
      if (validated.errors.length > 0)
        return json(res, 400, { ok: false, errors: validated.errors });
      const { value } = validated;
      if (original && original !== value.slug) {
        if (existsSync(join(ROOT, "src/content/collections", `${value.slug}.json`)))
          return json(res, 400, { ok: false, errors: ["Target slug already exists."] });
        await import("./content.mjs").then((m) => m.deleteCollection(original));
      }
      if (existsSync(join(ROOT, "src/content/collections", `${value.slug}.json`))) {
        await import("./content.mjs").then((m) => m.snapshot("collections", value.slug));
      }
      writeCollection(value.slug, value);
      audit("content.write", { resource: `collections/${value.slug}` });
      return json(res, 200, { ok: true, redirect: "/content/collections" });
    }
    return json(res, 405, { ok: false, error: "Method not allowed" });
  }

  if (path === "/api/status" && req.method === "POST") {
    if (!guard(req, res, { session, sid: null }, asJson)) return;
    const body = await readJsonBody(req);
    const kind = body.kind === "collections" ? "collections" : "updates";
    const slug = safeSlug(body.slug);
    if (!slug) return json(res, 400, { ok: false, error: "Invalid slug" });
    if (body.action === "delete") {
      const ok = kind === "updates" ? deleteUpdate(slug) : deleteCollection(slug);
      if (ok) audit("content.delete", { resource: `${kind}/${slug}` });
      return json(res, ok ? 200 : 404, ok ? { ok: true } : { ok: false, error: "Not found" });
    }
    const newStatus = ["draft", "review", "approved", "published", "archived", "rejected"].includes(
      body.status,
    )
      ? body.status
      : null;
    if (!newStatus) return json(res, 400, { ok: false, error: "Invalid status" });
    const ok =
      kind === "updates" ? setStatusUpdate(slug, newStatus) : setStatusCollection(slug, newStatus);
    if (ok) {
      audit("content.status", { resource: `${kind}/${slug}`, meta: { status: newStatus } });
      if (newStatus === "published")
        notify({
          category: "content",
          severity: "info",
          title: `Published: ${slug}`,
          link: "/content/updates",
        });
    }
    return json(res, ok ? 200 : 404, ok ? { ok: true } : { ok: false, error: "Not found" });
  }

  if (path === "/api/bulk" && req.method === "POST") {
    if (!guard(req, res, { session, sid: null }, asJson)) return;
    const body = await readJsonBody(req);
    const kind = body.kind === "collections" ? "collections" : "updates";
    const action = ["publish", "draft", "archive", "delete"].includes(body.action)
      ? body.action
      : null;
    const slugs = Array.isArray(body.slugs) ? body.slugs.filter(safeSlug).slice(0, 200) : [];
    if (!action || slugs.length === 0)
      return json(res, 400, { ok: false, error: "Nothing selected or invalid action" });
    const results = slugs.map((slug) => {
      try {
        if (action === "delete") {
          const ok = kind === "updates" ? deleteUpdate(slug) : deleteCollection(slug);
          return { slug, ok };
        }
        const status =
          action === "publish" ? "published" : action === "draft" ? "draft" : "archived";
        const ok =
          kind === "updates" ? setStatusUpdate(slug, status) : setStatusCollection(slug, status);
        return { slug, ok };
      } catch (err) {
        return { slug, ok: false, error: err.message };
      }
    });
    const failed = results.filter((r) => !r.ok);
    audit("content.bulk", {
      resource: kind,
      meta: { action, count: results.length, failed: failed.length },
    });
    notify({
      category: "content",
      severity: failed.length ? "warning" : "info",
      title: `Bulk ${action}: ${results.length - failed.length}/${results.length} ok`,
      body: failed
        .map((f) => `${f.slug}: ${f.error ?? "not found"}`)
        .join("\n")
        .slice(0, 300),
    });
    return json(res, 200, { ok: true, results, failed: failed.length });
  }

  if (path === "/api/restore" && req.method === "POST") {
    if (!guard(req, res, { session, sid: null }, asJson)) return;
    const body = await readJsonBody(req);
    const kind = body.kind === "collections" ? "collections" : "updates";
    const slug = safeSlug(body.slug);
    const file =
      typeof body.file === "string" && /^[a-zA-Z0-9.-]+(\.(md|json))$/.test(body.file)
        ? body.file
        : null;
    if (!slug || !file) return json(res, 400, { ok: false, error: "Invalid restore request" });
    const ok = restoreVersion(kind, slug, file);
    return json(res, ok ? 200 : 404, ok ? { ok: true } : { ok: false, error: "Version not found" });
  }

  if (path === "/api/media/upload" && req.method === "POST") {
    if (!guard(req, res, { session, sid: null }, asJson)) return;
    const raw = await readBody(req);
    const boundary = /boundary=(?:"([^"]+)"|([^;]+))/i.exec(req.headers["content-type"] ?? "");
    if (!boundary) return json(res, 400, { ok: false, error: "Expected multipart form data" });
    const delim = `--${boundary[1] ?? boundary[2]}`;
    const parts = raw.toString("binary").split(delim).slice(1, -1);
    const results = [];
    for (const part of parts) {
      const headerEnd = part.indexOf("\r\n\r\n");
      if (headerEnd < 0) continue;
      const headers = part.slice(0, headerEnd);
      const nameMatch = /name="([^"]*)"/.exec(headers);
      const fileMatch = /filename="([^"]*)"/.exec(headers);
      if (!fileMatch || !fileMatch[1]) continue;
      const fileName = fileMatch[1];
      const body = Buffer.from(part.slice(headerEnd + 4, part.length - 2), "binary");
      try {
        saveMedia(fileName, body);
        results.push({ file: fileName, ok: true });
      } catch (err) {
        results.push({ file: fileName, ok: false, error: err.message });
      }
    }
    if (results.length === 0) return json(res, 400, { ok: false, error: "No file provided" });
    const failed = results.filter((r) => !r.ok);
    return json(res, failed.length ? 400 : 200, {
      ok: !failed.length,
      results,
      error: failed.map((f) => `${f.file}: ${f.error}`).join("; "),
    });
  }

  if (path === "/api/media/action" && req.method === "POST") {
    if (!guard(req, res, { session, sid: null }, asJson)) return;
    const body = await readJsonBody(req);
    try {
      if (body.action === "delete") deleteMedia(body.name, { force: body.force === true });
      else if (body.action === "rename") renameMedia(body.name, body.to);
      else if (body.action === "webp") await toWebp(body.name);
      else return json(res, 400, { ok: false, error: "Unknown action" });
      return json(res, 200, { ok: true });
    } catch (err) {
      return json(res, 400, { ok: false, error: err.message });
    }
  }

  if (path === "/api/prefs" && req.method === "POST") {
    if (!guard(req, res, { session, sid: null }, asJson)) return;
    const body = await readJsonBody(req);
    const prefs = readPrefs();
    let next = prefs;
    if (body.action === "preset" || body.action === "reset") {
      const presets = {
        default: {
          order: [
            "overview",
            "system",
            "health",
            "content",
            "activity",
            "security",
            "tasks",
            "backups",
          ],
          hidden: [],
        },
        content: {
          order: [
            "content",
            "overview",
            "activity",
            "health",
            "system",
            "security",
            "tasks",
            "backups",
          ],
          hidden: ["tasks", "backups"],
        },
        security: {
          order: [
            "security",
            "health",
            "system",
            "overview",
            "activity",
            "content",
            "tasks",
            "backups",
          ],
          hidden: ["content", "tasks"],
        },
        system: {
          order: [
            "system",
            "health",
            "tasks",
            "backups",
            "overview",
            "content",
            "activity",
            "security",
          ],
          hidden: [],
        },
      };
      const preset = presets[body.action === "reset" ? "default" : body.preset] ?? presets.default;
      next = { ...preset, density: body.action === "reset" ? "comfortable" : prefs.density };
    } else {
      const order = Array.isArray(body.order)
        ? body.order.filter((w) => typeof w === "string")
        : prefs.order;
      let hidden = prefs.hidden;
      if (Array.isArray(body.widget))
        hidden = Object.keys(pages.WIDGET_TITLES).filter((w) => !body.widget.includes(w));
      else if (Array.isArray(body.hidden)) hidden = body.hidden;
      const density =
        body.density === "compact"
          ? "compact"
          : body.density === "comfortable"
            ? "comfortable"
            : prefs.density;
      next = { order, hidden, density };
    }
    writePrefs(next);
    audit("prefs.change");
    return json(res, 200, { ok: true });
  }

  if (path === "/api/notifications" && req.method === "POST") {
    if (!guard(req, res, { session, sid: null }, asJson)) return;
    const body = await readJsonBody(req);
    const items = readNotifications();
    let next = items;
    if (body.action === "read")
      next = items.map((n) => (n.id === body.id ? { ...n, read: true } : n));
    else if (body.action === "read-all") next = items.map((n) => ({ ...n, read: true }));
    else if (body.action === "dismiss") next = items.filter((n) => n.id !== body.id);
    else if (body.action === "dismiss-all") next = [];
    else return json(res, 400, { ok: false, error: "Unknown action" });
    writeJsonState("notifications.json", next);
    return json(res, 200, { ok: true });
  }

  if (path === "/api/sessions" && req.method === "POST") {
    if (!guard(req, res, { session, sid: null }, asJson)) return;
    const body = await readJsonBody(req);
    if (body.action === "revoke" && typeof body.sid === "string") {
      const existed = sessions.delete(body.sid);
      audit("session.revoke", { resource: body.sid.slice(0, 8) });
      return json(res, existed ? 200 : 404, { ok: existed });
    }
    if (body.action === "revoke-others") {
      const { sid } = sessionFrom(req);
      let count = 0;
      for (const key of [...sessions.keys()])
        if (key !== sid) {
          sessions.delete(key);
          count++;
        }
      audit("session.revoke-others", { meta: { count } });
      return json(res, 200, { ok: true, revoked: count });
    }
    return json(res, 400, { ok: false, error: "Unknown action" });
  }

  if (path === "/api/viewer" && req.method === "POST") {
    if (!guard(req, res, { session, sid: null }, asJson)) return;
    const body = await readJsonBody(req);
    if (body.action === "create") {
      const token = createViewerToken();
      notify({
        category: "security",
        severity: "warning",
        title: "Viewer token created",
        body: "Read-only access issued — share it only with trusted people.",
      });
      return json(res, 200, { ok: true, token });
    }
    if (body.action === "revoke") {
      revokeViewerToken();
      return json(res, 200, { ok: true });
    }
    return json(res, 400, { ok: false, error: "Unknown action" });
  }

  if (path === "/api/lockdown" && req.method === "POST") {
    if (!guard(req, res, { session, sid: null }, asJson)) return;
    const body = await readJsonBody(req);
    const active = body.active === true || body.active === "true";
    const state = writeLockdown(active, body.reason ?? "", session.role);
    if (active) {
      const { sid } = sessionFrom(req);
      for (const key of [...sessions.keys()]) if (key !== sid) sessions.delete(key);
    }
    return json(res, 200, { ok: true, state });
  }

  if (path === "/api/maintenance" && req.method === "POST") {
    if (!guard(req, res, { session, sid: null }, asJson)) return;
    const body = await readJsonBody(req);
    const active = body.active === true || body.active === "true";
    const config = {
      active,
      title: String(body.title ?? "").slice(0, 80),
      message: String(body.message ?? "").slice(0, 400),
      until: String(body.until ?? "").slice(0, 40),
      at: active ? new Date().toISOString() : null,
      by: session.role,
    };
    writeJsonState("maintenance.json", config);
    audit(active ? "maintenance.enable" : "maintenance.disable", { meta: { title: config.title } });
    notify({
      category: "operations",
      severity: active ? "warning" : "info",
      title: active ? "Maintenance mode enabled" : "Maintenance mode ended",
      body: config.title,
    });
    return json(res, 200, { ok: true, config });
  }

  if (path === "/api/flags" && req.method === "POST") {
    if (!guard(req, res, { session, sid: null }, asJson)) return;
    const body = await readJsonBody(req);
    const [scope, key] = String(body.target ?? "").split(":");
    const value = body.value === true || body.value === "true";
    if (!["sections", "nav"].includes(scope) || !key)
      return json(res, 400, { ok: false, error: "Invalid flag target" });
    try {
      const changes =
        scope === "sections" ? { sections: { [key]: value } } : { navPlatform: { [key]: value } };
      const next = writeFlags(changes);
      notify({
        category: "operations",
        severity: "info",
        title: `Flag changed: ${body.target} → ${value}`,
        link: "/operations",
      });
      return json(res, 200, { ok: true, flags: next });
    } catch (err) {
      return json(res, 500, { ok: false, error: err.message });
    }
  }

  if (path === "/api/health" && req.method === "POST") {
    if (!guard(req, res, { session, sid: null }, asJson)) return;
    const result = await runHealthChecks();
    const bad = result.results.filter((r) => r.status === "error" || r.status === "warning").length;
    audit("health.run", { meta: { checks: result.results.length, bad } });
    return json(res, 200, { ok: true, bad });
  }

  if (path === "/api/links" && req.method === "POST") {
    if (!guard(req, res, { session, sid: null }, asJson)) return;
    const summary = await runLinkCheck();
    audit("linkcheck.run", { meta: { total: summary.total, broken: summary.broken } });
    return json(res, 200, { ok: true, summary: { total: summary.total, broken: summary.broken } });
  }

  if (path === "/api/tasks" && req.method === "POST") {
    if (!guard(req, res, { session, sid: null }, asJson)) return;
    const body = await readJsonBody(req);
    const tasks = readTasks();
    const task = tasks[body.id];
    if (!task) return json(res, 404, { ok: false, error: "Unknown task" });
    if (body.action === "enable" || body.action === "disable") {
      task.enabled = body.action === "enable";
      if (body.intervalHours > 0)
        task.intervalHours = Math.min(Number(body.intervalHours), 24 * 30);
      writeTasks(tasks);
      audit("task.config", { resource: body.id, meta: { enabled: task.enabled } });
      return json(res, 200, { ok: true });
    }
    if (body.action === "run") {
      const result = await runTask(body.id);
      return json(res, result.ok ? 200 : 500, { ok: result.ok, detail: result.detail });
    }
    return json(res, 400, { ok: false, error: "Unknown action" });
  }

  if (path === "/api/backup" && req.method === "POST") {
    if (!guard(req, res, { session, sid: null }, asJson)) return;
    const body = await readJsonBody(req).catch(() => ({}));
    if (body.action === "prune") {
      const pruned = pruneBackups(10);
      return json(res, 200, { ok: true, pruned });
    }
    const created = createBackup();
    return json(res, 200, { ok: true, ...created });
  }

  if (path === "/api/backup/restore" && req.method === "POST") {
    if (!guard(req, res, { session, sid: null }, asJson)) return;
    const body = await readJsonBody(req);
    const file =
      typeof body.file === "string" && /^backup-[a-zA-Z0-9.-]+\.tar\.gz$/.test(body.file)
        ? body.file
        : null;
    if (!file) return json(res, 400, { ok: false, error: "Invalid backup name" });
    if (body.phase !== "restore") {
      return json(res, 200, {
        ok: false,
        confirm: true,
        warning: `Restoring "${file}" will overwrite src/content and src/config with the backup contents. A safety backup of the current state is taken first. Continue?`,
      });
    }
    const result = restoreBackup(file);
    return json(res, 200, { ok: true, ...result });
  }

  if (path === "/api/publish" && req.method === "POST") {
    if (!guard(req, res, { session, sid: null }, asJson)) return;
    try {
      const status = execFileSync("git", ["status", "--porcelain", "src/content", "src/config"], {
        cwd: ROOT,
        encoding: "utf8",
      }).trim();
      if (status) {
        execFileSync("git", ["add", "src/content", "src/config"], { cwd: ROOT });
        execFileSync("git", ["commit", "-m", "Content update via T1TLS Control Center"], {
          cwd: ROOT,
        });
      }
      const branch = execFileSync("git", ["rev-parse", "--abbrev-ref", "HEAD"], {
        cwd: ROOT,
        encoding: "utf8",
      }).trim();
      execFileSync("git", ["push", "origin", branch], {
        cwd: ROOT,
        encoding: "utf8",
        timeout: 120000,
      });
      audit("release.push", { resource: branch });
      notify({
        category: "operations",
        severity: "info",
        title: "Push completed",
        body: `Branch ${branch} pushed — check Cloudflare Pages for the deployment.`,
      });
      return json(res, 200, { ok: true, branch });
    } catch (err) {
      audit("release.push", { ok: false, meta: { error: String(err.message).slice(0, 120) } });
      return json(res, 500, {
        ok: false,
        error: `Push failed: ${String(err.message).slice(0, 200)}`,
      });
    }
  }

  if (path === "/api/preview-build" && req.method === "POST") {
    if (!guard(req, res, { session, sid: null }, asJson)) return;
    try {
      execFileSync("npm", ["run", "build"], {
        cwd: ROOT,
        encoding: "utf8",
        timeout: 300000,
        stdio: "pipe",
      });
      audit("build.run", { resource: "npm run build" });
      return json(res, 200, { ok: true });
    } catch (err) {
      const tail = String(err.stdout ?? "")
        .split("\n")
        .slice(-8)
        .join("\n")
        .slice(0, 800);
      audit("build.run", { ok: false, meta: { error: tail.slice(0, 120) } });
      return json(res, 500, { ok: false, error: `Build failed:\n${tail}` });
    }
  }

  if (path === "/api/audit/export") {
    return send(res, 200, readAuditLines(), {
      "content-type": "application/x-ndjson",
      "content-disposition": 'attachment; filename="t1tls-audit.jsonl"',
    });
  }

  if (path === "/api/maintenance/export") {
    return send(res, 200, pages.maintenanceHtml(), {
      "content-disposition": 'attachment; filename="maintenance.html"',
    });
  }

  if (path === "/api/translations/export") {
    return json(res, 200, exportTranslations());
  }

  return json(res, 404, { ok: false, error: "Unknown API endpoint" });
}

function readAuditLines() {
  const file = statePath("audit.jsonl");
  return existsSync(file) ? readFileSync(file, "utf8") : "";
}

function writeJsonState(name, data) {
  writeFileSync(statePath(name), `${JSON.stringify(data, null, 2)}\n`);
}

function exportTranslations() {
  const files = [];
  const walk = (dir) => {
    for (const entry of existsSync(dir) ? readdirSync(dir, { withFileTypes: true }) : []) {
      const p = join(dir, entry.name);
      if (entry.isDirectory()) walk(p);
      else if (/\.(astro|ts|js)$/.test(entry.name)) files.push(p);
    }
  };
  walk(join(ROOT, "src"));
  const jp = /[\u3040-\u30ff\u4e00-\u9fff]+/g;
  const inventory = {};
  for (const file of files) {
    const matches = [...new Set(readFileSync(file, "utf8").match(jp) ?? [])];
    if (matches.length) inventory[file.slice(ROOT.length + 1)] = matches;
  }
  return {
    generatedAt: new Date().toISOString(),
    note: "Inventory of embedded Japanese strings. No i18n catalogue exists in this project.",
    files: inventory,
  };
}

// --- Page routes -----------------------------------------------------------------------

function renderPage(res, { path, title, crumbs, body, density, session }) {
  send(res, 200, layout({ path, title, crumbs, body, density, unread: unreadCount() }));
}

async function handlePage(req, res, path, query, session) {
  const density = readPrefs().density;

  switch (path) {
    case "/": {
      renderPage(res, {
        path,
        title: "Dashboard",
        crumbs: ["Dashboard"],
        body: pages.dashboardBody(),
        density,
        session,
      });
      return;
    }
    case "/health":
      renderPage(res, {
        path,
        title: "System health",
        crumbs: ["Dashboard", "Health"],
        body: pages.healthBody(),
        density,
        session,
      });
      return;
    case "/notifications":
      renderPage(res, {
        path,
        title: "Notifications",
        crumbs: ["Dashboard", "Notifications"],
        body: pages.notificationsBody(),
        density,
        session,
      });
      return;
    case "/dashboard-settings":
      renderPage(res, {
        path,
        title: "Customize dashboard",
        crumbs: ["Dashboard", "Customize"],
        body: pages.dashboardSettingsBody(),
        density,
        session,
      });
      return;
    case "/content/updates":
      renderPage(res, {
        path,
        title: "Updates",
        crumbs: ["Content", "Updates"],
        body: pages.updatesListBody(),
        density,
        session,
      });
      return;
    case "/content/updates/new":
      renderPage(res, {
        path: "/content/updates",
        title: "New update",
        crumbs: ["Content", "Updates", "New"],
        body: pages.updateFormBody({
          values: { pubDate: new Date().toISOString().slice(0, 16), status: "draft" },
        }),
        density,
        session,
      });
      return;
    case "/content/collections":
      renderPage(res, {
        path,
        title: "Collections",
        crumbs: ["Content", "Collections"],
        body: pages.collectionsListBody(),
        density,
        session,
      });
      return;
    case "/content/collections/new":
      renderPage(res, {
        path: "/content/collections",
        title: "New collection",
        crumbs: ["Content", "Collections", "New"],
        body: pages.collectionFormBody({}),
        density,
        session,
      });
      return;
    case "/content/pages":
      renderPage(res, {
        path,
        title: "Pages & sections",
        crumbs: ["Content", "Pages"],
        body: pages.pagesBody(),
        density,
        session,
      });
      return;
    case "/content/compare": {
      const kind = query.get("kind") === "collections" ? "collections" : "updates";
      const items =
        kind === "updates"
          ? readUpdates().map((u) => u.slug)
          : readCollections().map((c) => c.slug);
      const slug = safeSlug(query.get("compare")) ?? items[0] ?? null;
      const versions = slug ? listVersions(kind, slug) : [];
      const selected = versions.find((v) => v.file === query.get("version"))?.file ?? null;
      let diff = null;
      if (slug && selected) {
        const current =
          kind === "updates"
            ? readFileSync(join(ROOT, "src/content/updates", `${slug}.md`), "utf8")
            : readFileSync(join(ROOT, "src/content/collections", `${slug}.json`), "utf8");
        const previous = (await import("./content.mjs")).readVersion(kind, slug, selected);
        if (previous !== null) diff = diffLines(previous, current);
      }
      renderPage(res, {
        path: "/content/compare",
        title: "Compare versions",
        crumbs: ["Content", "Compare"],
        body: pages.compareBody({ kind, slug, versions, selected, diff }),
        density,
        session,
      });
      return;
    }
    case "/content/translations":
      renderPage(res, {
        path,
        title: "Translation inventory",
        crumbs: ["Content", "Translations"],
        body: pages.translationsBody(),
        density,
        session,
      });
      return;
    case "/media":
      renderPage(res, {
        path,
        title: "Media library",
        crumbs: ["Content", "Media"],
        body: pages.mediaBody({
          query: query.get("q") ?? "",
          usage: safeSlug(query.get("usage")?.replace(/\.[a-z]+$/, "") ?? "")
            ? query.get("usage")
            : "",
        }),
        density,
        session,
      });
      return;
    case "/security":
      renderPage(res, {
        path,
        title: "Access & lockdown",
        crumbs: ["Security"],
        body: pages.securityBody({}),
        density,
        session,
      });
      return;
    case "/sessions":
      renderPage(res, {
        path,
        title: "Active sessions",
        crumbs: ["Security", "Sessions"],
        body: pages.sessionsBody(
          Object.fromEntries([...sessions.entries()]),
          query.get("sid") ?? "",
        ),
        density,
        session,
      });
      return;
    case "/audit":
      renderPage(res, {
        path,
        title: "Audit log",
        crumbs: ["Security", "Audit"],
        body: pages.auditBody(query.get("q") ?? ""),
        density,
        session,
      });
      return;
    case "/operations":
      renderPage(res, {
        path,
        title: "Maintenance & flags",
        crumbs: ["Operations"],
        body: pages.operationsBody(),
        density,
        session,
      });
      return;
    case "/links":
      renderPage(res, {
        path,
        title: "Link integrity",
        crumbs: ["Operations", "Links"],
        body: pages.linksBody(),
        density,
        session,
      });
      return;
    case "/tasks":
      renderPage(res, {
        path,
        title: "Scheduled tasks",
        crumbs: ["Operations", "Tasks"],
        body: pages.tasksBody(),
        density,
        session,
      });
      return;
    case "/data":
      renderPage(res, {
        path,
        title: "Data store",
        crumbs: ["Advanced", "Data"],
        body: pages.dataBody(),
        density,
        session,
      });
      return;
    case "/releases":
      renderPage(res, {
        path,
        title: "Releases & deploys",
        crumbs: ["Advanced", "Releases"],
        body: pages.releasesBody(),
        density,
        session,
      });
      return;
    case "/backups":
      renderPage(res, {
        path,
        title: "Backups",
        crumbs: ["Advanced", "Backups"],
        body: pages.backupsBody(),
        density,
        session,
      });
      return;
    case "/backups/inspect": {
      const file = String(query.get("file") ?? "");
      renderPage(res, {
        path: "/backups",
        title: "Backup contents",
        crumbs: ["Advanced", "Backups", "Inspect"],
        body: pages.backupInspectBody(file),
        density,
        session,
      });
      return;
    }
    case "/preview":
      serveDist(req, res, "/preview/");
      return;
    default:
      break;
  }

  const updateEdit = /^\/content\/updates\/([a-z0-9-]+)\/edit$/.exec(path);
  if (updateEdit) {
    const update = readUpdates().find((u) => u.slug === updateEdit[1]);
    if (!update) return deny(res, "Update not found.", 404);
    const versions = listVersions("updates", update.slug);
    const versionNote = versions.length
      ? `<div class="muted" style="margin-bottom:.5rem">${versions.length} saved versions — <a href="/content/compare?kind=updates&compare=${e(update.slug)}">compare & restore</a></div>`
      : "";
    renderPage(res, {
      path: "/content/updates",
      title: `Edit: ${update.title ?? update.slug}`,
      crumbs: ["Content", "Updates", "Edit"],
      body:
        versionNote +
        pages.updateFormBody({
          slug: update.slug,
          values: {
            ...update,
            pubDate: String(update.pubDate ?? "").slice(0, 16),
            status: updateStatus(update),
          },
        }),
      density,
      session,
    });
    return;
  }

  const collectionEdit = /^\/content\/collections\/([a-z0-9-]+)\/edit$/.exec(path);
  if (collectionEdit) {
    const collection = readCollections().find((c) => c.slug === collectionEdit[1]);
    if (!collection) return deny(res, "Collection not found.", 404);
    renderPage(res, {
      path: "/content/collections",
      title: `Edit: ${collection.title ?? collection.slug}`,
      crumbs: ["Content", "Collections", "Edit"],
      body: pages.collectionFormBody({ slug: collection.slug, values: collection }),
      density,
      session,
    });
    return;
  }

  deny(res, "Page not found in the Control Center.", 404);
}

// --- Server -----------------------------------------------------------------------------

async function route(req, res) {
  const url = new URL(req.url, "http://127.0.0.1");
  const path = url.pathname;
  const { session, sid } = sessionFrom(req);

  if (path === "/login") return handleLogin(req, res);
  if (path === "/logout") {
    if (sid) sessions.delete(sid);
    clearSessionCookie(res);
    audit("logout");
    return redirect(res, "/login");
  }

  if (!session) {
    if (path.startsWith("/api/")) return json(res, 401, { ok: false, error: "Not authenticated" });
    return redirect(res, "/login");
  }

  if (path.startsWith("/api/")) {
    if (
      path === "/api/publish" ||
      path === "/api/preview-build" ||
      path === "/api/lockdown" ||
      path === "/api/viewer"
    ) {
      if (session.role !== "owner") {
        audit("auth.denied", { user: session.role, ok: false, resource: path });
        return json(res, 403, { ok: false, error: "Owner role required" });
      }
    }
    return handleApi(req, res, path, { ...session, sid });
  }

  if (path.startsWith("/preview")) return serveDist(req, res, path);

  if (req.method !== "GET") return json(res, 405, { ok: false, error: "Method not allowed" });
  return handlePage(req, res, path, url.searchParams, session);
}

export function startServer({ withScheduler = true } = {}) {
  const server = createServer((req, res) => {
    route(req, res).catch((err) => {
      try {
        json(res, 500, { ok: false, error: String(err?.message ?? err).slice(0, 300) });
      } catch {}
    });
  });
  if (withScheduler) startScheduler();
  return server;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  startServer().listen(PORT, HOST, () => {
    console.log(`T1TLS Control Center → http://${HOST}:${PORT}`);
    console.log(`Token: .studio/token (owner) · sessions expire after 12h`);
  });
}
