export interface PlacePreview {
  title: string;
  subtitle: string | null;
  summary: string;
  imageUrl: string | null;
  pageUrl: string | null;
}

interface RawWikiPage {
  pageid?: number;
  index?: number;
  title?: unknown;
  description?: unknown;
  extract?: unknown;
  fullurl?: unknown;
  thumbnail?: { source?: unknown; width?: unknown; height?: unknown };
  coordinates?: unknown[];
}

const CACHE_KEY = "tripsplit:place-previews:v1";
const MAX_AGE = 24 * 60 * 60_000;
const cache = new Map<string, { at: number; value: PlacePreview | null }>();
const inflight = new Map<string, Promise<PlacePreview | null>>();
let restored = false;

const PLACE_HINTS =
  /\b(city|town|village|capital|municipality|metropolis|megacity|state|province|district|region|territory|union territory|island|beach|mountain|hill|valley|lake|river|fort|palace|temple|park|reserve|sanctuary|coast|port|harbour|harbor|resort|station|cantonment|settlement|suburb|borough|county|country|nation|oasis|desert|glacier|waterfall|canyon|pass|monument|landmark|neighbourhood|neighborhood)\b/i;

const NON_PLACE_HINTS =
  /\b(actor|actress|politician|cricketer|footballer|singer|author|writer|journalist|businessperson|minister|film|movie|album|song|band|novel|television|tv series|episode|rape case|scandal|massacre|election|constituency|university|college|club|team|airport|railway station|metro)\b/i;

function restoreCache() {
  if (restored || typeof window === "undefined") return;
  restored = true;
  try {
    const entries = JSON.parse(sessionStorage.getItem(CACHE_KEY) || "[]");
    if (!Array.isArray(entries)) return;
    for (const [key, row] of entries.slice(-200)) {
      if (
        typeof key === "string" &&
        typeof row?.at === "number" &&
        Date.now() - row.at < MAX_AGE &&
        row &&
        "value" in row
      ) {
        cache.set(key, { at: row.at, value: validPreview(row.value) });
      }
    }
  } catch {
    /* Optional cache; preview lookups still work without sessionStorage. */
  }
}

function validHttpsUrl(raw: unknown): string | null {
  if (typeof raw !== "string" || !raw) return null;
  try {
    const url = new URL(raw);
    return url.protocol === "https:" ? url.href : null;
  } catch {
    return null;
  }
}

function validPreview(raw: unknown): PlacePreview | null {
  if (!raw || typeof raw !== "object") return null;
  const row = raw as Partial<PlacePreview>;
  if (typeof row.title !== "string" || !row.title.trim() || typeof row.summary !== "string") return null;
  return {
    title: row.title,
    subtitle: typeof row.subtitle === "string" && row.subtitle.trim() ? row.subtitle.trim() : null,
    summary: row.summary,
    imageUrl: validHttpsUrl(row.imageUrl),
    pageUrl: validHttpsUrl(row.pageUrl),
  };
}

function remember(key: string, value: PlacePreview | null) {
  cache.set(key, { at: Date.now(), value });
  if (cache.size > 200) cache.delete(cache.keys().next().value!);
  try {
    sessionStorage.setItem(CACHE_KEY, JSON.stringify([...cache]));
  } catch {
    /* Optional cache */
  }
}

export function cleanPlaceQuery(name: string): string {
  return name.trim().replace(/\s+/g, " ");
}

function normalizeMatchText(value: string): string {
  return value.trim().toLocaleLowerCase().replace(/\s+/g, " ");
}

function isDisambiguation(page: RawWikiPage): boolean {
  const title = typeof page.title === "string" ? page.title : "";
  const desc = typeof page.description === "string" ? page.description : "";
  const extract = typeof page.extract === "string" ? page.extract : "";
  return (
    /\(disambiguation\)$/i.test(title) ||
    /topics referred to by the same term|disambiguation page/i.test(desc) ||
    /may refer to:/i.test(extract)
  );
}

function scoreCandidate(page: RawWikiPage, query: string): number {
  const title = typeof page.title === "string" ? page.title : "";
  const desc = typeof page.description === "string" ? page.description : "";
  const extract = typeof page.extract === "string" ? page.extract : "";
  const primaryQuery = normalizeMatchText(query.split(",")[0] ?? query);
  const fullQuery = normalizeMatchText(query);
  const normalizedTitle = normalizeMatchText(title);

  let score = 0;
  if (normalizedTitle === fullQuery || normalizedTitle === primaryQuery) score += 60;
  else if (normalizedTitle.startsWith(primaryQuery)) score += 25;

  if (Array.isArray(page.coordinates) && page.coordinates.length > 0) score += 45;
  if (PLACE_HINTS.test(desc)) score += 30;
  else if (PLACE_HINTS.test(extract)) score += 12;

  if (NON_PLACE_HINTS.test(desc) && !PLACE_HINTS.test(desc)) score -= 45;
  if (validHttpsUrl(page.thumbnail?.source)) score += 20;
  if (extract.trim().length > 20) score += 10;

  const index = typeof page.index === "number" && Number.isFinite(page.index) ? page.index : 99;
  score -= index * 4;
  return score;
}

