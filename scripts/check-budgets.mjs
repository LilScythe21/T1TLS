/**
 * Performance budget enforcement over `dist/`.
 *
 * Fails the build when a measured budget is exceeded, so size regressions
 * surface in CI instead of production. All sizes are gzip bytes, measured
 * the same way a browser receives them.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { gzipSync } from "node:zlib";

const DIST = "dist";

const BUDGETS = {
  cssTotalGzip: 50 * 1024,
  jsTotalGzip: 100 * 1024,
  htmlPerFileGzip: 30 * 1024,
};

function walk(dir, files = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, entry.name);
    if (entry.isDirectory()) walk(p, files);
    else files.push(p);
  }
  return files;
}

const files = walk(DIST);
const css = files.filter((f) => f.endsWith(".css"));
const js = files.filter((f) => f.endsWith(".js"));
const html = files.filter((f) => f.endsWith(".html"));

const gz = (f) => gzipSync(readFileSync(f)).length;
const sum = (list) => list.reduce((n, f) => n + gz(f), 0);

const failures = [];
const check = (label, value, budget) => {
  const status = value <= budget ? "ok" : "OVER BUDGET";
  console.log(
    `${label}: ${(value / 1024).toFixed(1)} KiB gzip / budget ${(budget / 1024).toFixed(0)} KiB — ${status}`,
  );
  if (value > budget) failures.push(label);
};

check("CSS total", sum(css), BUDGETS.cssTotalGzip);
check("JS total", sum(js), BUDGETS.jsTotalGzip);
for (const page of html)
  check(`HTML ${page.replace(/^dist\//, "")}`, gz(page), BUDGETS.htmlPerFileGzip);

let externalScripts = 0;
let externalStyles = 0;
for (const page of html) {
  const src = readFileSync(page, "utf8");
  externalScripts += [...src.matchAll(/<script[^>]+src=["'](https?:)?\/\//gi)].length;
  externalStyles += [
    ...src.matchAll(/<link[^>]+rel=["']stylesheet["'][^>]+href=["'](https?:)?\/\//gi),
  ].length;
}
console.log(`Third-party script tags: ${externalScripts} / budget 0`);
console.log(`Third-party stylesheets: ${externalStyles} / budget 0`);
if (externalScripts > 0) failures.push("third-party script tags");
if (externalStyles > 0) failures.push("third-party stylesheets");

if (failures.length > 0) {
  console.error(`\nPerformance budget exceeded: ${failures.join(", ")}`);
  process.exit(1);
}
console.log("\nAll performance budgets pass.");
