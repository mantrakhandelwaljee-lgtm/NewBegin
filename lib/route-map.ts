import type { Mode, Stop } from "./types";
export interface Coordinate { lat: number; lng: number }
export interface LocatedStop { stop: Stop; number: number; coordinate: Coordinate | null }
export function validCoordinate(value: Coordinate | null | undefined): value is Coordinate {
  return Boolean(value && Number.isFinite(value.lat) && Number.isFinite(value.lng) && Math.abs(value.lat) <= 90 && Math.abs(value.lng) <= 180);
}
/** Never bridge over an unresolved stop: the saved adjacency remains authoritative. */
export function mapSegments(stops: LocatedStop[]) {
  return stops.slice(0, -1).flatMap((from, index) => {
    const to = stops[index + 1];
    return validCoordinate(from.coordinate) && validCoordinate(to.coordinate)
      ? [{ from, to, mode: from.stop.modeToNext ?? "car" as Mode }] : [];
  });
}
/** Collocated stops share a flag, so repeated visits remain visible and selectable. */
export function flagGroups(stops: LocatedStop[]) {
  const groups = new Map<string, LocatedStop[]>();
  for (const stop of stops) if (validCoordinate(stop.coordinate)) {
    const key = `${stop.coordinate.lat.toFixed(6)},${stop.coordinate.lng.toFixed(6)}`;
    groups.set(key, [...(groups.get(key) ?? []), stop]);
  }
  return [...groups.values()];
}
export function mapSearchUrl(name: string) {
  const url = new URL("https://www.google.com/maps/search/");
  url.searchParams.set("api", "1"); url.searchParams.set("query", name); return url.href;
}
export function directionsUrl(from: string, to: string, mode: Mode) {
  if (mode === "flight") return mapSearchUrl(to);
  const url = new URL("https://www.google.com/maps/dir/");
  url.searchParams.set("api", "1"); url.searchParams.set("origin", from); url.searchParams.set("destination", to);
  url.searchParams.set("travelmode", { car: "driving", bus: "transit", train: "transit", walk: "walking", bike: "two-wheeler" }[mode]);
  return url.href;
}
