/**
 * Control Center persistent state.
 *
 * Everything lives in `.studio/` (git-ignored) next to the repository. There
 * is deliberately no database: T1TLS has none, and the content store is the
 * repository itself. All state is real, readable JSON/JSONL.
 */
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, appendFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export const ROOT = process.cwd();
export const STATE_DIR = join(ROOT, ".studio");

export function statePath(...parts) {
  return join(STATE_DIR, ...parts);
}

export function ensureState() {
  for (const dir of ["", "history", "backups"]) {
    mkdirSync(statePath(dir), { recursive: true });
  }
}

export function readJson(name, fallback) {
  const file = statePath(name);
  if (!existsSync(file)) return fallback;
  try {
    return JSON.parse(readFileSync(file, "utf8"));
  } catch {
    return fallback;
  }
}

export function writeJson(name, data) {
  writeFileSync(statePath(name), `${JSON.stringify(data, null, 2)}\n`);
}

export function appendLine(name, record) {
  appendFileSync(statePath(name), `${JSON.stringify(record)}\n`);
}

export function readLines(name, limit = 500) {
  const file = statePath(name);
  if (!existsSync(file)) return [];
  try {
    return readFileSync(file, "utf8")
      .split("\n")
      .filter(Boolean)
      .slice(-limit)
      .map((line) => {
        try {
          return JSON.parse(line);
        } catch {
          return null;
        }
      })
      .filter(Boolean);
  } catch {
    return [];
  }
}

export function sha256(value) {
  return createHash("sha256").update(value).digest("hex");
}

export function newId() {
  return randomUUID().slice(0, 8);
}

// --- Audit log ---------------------------------------------------------------

export function audit(type, { user = "owner", ok = true, resource = "", meta = {} } = {}) {
  const record = { id: newId(), type, user, ok, resource, meta, at: new Date().toISOString() };
  appendLine("audit.jsonl", record);
  return record;
}

export function readAudit(limit = 500) {
  return readLines("audit.jsonl", limit).reverse();
}

// --- Notifications -----------------------------------------------------------

export function notify({
  category,
  severity = "info",
  title,
  body = "",
  link = "",
  dedupeKey = "",
  dedupeMs = 0,
}) {
  const notifications = readJson("notifications.json", []);
  const now = Date.now();
  if (dedupeKey) {
    const recent = notifications.find(
      (n) => n.dedupeKey === dedupeKey && !n.read && now - Date.parse(n.at) < dedupeMs,
    );
    if (recent) return null;
  }
  const record = {
    id: newId(),
    category,
    severity,
    title,
    body,
    link,
    dedupeKey,
    read: false,
    at: new Date().toISOString(),
  };
  notifications.unshift(record);
  writeJson("notifications.json", notifications.slice(0, 200));
  return record;
}

export function readNotifications() {
  return readJson("notifications.json", []);
}

export function unreadCount() {
  return readNotifications().filter((n) => !n.read).length;
}

// --- Security events ----------------------------------------------------------

export function securityEvent({ ok, reason = "", ua = "" }) {
  const record = { id: newId(), at: new Date().toISOString(), ok, reason, ua: ua.slice(0, 200) };
  appendLine("security.jsonl", record);
  if (!ok) {
    notify({
      category: "security",
      severity: "warning",
      title: "Failed studio login",
      body: reason || "Invalid token",
      dedupeKey: "failed-login",
      dedupeMs: 10 * 60 * 1000,
    });
  }
  audit("login", { ok, meta: { reason: reason.slice(0, 100) } });
  return record;
}

export function readSecurityEvents(limit = 200) {
  return readLines("security.jsonl", limit).reverse();
}

// --- Preferences --------------------------------------------------------------

const DEFAULT_PREFS = {
  order: ["overview", "system", "health", "content", "activity", "security", "tasks", "backups"],
  hidden: [],
  density: "comfortable",
};

export function readPrefs() {
  return { ...DEFAULT_PREFS, ...readJson("preferences.json", {}) };
}

