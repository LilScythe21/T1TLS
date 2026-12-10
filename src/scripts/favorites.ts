/**
 * Anonymous, local-only favorites.
 *
 * Stored under a versioned key in localStorage. Everything is validated on
 * read so corrupted or tampered data never breaks the page, and every storage
 * access is guarded so private-mode or blocked storage degrades to a visible
 * "unavailable" state instead of an error. Nothing ever leaves the browser.
 */

export type FavKind = "update" | "collection" | "entry";

export type Favorite = {
  kind: FavKind;
  id: string;
  title: string;
  url: string;
  savedAt: number;
};

const STORAGE_KEY = "t1tls.favorites.v1";
const MAX_ITEMS = 200;
const KINDS: FavKind[] = ["update", "collection", "entry"];

export function favoritesKey(): string {
  return STORAGE_KEY;
}

/** Validates untrusted parsed storage data; silently drops invalid items. */
export function validateFavorites(raw: unknown): Favorite[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: Favorite[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const rec = item as Record<string, unknown>;
    const kind = rec.kind;
    const id = typeof rec.id === "string" ? rec.id.slice(0, 200) : "";
    const title = typeof rec.title === "string" ? rec.title.slice(0, 200) : "";
    const url = typeof rec.url === "string" ? rec.url.slice(0, 800) : "";
    if (!KINDS.includes(kind as FavKind)) continue;
    if (!id || !title || !url) continue;
    const key = `${kind}:${id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      kind: kind as FavKind,
      id,
      title,
      url,
      savedAt: typeof rec.savedAt === "number" ? rec.savedAt : 0,
    });
  }
  return out.slice(0, MAX_ITEMS);
}

export function readFavorites(): { items: Favorite[]; available: boolean } {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw === null) return { items: [], available: true };
    const parsed = JSON.parse(raw) as { v?: unknown; items?: unknown };
    if (parsed && parsed.v === 1) {
      return { items: validateFavorites(parsed.items), available: true };
    }
    return { items: validateFavorites(parsed), available: true };
  } catch {
    return { items: [], available: false };
  }
}

export function writeFavorites(items: Favorite[]): boolean {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ v: 1, items: items.slice(0, MAX_ITEMS) }));
    return true;
  } catch {
    return false;
  }
}

export function isFavorite(kind: FavKind, id: string): boolean {
  const { items } = readFavorites();
  return items.some((f) => f.kind === kind && f.id === id);
}

export function toggleFavorite(fav: Omit<Favorite, "savedAt">): boolean {
  const { items, available } = readFavorites();
  if (!available) return false;
  const key = `${fav.kind}:${fav.id}`;
  const next = items.filter((f) => `${f.kind}:${f.id}` !== key);
  const removing = next.length !== items.length;
  if (!removing) {
    if (items.length >= MAX_ITEMS) return false;
    next.unshift({ ...fav, savedAt: Date.now() });
  }
  return removing ? writeFavorites(next) : writeFavorites(next);
}

export function removeFavorite(kind: FavKind, id: string): boolean {
  const { items } = readFavorites();
  return writeFavorites(items.filter((f) => !(f.kind === kind && f.id === id)));
}

export function clearFavorites(): boolean {
  try {
    localStorage.removeItem(STORAGE_KEY);
    return true;
  } catch {
    return false;
  }
}

export function storageUnavailable(): boolean {
  try {
    const probe = `${STORAGE_KEY}.probe`;
    localStorage.setItem(probe, "1");
    localStorage.removeItem(probe);
    return false;
  } catch {
    return true;
  }
}

/**
 * Wires [data-fav] toggle buttons and, when a favorites list container is
 * present, renders the saved items into it.
 */
export function initFavorites(): void {
  const buttons = document.querySelectorAll<HTMLButtonElement>("[data-fav]");

  const paint = () => {
    for (const btn of buttons) {
      const kind = btn.dataset.favKind as FavKind | undefined;
      const id = btn.dataset.favId ?? "";
      if (!kind || !id) continue;
      const active = isFavorite(kind, id);
      btn.setAttribute("aria-pressed", String(active));
      btn.classList.toggle("is-fav", active);
    }
  };

  for (const btn of buttons) {
    if (btn.dataset.favBound) continue;
    btn.dataset.favBound = "1";
    btn.addEventListener("click", () => {
      const kind = btn.dataset.favKind as FavKind | undefined;
      const id = btn.dataset.favId ?? "";
      if (!kind || !id) return;
      const ok = toggleFavorite({
        kind,
        id,
        title: btn.dataset.favTitle ?? id,
        url: btn.dataset.favUrl ?? "",
      });
      if (!ok) {
        btn.classList.add("fav-blocked");
        setTimeout(() => btn.classList.remove("fav-blocked"), 1200);
      }
      paint();
    });
  }
  paint();

  const list = document.getElementById("favorites-list");
  if (list) renderFavoritesPage(list);
}

function renderFavoritesPage(list: HTMLElement): void {
  const { items, available } = readFavorites();
  const unavailable = document.getElementById("favorites-unavailable");
  const empty = document.getElementById("favorites-empty");
  const clearBtn = document.getElementById("favorites-clear");

  if (unavailable && !available) unavailable.removeAttribute("hidden");
  if (empty && available && items.length === 0) empty.removeAttribute("hidden");
  if (clearBtn) {
    if (!available || items.length === 0) clearBtn.setAttribute("hidden", "");
    else
      clearBtn.addEventListener("click", () => {
        if (!window.confirm("Remove all saved favorites from this browser?")) return;
        clearFavorites();
        renderFavoritesPage(list);
      });
  }

  if (!available || items.length === 0) return;

  const label: Record<FavKind, string> = {
    update: "Update",
    collection: "Collection",
    entry: "Link",
  };
  const frag = document.createDocumentFragment();
  for (const fav of items) {
    const row = document.createElement("li");
    row.className = "fav-row";

    const link = document.createElement("a");
    link.href = fav.url;
    link.className = "fav-row-link";

    const kind = document.createElement("span");
    kind.className = "fav-row-kind";
    kind.textContent = label[fav.kind] ?? "Link";

    const title = document.createElement("span");
    title.className = "fav-row-title";
    title.textContent = fav.title;

    link.append(kind, title);

    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "fav-row-remove";
    remove.setAttribute("aria-label", `Remove ${fav.title} from favorites`);
    remove.textContent = "×";
    remove.addEventListener("click", () => {
      removeFavorite(fav.kind, fav.id);
      renderFavoritesPage(list);
    });

    row.append(link, remove);
    frag.append(row);
  }
  list.append(frag);
}

if (typeof window !== "undefined") {
  const run = () => initFavorites();
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", run, { once: true });
  } else {
    run();
  }
  document.addEventListener("astro:page-load", run);
}
