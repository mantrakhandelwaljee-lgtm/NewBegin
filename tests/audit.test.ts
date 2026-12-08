import { it } from "node:test";
import assert from "node:assert/strict";
import { MemoryRepo } from "../lib/store/memory";
import * as service from "../lib/service";
import { addDays, today } from "../lib/dates";
import { spendingWindow } from "../lib/spending";
import { directionsUrl, flagGroups, mapSegments, validCoordinate, type LocatedStop } from "../lib/route-map";
import type { Stop } from "../lib/types";

async function trip() {
  const repo = new MemoryRepo();
  const created = await service.createTrip(repo, { name: "Audit", origin: "Delhi", destination: "Udaipur", startDay: today(), endDay: addDays(today(), 5), adminName: "Aman", adminPin: "1234" }, "audit-admin");
  return { repo, code: created.trip.code, trip: created.trip, admin: created.member };
}
it("a destination save never creates an extra journey", async () => {
  const { repo, code, trip: t } = await trip();
  const destination = (await repo.stops(t.id)).at(-1)!;
  await service.patchStop(repo, code, "audit-admin", destination.id, { note: "Lake view", modeToNext: "car", version: destination.version });
  const stops = await repo.stops(t.id);
  assert.equal(stops.at(-1)!.modeToNext, null);
  assert.equal(stops.filter((s) => s.modeToNext).length, stops.length - 1);
});
it("reorder/delete/rename preserve the actual route endpoints and valid onward modes", async () => {
  const { repo, code, trip: t } = await trip();
  await service.addStop(repo, code, "audit-admin", { name: "Jaipur", modeToNext: "train" });
  let stops = await repo.stops(t.id);
  await service.reorderStops(repo, code, "audit-admin", [stops[2].id, stops[0].id, stops[1].id]);
  stops = await repo.stops(t.id);
  let snapshot = await service.snapshotByCode(repo, code);
  assert.equal(snapshot.trip.origin, "Udaipur");
  assert.equal(snapshot.trip.destination, "Jaipur");
  assert.ok(stops.slice(0, -1).every((s) => s.modeToNext));
  assert.equal(stops.at(-1)!.modeToNext, null);
  await service.patchStop(repo, code, "audit-admin", stops[0].id, { name: "Udaipur, Rajasthan", version: stops[0].version });
  assert.equal((await repo.tripById(t.id))!.origin, "Udaipur, Rajasthan");
  await service.deleteStop(repo, code, "audit-admin", stops[0].id);
  snapshot = await service.snapshotByCode(repo, code);
  assert.equal(snapshot.trip.origin, snapshot.stops[0].name);
  assert.equal(snapshot.trip.destination, snapshot.stops.at(-1)!.name);
});
it("trip endpoint settings update the shared stop rows", async () => {
  const { repo, code } = await trip();
  await service.patchTrip(repo, code, "audit-admin", { origin: "New Delhi", destination: "Goa" });
  const snapshot = await service.snapshotByCode(repo, code);
  assert.equal(snapshot.stops[0].name, "New Delhi");
  assert.equal(snapshot.stops.at(-1)!.name, "Goa");
});
it("leaving cannot orphan an auto expense and make the ledger unreadable", async () => {
  const { repo, code, admin } = await trip();
  await service.addExpense(repo, code, "audit-admin", { title: "Tomorrow dinner", amount: "100", occurredOn: addDays(today(), 1), category: "food", paidByMemberId: admin.id });
  await assert.rejects(service.patchMember(repo, code, "audit-admin", admin.id, { leftDay: today(), version: admin.version }), /nobody to split/);
  assert.equal((await repo.memberById(admin.id))!.leftDay, null);
});
it("daily spending includes zero days, leap days and expenses outside planned dates", () => {
  const result = spendingWindow([{ day: "2028-02-28", paise: 100 }, { day: "2028-03-01", paise: 200 }], "2028-02-29", "2028-03-02");
  assert.deepEqual(result.rows, [{ day: "2028-02-28", paise: 100 }, { day: "2028-02-29", paise: 0 }, { day: "2028-03-01", paise: 200 }, { day: "2028-03-02", paise: 0 }]);
  assert.equal(result.rows.reduce((n, r) => n + r.paise, 0), 300);
  const long = spendingWindow([], "2026-01-01", "2099-12-31", 99999);
  assert.ok(long.rows.length <= 14);
  assert.equal(long.rows.at(-1)!.day, "2099-12-31");
});
function point(id: string, n: number, coordinate: LocatedStop["coordinate"]): LocatedStop {
  return { number: n, coordinate, stop: { id, name: id, position: n, modeToNext: "car" } as Stop };
}
it("map connections never skip an unresolved middle stop", () => {
  const stops = [point("Delhi", 1, { lat: 28.6, lng: 77.2 }), point("Unknown", 2, null), point("Jaipur", 3, { lat: 26.9, lng: 75.8 }), point("Ajmer", 4, { lat: 26.4, lng: 74.6 })];
  assert.deepEqual(mapSegments(stops).map((s) => [s.from.number, s.to.number]), [[3, 4]]);
  assert.equal(validCoordinate({ lat: NaN, lng: 2 }), false);
  assert.equal(validCoordinate({ lat: 91, lng: 2 }), false);
});
it("repeated visits share one flag without losing their itinerary numbers", () => {
  const stops = [point("Delhi start", 1, { lat: 28.6, lng: 77.2 }), point("Delhi return", 3, { lat: 28.6, lng: 77.2 })];
  assert.deepEqual(flagGroups(stops).map((g) => g.map((s) => s.number)), [[1, 3]]);
});
it("map handoff correctly encodes names and distinguishes two-wheelers from bicycles", () => {
  const url = new URL(directionsUrl("Delhi & NCR", "जयपुर", "bike"));
  assert.equal(url.searchParams.get("travelmode"), "two-wheeler");
  assert.equal(url.searchParams.get("origin"), "Delhi & NCR");
  assert.equal(url.searchParams.get("destination"), "जयपुर");
  assert.equal(new URL(directionsUrl("Delhi", "Goa", "flight")).pathname, "/maps/search/");
});

import { parsePlaceMatch } from "../lib/map-geocoding";
import { parseRoadRoute } from "../lib/map-routing";
it("free map responses validate coordinate order and reject malformed geometry", () => {
  assert.deepEqual(parsePlaceMatch({ results: [{ name: "Jaipur", admin1: "Rajasthan", country: "India", latitude: 26.9, longitude: 75.8 }] }), { coordinate: { lat: 26.9, lng: 75.8 }, label: "Jaipur, Rajasthan, India" });
  assert.deepEqual(parsePlaceMatch({ features: [{ geometry: { type: "Point", coordinates: [75.8, 26.9] }, properties: { name: "जयपुर", country: "India" } }] }), { coordinate: { lat: 26.9, lng: 75.8 }, label: "जयपुर, India" });
  for (const payload of [null, {}, { features: [null, { geometry: { type: "Point", coordinates: [0, 100] } }] }]) assert.equal(parsePlaceMatch(payload), null);
  assert.deepEqual(parseRoadRoute({ code: "Ok", routes: [{ distance: 100, geometry: { type: "LineString", coordinates: [[75.8, 26.9], [74.6, 26.4]] } }] }), { metres: 100, points: [{ lng: 75.8, lat: 26.9 }, { lng: 74.6, lat: 26.4 }] });
  for (const payload of [null, { code: "NoRoute" }, { code: "Ok", routes: [{ distance: -1, geometry: { type: "LineString", coordinates: [] } }] }]) assert.equal(parseRoadRoute(payload), null);
});