export function writePrefs(prefs) {
  const clean = {
    order: Array.isArray(prefs.order)
      ? prefs.order.filter((w) => typeof w === "string").slice(0, 32)
      : DEFAULT_PREFS.order,
    hidden: Array.isArray(prefs.hidden)
      ? prefs.hidden.filter((w) => typeof w === "string").slice(0, 32)
      : [],
    density: prefs.density === "compact" ? "compact" : "comfortable",
  };
  writeJson("preferences.json", clean);
  return clean;
}

// --- Lockdown -------------------------------------------------------------------

export function readLockdown() {
  return readJson("lockdown.json", { active: false, reason: "", at: null });
}

export function writeLockdown(active, reason, user) {
  const state = {
    active: Boolean(active),
    reason: String(reason).slice(0, 300),
    at: active ? new Date().toISOString() : null,
    by: user,
  };
  writeJson("lockdown.json", state);
  audit(active ? "lockdown.enable" : "lockdown.disable", {
    ok: true,
    meta: { reason: state.reason },
  });
  notify({
    category: "security",
    severity: active ? "critical" : "info",
    title: active ? "Emergency lockdown enabled" : "Lockdown disabled",
    body: state.reason,
  });
  return state;
}

// --- Users (Owner + optional read-only Viewer) -----------------------------------

export function readUsers() {
  return readJson("users.json", { viewer: null });
}

export function createViewerToken() {
  const token = randomBytes(18).toString("hex");
  writeJson("users.json", {
    viewer: { tokenHash: sha256(token), created: new Date().toISOString() },
  });
  audit("users.viewer.create");
  return token;
}

export function revokeViewerToken() {
  writeJson("users.json", { viewer: null });
  audit("users.viewer.revoke");
}

export function viewerTokenMatches(candidate) {
  const { viewer } = readUsers();
  if (!viewer?.tokenHash) return false;
  const a = Buffer.from(String(candidate ?? ""));
  const b = Buffer.from(viewer.tokenHash);
  return a.length === b.length && a.equals(b);
}

// --- Scheduled tasks ----------------------------------------------------------------

const DEFAULT_TASKS = {
  backup: {
    label: "Content backup",
    enabled: false,
    intervalHours: 24 * 7,
    lastRun: null,
    lastResult: null,
    history: [],
  },
  linkcheck: {
    label: "Link integrity scan",
    enabled: false,
    intervalHours: 24 * 7,
    lastRun: null,
    lastResult: null,
    history: [],
  },
  cleanup: {
    label: "History & backup retention",
    enabled: true,
    intervalHours: 24,
    lastRun: null,
    lastResult: null,
    history: [],
  },
  healthcheck: {
    label: "System health check",
    enabled: false,
    intervalHours: 24,
    lastRun: null,
    lastResult: null,
    history: [],
  },
};

export function readTasks() {
  const saved = readJson("tasks.json", {});
  const merged = {};
  for (const [id, def] of Object.entries(DEFAULT_TASKS)) {
    merged[id] = { ...def, ...saved[id], history: (saved[id]?.history ?? []).slice(0, 20) };
  }
  return merged;
}

export function writeTasks(tasks) {
  writeJson("tasks.json", tasks);
}

export function recordTaskRun(id, ok, detail = "") {
  const tasks = readTasks();
  if (!tasks[id]) return;
  tasks[id].lastRun = new Date().toISOString();
  tasks[id].lastResult = ok ? "ok" : "failed";
  tasks[id].history.unshift({ at: tasks[id].lastRun, ok, detail: String(detail).slice(0, 300) });
  tasks[id].history = tasks[id].history.slice(0, 20);
  writeTasks(tasks);
  audit("task.run", { ok, resource: id, meta: { detail: String(detail).slice(0, 100) } });
  if (!ok) {
    notify({
      category: "system",
      severity: "error",
      title: `Scheduled task failed: ${tasks[id].label}`,
      body: detail,
    });
  }
}

// --- Retention (cleanup task) -----------------------------------------------------------

export function runRetention() {
  let pruned = 0;
  const notifications = readNotifications();
  if (notifications.length > 200) {
    writeJson("notifications.json", notifications.slice(0, 200));
    pruned += notifications.length - 200;
  }
  return { ok: true, detail: `${pruned} old notifications pruned` };
}
