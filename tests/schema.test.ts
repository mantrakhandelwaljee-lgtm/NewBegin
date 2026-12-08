import { it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";

it("the real Postgres schema accepts weighted splits, reruns safely, and denies browser roles", async () => {
  const db = new PGlite();
  try {
    await db.exec("create role anon; create role authenticated; grant usage on schema public to anon, authenticated;");
    const schema = readFileSync(new URL("../db/schema.sql", import.meta.url), "utf8");
    await db.exec(schema);
    await db.exec(schema);
    const trip = "00000000-0000-4000-8000-000000000001", person = "00000000-0000-4000-8000-000000000002", bill = "00000000-0000-4000-8000-000000000003";
    await db.query("insert into trips(id, code, name, origin, destination, start_day, end_day, admin_member_id) values($1,'ABCDEF','Test','Delhi','Goa','2026-12-01','2026-12-10',$2)", [trip, person]);
    await db.query("insert into trip_members(id, trip_id, name, joined_day) values($1,$2,'Aman','2026-12-01')", [person, trip]);
    await db.query("insert into expenses(id,trip_id,title,category,total_paise,occurred_on,paid_by_member_id,split_mode) values($1,$2,'Hotel','stay',101,'2026-12-01',$3,'shares')", [bill, trip, person]);
    const legacy = await db.query<{ occurred_at: string | null }>("select occurred_at from expenses where id=$1", [bill]);
    assert.equal(legacy.rows[0].occurred_at, null);
    await db.query("update expenses set occurred_at = $1 where id = $2", ["2026-12-01T06:30:00Z", bill]);
    const timed = await db.query<{ occurred_at: Date }>("select occurred_at from expenses where id=$1", [bill]);
    assert.equal(new Date(timed.rows[0].occurred_at).toISOString(), "2026-12-01T06:30:00.000Z");
    await db.query("insert into expense_participants(id,expense_id,member_id,weight) values('00000000-0000-4000-8000-000000000004',$1,$2,2)", [bill, person]);
    const imageBytes = new Uint8Array([255, 216, 255, 217]);
    await db.query("update expenses set photo = $1 where id = $2", [imageBytes, bill]);
    const saved = await db.query<{ photo: Uint8Array }>("select photo from expenses where id = $1", [bill]);
    assert.deepEqual(saved.rows[0].photo, imageBytes);
    await assert.rejects(db.query("update expenses set photo = $1 where id = $2", [new Uint8Array(900001), bill]), /check constraint/);
    const flags = await db.query<{ relrowsecurity: boolean }>("select relrowsecurity from pg_class where relname in ('trips','trip_members','stops','expenses','expense_participants','activity') and relnamespace='public'::regnamespace");
    assert.equal(flags.rows.length, 6);
    assert.ok(flags.rows.every((row) => row.relrowsecurity));
    for (const role of ["anon", "authenticated"]) {
      // Even an accidental SELECT grant cannot expose the rows through the Data API.
      await db.exec(`grant select on all tables in schema public to ${role}; set role ${role};`);
      for (const table of ["trips", "trip_members", "stops", "expenses", "expense_participants", "activity"]) {
        assert.equal((await db.query(`select * from ${table}`)).rows.length, 0, `${role}.${table}`);
      }
      await assert.rejects(db.query("insert into activity(id,trip_id,actor_name,kind,summary) values('00000000-0000-4000-8000-000000000005',$1,'Attacker','trip','fake')", [trip]), /permission denied/);
      await db.exec("reset role");
    }
    await db.exec("create role tripsplit_app;");
    const runtimeAccess = readFileSync(new URL("../db/runtime-access.sql", import.meta.url), "utf8");
    await db.exec(runtimeAccess);
    await db.exec(runtimeAccess);
    await db.exec("set role tripsplit_app");
    assert.equal((await db.query("select * from trips")).rows.length, 1);
    await assert.rejects(db.query("truncate trips cascade"), /permission denied/);
    await db.exec("reset role; set role anon");
    assert.equal((await db.query("select * from trips")).rows.length, 0);
    await db.exec("reset role");
  } finally { await db.close(); }
});
