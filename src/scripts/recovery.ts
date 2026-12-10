/**
 * T1TLS error & recovery system — shared client logic.
 *
 * Pure helpers are exported for testing; `initRecovery()` wires the DOM layer
 * once per page (global error listeners, image fallbacks, connectivity
 * monitoring, report dialog). No stacks, paths or sensitive values are ever
 * shown to visitors — diagnostics stay in memory until the visitor chooses to
 * copy them into a bug report.
 */

export type Diagnostics = {
  url: string;
  browser: string;
  os: string;
  screen: string;
  timestamp: string;
  ref: string | null;
  category: string;
};

export type StoredError = {
  ref: string;
  message: string;
  category: string;
  at: number;
};

/** Short, human-readable, collision-resistant reference (no PII). */
export function makeErrorRef(now = Date.now()): string {
  const time = now.toString(36).slice(-6);
  const rand = Math.floor(Math.random() * 46656)
    .toString(36)
    .padStart(3, "0");
  return `T1-${time}${rand}`.toUpperCase();
}

/** Exponential backoff schedule in ms, capped by caller-provided count. */
export function backoffDelays(attempts: number, baseMs = 700): number[] {
  return Array.from({ length: attempts }, (_, i) => Math.round(baseMs * 2 ** i));
}

/** Only transient/server failures are worth retrying automatically. */
export function isRetryableStatus(status: number): boolean {
  return status === 0 || status === 408 || status === 425 || status === 429 || status >= 500;
}

/** Maps an error message to one of the report-dialog categories. */
export function classifyError(message: string): string {
  const m = message.toLowerCase();
  if (/\bnetwork|fetch|offline|timeout|connection\b/.test(m)) return "Loading problem";
  if (/\bimport|module|chunk\b/.test(m)) return "Loading problem";
  if (/\bnavigation|route|history|link\b/.test(m)) return "Navigation problem";
  if (/\blayout|overflow|clipped|overlap\b/.test(m)) return "Visual glitch";
  return "Broken functionality";
}

