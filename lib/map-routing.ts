import { validCoordinate, type Coordinate } from "./route-map";
import type { Mode } from "./types";

export interface RoadRoute { points: Coordinate[]; metres: number }
const cache = new Map<string, RoadRoute>();
let nextRequest = 0;

export function parseRoadRoute(payload: unknown): RoadRoute | null {
  if (!payload || typeof payload !== "object" || !("code" in payload) || payload.code !== "Ok" || !("routes" in payload) || !Array.isArray(payload.routes)) return null;
  const route = payload.routes[0];
  if (route?.geometry?.type !== "LineString" || !Array.isArray(route.geometry.coordinates) || !Number.isFinite(route.distance) || route.distance < 0) return null;
  const points = route.geometry.coordinates.map((pair: unknown) => Array.isArray(pair) ? { lat: pair[1], lng: pair[0] } : null);
  if (points.length < 2 || points.length > 100_000 || !points.every(validCoordinate)) return null;
  return { points, metres: route.distance };
}

/** Public OSRM profiles are car and foot. A motorbike is never treated as a bicycle. */
export async function roadRoute(from: Coordinate, to: Coordinate, mode: Mode, signal: AbortSignal): Promise<RoadRoute | null> {
  if (mode !== "car" && mode !== "walk") return null;
  const key = `${mode}:${from.lng},${from.lat};${to.lng},${to.lat}`;
  if (cache.has(key)) return cache.get(key)!;
  // FOSSGIS allows at most one request per second. Reserve a slot before yielding.
  const delay = Math.max(0, nextRequest - Date.now());
  nextRequest = Date.now() + delay + 1100;
  await new Promise<void>((resolve, reject) => {
    if (signal.aborted) { reject(new DOMException("Aborted", "AbortError")); return; }
    const abort = () => { clearTimeout(timer); reject(new DOMException("Aborted", "AbortError")); };
    const timer = setTimeout(() => { signal.removeEventListener("abort", abort); resolve(); }, delay);
    signal.addEventListener("abort", abort, { once: true });
  });
  const controller = new AbortController();
  const abort = () => controller.abort();
  if (signal.aborted) controller.abort(); else signal.addEventListener("abort", abort, { once: true });
  const timer = setTimeout(abort, 10_000);
  try {
    const profile = mode === "walk" ? "foot" : "car";
    const url = new URL(`https://routing.openstreetmap.de/routed-${profile}/route/v1/driving/${from.lng},${from.lat};${to.lng},${to.lat}`);
    url.searchParams.set("overview", "simplified"); url.searchParams.set("geometries", "geojson"); url.searchParams.set("steps", "false");
    const response = await fetch(url, { signal: controller.signal });
    if (!response.ok) return null;
    const value = parseRoadRoute(await response.json());
    if (value) {
      cache.set(key, value);
      if (cache.size > 150) cache.delete(cache.keys().next().value!);
    }
    return value;
  } catch { return null; }
  finally { clearTimeout(timer); signal.removeEventListener("abort", abort); }
}
