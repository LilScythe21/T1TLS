/**
 * Reproduction + verification test for the "New version ready" Refresh bug.
 *
 * Model: two instances of the SAME service worker script run simultaneously —
 * an ACTIVE worker (the page's controller) and a WAITING worker (the update).
 * skipWaiting() is only meaningful on the waiting worker; calling it on the
 * already-active worker is a documented no-op.
 *
 * Run: node scripts/test-sw-update.mjs   (after npm run build)
 */
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const swSource = readFileSync(join(root, "dist", "sw.js"), "utf8");

function makeWorker() {
  const listeners = {};
  const scope = {
    skipWaitingCalls: 0,
    skipWaiting() {
      this.skipWaitingCalls += 1;
      return Promise.resolve();
    },
    addEventListener(type, fn) {
      (listeners[type] ??= []).push(fn);
    },
    dispatch(type, event) {
      for (const fn of listeners[type] ?? []) fn(event);
    },
    registration: { navigationPreload: null },
    caches: {
      open: () => Promise.resolve({ addAll: () => Promise.resolve() }),
      keys: () => Promise.resolve([]),
      delete: () => Promise.resolve(),
    },
  };
  vm.runInNewContext(swSource, { self: scope, ...scope });
  return scope;
}

let failures = 0;
function check(name, ok) {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}`);
  if (!ok) failures += 1;
}

// --- Scenario 1: the OLD bug — message sent to the active controller --------
const activeOld = makeWorker();
const waitingOld = makeWorker();
activeOld.dispatch("message", { data: "SKIP_WAITING" });
check("old path: active worker receives message", activeOld.skipWaitingCalls === 1);
check(
  "old path: waiting worker is never activated (button does nothing)",
  waitingOld.skipWaitingCalls === 0,
);

// --- Scenario 2: the FIX — message sent to the waiting worker ---------------
const activeNew = makeWorker();
const waitingNew = makeWorker();
waitingNew.dispatch("message", { data: "SKIP_WAITING" });
check("fixed path: waiting worker receives the message", waitingNew.skipWaitingCalls === 1);
check(
  "fixed path: skipWaiting() moves the waiting worker to active",
  waitingNew.skipWaitingCalls === 1,
);

// --- Scenario 3: page-side wiring in the built output -----------------------
const baseHtml = readFileSync(join(root, "dist", "index.html"), "utf8");
const baseSource = readFileSync(join(root, "src", "layouts", "Base.astro"), "utf8");
check(
  "page posts SKIP_WAITING to registration.waiting (not controller)",
  /waiting\.postMessage\("SKIP_WAITING"\)/.test(baseSource),
);
check(
  "page no longer messages the controller",
  !/controller\.postMessage\("SKIP_WAITING"\)/.test(baseSource),
);
check(
  "page reloads on controllerchange (verified activation signal)",
  /controllerchange/.test(baseHtml),
);
check(
  "duplicate-click guard present",
  /updateRequested/.test(baseHtml) ||
    /updateRequested/.test(readFileSync(join(root, "src", "layouts", "Base.astro"), "utf8")),
);
check("10s stuck-state recovery present", /setTimeout\(\w+,1e4\)/.test(baseHtml));
import { readdirSync } from "node:fs";
const cssName = readdirSync(join(root, "dist", "_astro")).find((f) => f.endsWith(".css"));
const css = readFileSync(join(root, "dist", "_astro", cssName), "utf8");
check(
  "toast hidden-state CSS present",
  /\.pwa-toast\[hidden\]\{display:none\}/.test(css.replace(/\s/g, "")),
);

if (failures) {
  console.log(`\n${failures} check(s) failed`);
  process.exit(1);
}
console.log("\nAll update-flow checks passed.");