/** Coarse, non-identifying browser family. */
export function browserInfo(ua: string): string {
  if (/edg\//i.test(ua)) return "Edge";
  if (/opr\//i.test(ua)) return "Opera";
  if (/samsungbrowser/i.test(ua)) return "Samsung Internet";
  if (/firefox\//i.test(ua)) return "Firefox";
  if (/chrome\//i.test(ua)) return "Chrome";
  if (/safari\//i.test(ua)) return "Safari";
  return "Unknown browser";
}

/** Coarse OS family — no versions beyond what the UA already exposes. */
export function osInfo(ua: string): string {
  if (/windows/i.test(ua)) return "Windows";
  if (/android/i.test(ua)) return "Android";
  if (/iphone|ipad|ipod/i.test(ua)) return "iOS";
  if (/mac os x/i.test(ua)) return "macOS";
  if (/linux/i.test(ua)) return "Linux";
  return "Unknown OS";
}

export function collectDiagnostics(
  ref: string | null,
  category: string,
  nav: Navigator,
  scr: Screen,
): Diagnostics {
  return {
    url: typeof location !== "undefined" ? location.href : "",
    browser: browserInfo(nav.userAgent),
    os: osInfo(nav.userAgent),
    screen: `${scr.width}x${scr.height} @${window.devicePixelRatio}x`,
    timestamp: new Date().toISOString(),
    ref,
    category,
  };
}

export function buildReportText(
  description: string,
  category: string,
  details: string,
  diag: Diagnostics | null,
): string {
  const lines = [
    "T1TLS bug report",
    "----------------",
    `Category: ${category}`,
    `Description: ${description.trim()}`,
  ];
  if (details.trim()) lines.push(`Details: ${details.trim()}`);
  if (diag) {
    lines.push(
      "",
      "Diagnostics (visitor-approved, non-sensitive):",
      `Page: ${diag.url}`,
      `Browser: ${diag.browser} — ${diag.os}`,
      `Screen: ${diag.screen}`,
      `Time: ${diag.timestamp}`,
    );
    if (diag.ref) lines.push(`Error reference: ${diag.ref}`);
  }
  return lines.join("\n");
}

/** HEAD ping with timeout; returns true only on a real HTTP response. */
export async function pingOrigin(timeoutMs = 5000): Promise<boolean> {
  if (typeof AbortController === "undefined") return navigator.onLine;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const probe = `${location.origin}/manifest.webmanifest?ping=${Date.now()}`;
    const response = await fetch(probe, {
      method: "HEAD",
      cache: "no-store",
      signal: controller.signal,
    });
    return response.status < 500;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

export function isIosLike(ua: string): boolean {
  return /iphone|ipad|ipod/i.test(ua);
}

export function imagePlaceholder(): string {
  return (
    "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 3 2'%3E" +
    "%3Crect width='3' height='2' fill='%2317171b'/%3E" +
    "%3Cpath d='M1.5 0.55 1.95 1.45 1.05 1.45Z' fill='none' stroke='%2327272f' stroke-width='0.06'/%3E" +
    "%3C/svg%3E"
  );
}

const FALLBACK_DATA_URI = imagePlaceholder();

export function initRecovery(reportEmail: string): void {
  if (window.__t1tlsRecovery) return;
  window.__t1tlsRecovery = true;

  const toast = document.getElementById("err-toast");
  const toastRef = toast?.querySelector("[data-err-ref]");
  const connPill = document.getElementById("conn-pill");
  const connRetry = document.getElementById("conn-retry");
  const connDismiss = document.getElementById("conn-dismiss");
  const dialog = document.getElementById("report-dialog") as HTMLDialogElement | null;
  let lastToastAt = 0;

  function storeError(message: string): StoredError {
    const stored: StoredError = {
      ref: makeErrorRef(),
      message: String(message).slice(0, 300),
      category: classifyError(String(message)),
      at: Date.now(),
    };
    window.__T1TLS_ERROR = stored;
    return stored;
  }

  function showErrorToast(stored: StoredError) {
    if (!toast) return;
    const now = Date.now();
    // Never stack duplicate notifications for rapid successive failures.
    if (now - lastToastAt < 8000 && !toast.hasAttribute("hidden")) return;
    lastToastAt = now;
    if (toastRef) toastRef.textContent = stored.ref;
    toast.removeAttribute("hidden");
  }

  window.addEventListener("error", (event) => {
    // Resource failures (img/script/link) are handled by their own paths.
    if (event.target && event.target !== window) return;
    const message = event.error?.message ?? event.message ?? "Unknown runtime error";
    showErrorToast(storeError(message));
  });

  window.addEventListener("unhandledrejection", (event) => {
    const reason = event.reason;
    const message =
      reason instanceof Error ? reason.message : String(reason ?? "Unhandled promise rejection");
    showErrorToast(storeError(message));
  });

  // --- Image fallback -------------------------------------------------------
  document.addEventListener(
    "error",
    (event) => {
      const target = event.target;
      if (!(target instanceof HTMLImageElement)) return;
      if (target.dataset.fbApplied) {
        target.style.visibility = "hidden";
        return;
      }
      target.dataset.fbApplied = "1";
      target.classList.add("img-fallback");
      target.src = FALLBACK_DATA_URI;
    },
    true,
  );

  // --- Connectivity ---------------------------------------------------------
  function setOffline(off: boolean) {
    if (!connPill) return;
    connPill.toggleAttribute("hidden", !off);
    connPill.dataset.state = off ? "offline" : "online";
  }

  window.addEventListener("offline", () => setOffline(true));
  window.addEventListener("online", () => setOffline(false));
  if (!navigator.onLine) setOffline(true);

  let verifying = false;
  connRetry?.addEventListener("click", async () => {
    if (verifying || navigator.onLine) {
      if (navigator.onLine) setOffline(false);
      return;
    }
    verifying = true;
    connRetry.setAttribute("aria-busy", "true");
    for (const delay of backoffDelays(3)) {
      if (delay > 0) await new Promise((r) => setTimeout(r, delay));
      if (await pingOrigin()) {
        setOffline(false);
        break;
      }
    }
    connRetry.removeAttribute("aria-busy");
    verifying = false;
  });

  connDismiss?.addEventListener("click", () => setOffline(false));

  // --- Report dialog --------------------------------------------------------
  const form = document.getElementById("report-form") as HTMLFormElement | null;
  const categorySelect = document.getElementById("report-category") as HTMLSelectElement | null;
  const descriptionInput = document.getElementById(
    "report-description",
  ) as HTMLTextAreaElement | null;
  const detailsInput = document.getElementById("report-details") as HTMLTextAreaElement | null;
  const diagnosticsInput = document.getElementById("report-diagnostics") as HTMLInputElement | null;
  const feedback = document.getElementById("report-feedback");
  const reportMeta = document.getElementById("report-meta");
  const copyBtn = document.getElementById("report-copy");
  const emailBtn = document.getElementById("report-email");

  function openReport(prefill?: StoredError) {
    if (!dialog) return;
    if (feedback) feedback.textContent = "";
    if (reportMeta && prefill) {
      reportMeta.textContent = `Reference ${prefill.ref} — ${prefill.category}`;
      reportMeta.removeAttribute("hidden");
    }
    if (categorySelect && prefill) categorySelect.value = prefill.category;
    if (descriptionInput && prefill && !descriptionInput.value) {
      descriptionInput.value = prefill.message;
    }
    dialog.showModal();
  }

  document.addEventListener("click", (event) => {
    if (!(event.target instanceof Element)) return;
    if (event.target.closest("[data-open-report]")) {
      event.preventDefault();
      const prefill = window.__T1TLS_ERROR;
      openReport(prefill);
    }
  });

  dialog?.addEventListener("click", (event) => {
    if (event.target === dialog) dialog.close();
  });

  function currentDiagnostics(): Diagnostics | null {
    if (!diagnosticsInput?.checked) return null;
    const prefill = window.__T1TLS_ERROR;
    return collectDiagnostics(
      prefill?.ref ?? null,
      categorySelect?.value ?? "Other",
      navigator,
      screen,
    );
  }

  function validate(): string | null {
    const text = descriptionInput?.value.trim() ?? "";
    if (text.length < 10) return "Please describe the problem in at least 10 characters.";
    return null;
  }

  form?.addEventListener("submit", (event) => {
    event.preventDefault();
    const problem = validate();
    if (feedback) {
      feedback.textContent = problem ?? "";
    }
    if (problem) return;
    // No submission backend exists by design — the visitor copies or emails
    // the prepared report. Never pretend a delivery happened.
    if (feedback) feedback.textContent = "Report ready — copy it below or send it by email.";
  });

  copyBtn?.addEventListener("click", async () => {
    const problem = validate();
    if (problem && feedback) {
      feedback.textContent = problem;
      return;
    }
    const text = buildReportText(
      descriptionInput?.value ?? "",
      categorySelect?.value ?? "Other",
      detailsInput?.value ?? "",
      currentDiagnostics(),
    );
    let copied = false;
    try {
      await navigator.clipboard.writeText(text);
      copied = true;
    } catch {
      const area = document.createElement("textarea");
      area.value = text;
      area.setAttribute("readonly", "");
      area.style.position = "fixed";
      area.style.opacity = "0";
      document.body.append(area);
      area.select();
      copied = document.execCommand("copy");
      area.remove();
    }
    if (feedback)
      feedback.textContent = copied
        ? "Report copied to clipboard."
        : "Could not access the clipboard — select and copy the text manually.";
  });

  emailBtn?.addEventListener("click", () => {
    const problem = validate();
    if (problem && feedback) {
      feedback.textContent = problem;
      return;
    }
    const text = buildReportText(
      descriptionInput?.value ?? "",
      categorySelect?.value ?? "Other",
      detailsInput?.value ?? "",
      currentDiagnostics(),
    );
    const subject = encodeURIComponent("T1TLS bug report");
    const body = encodeURIComponent(text);
    location.href = `mailto:${reportEmail}?subject=${subject}&body=${body}`;
  });
}
