import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { upiLink } from "../lib/upi";

describe("upi links", () => {
  it("carries the payee, the amount and the note", () => {
    const link = upiLink({ vpa: "aman@okhdfc", name: "Aman", amountPaise: 130_050, note: "Rajasthan Trip" });
    const url = new URL(link.replace("upi://pay?", "https://upi/pay?"));
    assert.equal(url.searchParams.get("pa"), "aman@okhdfc");
    assert.equal(url.searchParams.get("pn"), "Aman");
    assert.equal(url.searchParams.get("am"), "1300.50");
    assert.equal(url.searchParams.get("cu"), "INR");
    assert.equal(url.searchParams.get("tn"), "Rajasthan Trip");
    assert.match(link, /^upi:\/\/pay\?/);
  });

  it("omits the amount for an open request", () => {
    const link = upiLink({ vpa: "riya@ybl", name: "Riya" });
    assert.equal(link.includes("am="), false);
    assert.match(link, /pa=riya%40ybl/);
  });

  it("escapes names with %20, never the + that breaks UPI apps", () => {
    const link = upiLink({ vpa: "a@b", name: "A & B", amountPaise: 100, note: "Rajasthan Trip" });
    assert.equal(link.includes("+"), false, "a + in a UPI intent makes apps fail");
    assert.match(link, /pn=A%20%26%20B/);
    assert.match(link, /tn=Rajasthan%20Trip/);
  });

  it("carries a transaction reference and caps the note", () => {
    const link = upiLink({ vpa: "a@b", name: "A", note: "x".repeat(80), ref: "TS1" });
    assert.match(link, /tr=TS1/);
    const note = new URL(link.replace("upi://pay?", "https://upi/pay?")).searchParams.get("tn") ?? "";
    assert.equal(note.length, 45);
  });
});