function cleanSummary(raw: string): string {
  const compact = raw
    .replace(/\s*\([^)]*(?:IPA|pronounced|pronunciation)[^)]*\)/gi, "")
    .replace(/\s+\(/g, " (")
    .replace(/\(\s*\)/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (compact.length <= 220) return compact;
  const slice = compact.slice(0, 217);
  const lastBreak = Math.max(slice.lastIndexOf(". "), slice.lastIndexOf(" "));
  return `${(lastBreak > 120 ? slice.slice(0, lastBreak) : slice).trim()}…`;
}

export function parsePlacePreview(payload: unknown, query = ""): PlacePreview | null {
  if (!payload || typeof payload !== "object") return null;
  const pagesObj = (payload as { query?: { pages?: Record<string, RawWikiPage> } }).query?.pages;
  if (!pagesObj || typeof pagesObj !== "object") return null;

  const candidates = Object.values(pagesObj).filter((page): page is RawWikiPage => {
    if (!page || typeof page !== "object") return false;
    if (typeof page.title !== "string" || !page.title.trim()) return false;
    if (isDisambiguation(page)) return false;
    const extract = typeof page.extract === "string" ? page.extract.trim() : "";
    return extract.length > 0 || validHttpsUrl(page.thumbnail?.source) !== null;
  });

  if (candidates.length === 0) return null;
  candidates.sort((a, b) => scoreCandidate(b, query) - scoreCandidate(a, query));
  const best = candidates[0];
  const summary = typeof best.extract === "string" ? cleanSummary(best.extract) : "";
  if (!summary && !validHttpsUrl(best.thumbnail?.source)) return null;

  return {
    title: String(best.title).trim(),
    subtitle: typeof best.description === "string" && best.description.trim() ? best.description.trim() : null,
    summary: summary || "Matched place from Wikipedia.",
    imageUrl: validHttpsUrl(best.thumbnail?.source),
    pageUrl: validHttpsUrl(best.fullurl),
  };
}

async function queryWikipedia(term: string, signal: AbortSignal): Promise<PlacePreview | null> {
  const url = new URL("https://en.wikipedia.org/w/api.php");
  url.searchParams.set("action", "query");
  url.searchParams.set("format", "json");
  url.searchParams.set("origin", "*");
  url.searchParams.set("generator", "search");
  url.searchParams.set("gsrsearch", term);
  url.searchParams.set("gsrlimit", "5");
  url.searchParams.set("prop", "pageimages|extracts|description|coordinates|info");
  url.searchParams.set("piprop", "thumbnail");
  url.searchParams.set("pithumbsize", "560");
  url.searchParams.set("exintro", "1");
  url.searchParams.set("explaintext", "1");
  url.searchParams.set("exsentences", "2");
  url.searchParams.set("inprop", "url");

  const response = await fetch(url, { signal });
  if (!response.ok) return null;
  return parsePlacePreview(await response.json(), term);
}

export function cachedPlacePreview(name: string): PlacePreview | null | undefined {
  restoreCache();
  const key = normalizeMatchText(name);
  if (!key) return null;
  const saved = cache.get(key);
  if (saved && Date.now() - saved.at < MAX_AGE) return saved.value;
  return undefined;
}

export async function fetchPlacePreview(name: string, signal?: AbortSignal): Promise<PlacePreview | null> {
  restoreCache();
  const clean = cleanPlaceQuery(name);
  if (!clean) return null;
  const key = normalizeMatchText(clean);
  const saved = cache.get(key);
  if (saved && Date.now() - saved.at < MAX_AGE) return saved.value;

  let task = inflight.get(key);
  if (!task) {
    task = (async () => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 10_000);
      try {
        let preview = await queryWikipedia(clean, controller.signal);
        if (!preview && clean.includes(",")) {
          const primary = cleanPlaceQuery(clean.split(",")[0] ?? "");
          if (primary && primary !== clean) {
            preview = await queryWikipedia(primary, controller.signal);
          }
        }
        remember(key, preview);
        return preview;
      } catch {
        return null;
      } finally {
        clearTimeout(timer);
        inflight.delete(key);
      }
    })();
    inflight.set(key, task);
  }

  if (!signal) return task;
  if (signal.aborted) return null;
  return new Promise<PlacePreview | null>((resolve) => {
    const onAbort = () => resolve(null);
    signal.addEventListener("abort", onAbort, { once: true });
    task.then(
      (value) => {
        signal.removeEventListener("abort", onAbort);
        resolve(value);
      },
      () => {
        signal.removeEventListener("abort", onAbort);
        resolve(null);
      },
    );
  });
}

