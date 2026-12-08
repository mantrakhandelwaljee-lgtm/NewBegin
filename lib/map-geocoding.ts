import { validCoordinate, type Coordinate } from "./route-map";
export interface PlaceMatch { coordinate: Coordinate; label: string }
const cache = new Map<string, { at: number; value: PlaceMatch }>();
const CACHE_KEY = "tripsplit:free-places:v2";
const MAX_AGE = 24 * 60 * 60_000;
let restored = false;

/** Open-Meteo/GeoNames coordinates; a Photon-compatible endpoint can be configured. */
function restoreCache() {
  if (restored || typeof window === "undefined") return;
  restored = true;
  try {
    const entries = JSON.parse(sessionStorage.getItem(CACHE_KEY) || "[]");
    if (!Array.isArray(entries)) return;
    for (const [key, row] of entries.slice(-200)) {
      if (typeof key === "string" && typeof row?.at === "number" && Date.now() - row.at < MAX_AGE &&
          validCoordinate(row?.value?.coordinate) && typeof row?.value?.label === "string") cache.set(key, row);
    }
  } catch { /* Map lookup still works when session storage is unavailable. */ }
}
function remember(key: string, value: PlaceMatch) {
  cache.set(key, { at: Date.now(), value });
  if (cache.size > 200) cache.delete(cache.keys().next().value!);
  try { sessionStorage.setItem(CACHE_KEY, JSON.stringify([...cache])); } catch { /* optional cache */ }
}
export function parsePlaceMatch(payload: unknown): PlaceMatch | null {
  if (!payload || typeof payload !== "object") return null;
  if ("results" in payload && Array.isArray(payload.results)) {
    for (const row of payload.results) {
      const coordinate = { lat: row?.latitude, lng: row?.longitude };
      if (!validCoordinate(coordinate)) continue;
      const label = [...new Set([row.name, row.admin1, row.country].filter((v): v is string => typeof v === "string" && v.length > 0))].join(", ");
      return { coordinate, label };
    }
  }
  if (!("features" in payload) || !Array.isArray(payload.features)) return null;
  for (const feature of payload.features) {
    const position = feature?.geometry?.coordinates;
    if (!Array.isArray(position) || position.length < 2) continue;
    const coordinate = { lat: position[1], lng: position[0] };
    if (!validCoordinate(coordinate) || feature.geometry.type !== "Point") continue;
    const p = feature.properties ?? {};
    const label = [...new Set([p.name, p.city || p.county || p.state, p.country].filter((v): v is string => typeof v === "string" && v.length > 0))].join(", ");
    return { coordinate, label };
  }
  return null;
}
export async function locateStop(name: string, signal: AbortSignal): Promise<PlaceMatch | null> {
  restoreCache();
  const base = process.env.NEXT_PUBLIC_MAP_SEARCH_URL || "https://geocoding-api.open-meteo.com/v1/search";
  const key = `${base}:${name.trim().toLocaleLowerCase()}`;
  const saved = cache.get(key);
  if (saved && Date.now() - saved.at < MAX_AGE) return saved.value;
  const controller = new AbortController();
  const abort = () => controller.abort();
  if (signal.aborted) controller.abort(); else signal.addEventListener("abort", abort, { once: true });
  const timer = setTimeout(abort, 12_000);
  try {
    const url = new URL(base);
    if (url.hostname.includes("open-meteo.com")) {
      url.searchParams.set("name", name); url.searchParams.set("count", "1"); url.searchParams.set("language", "en"); url.searchParams.set("format", "json");
    } else {
      url.searchParams.set("q", name); url.searchParams.set("limit", "1"); url.searchParams.set("lang", "en");
    }
    const response = await fetch(url, { signal: controller.signal });
    if (!response.ok) throw new Error(response.status === 429 ? "Place search is temporarily busy. Try again shortly." : "Place search is unavailable. Your saved itinerary still works.");
    const value = parsePlaceMatch(await response.json());
    if (value) remember(key, value);
    return value;
  } finally { clearTimeout(timer); signal.removeEventListener("abort", abort); }
}
