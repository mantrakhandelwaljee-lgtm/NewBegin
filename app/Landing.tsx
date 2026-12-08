"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { api } from "@/lib/client";
import { Field } from "./components/ui";
import ThemeToggle from "./components/ThemeToggle";
import Tilt from "./components/Tilt";
import Icon from "./components/icons";
import ScrollScene from "./components/ScrollScene";

interface TripSummary {
  code: string;
  name: string;
  origin: string;
  destination: string;
  startDay: string;
  endDay: string;
  status: "open" | "closed";
  currency: string;
  members: number;
}

function isoDay(offset: number): string {
  const now = new Date();
  now.setDate(now.getDate() + offset);
  return now.toISOString().slice(0, 10);
}

export default function Landing() {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [tripName, setTripName] = useState("Goa with the gang");
  const [origin, setOrigin] = useState("Bengaluru");
  const [destination, setDestination] = useState("Goa");
  const [startDay, setStartDay] = useState("");
  const [endDay, setEndDay] = useState("");
  const [adminName, setAdminName] = useState("");
  const [adminPin, setAdminPin] = useState("");
  const [joinPin, setJoinPin] = useState("");
  const [currency, setCurrency] = useState("INR");

  const [joinCode, setJoinCode] = useState("");
  const [joinName, setJoinName] = useState("");
  const [myTrips, setMyTrips] = useState<TripSummary[]>([]);

  useEffect(() => {
    setStartDay(isoDay(7));
    setEndDay(isoDay(12));
  }, []);

  useEffect(() => {
    api<{ trips: TripSummary[] }>("/api/trips")
      .then((result) => setMyTrips(result.trips ?? []))
      .catch(() => setMyTrips([]));
  }, []);

  async function createTrip(event: React.FormEvent) {
    event.preventDefault();
    setBusy("create");
    setError(null);
    try {
      const result = await api<{ code: string }>("/api/trips", {
        method: "POST",
        body: { name: tripName, origin, destination, startDay, endDay, adminName, adminPin, currency },
      });
      router.push(`/t/${result.code}`);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not create the trip");
      setBusy(null);
    }
  }

  async function joinTrip(event: React.FormEvent) {
    event.preventDefault();
    setBusy("join");
    setError(null);
    try {
      const code = joinCode.trim().toUpperCase();
      const result = await api<{ code: string }>(`/api/trips/${code}/join`, {
        method: "POST",
        body: { name: joinName, pin: joinPin },
      });
      router.push(`/t/${result.code}`);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not join that trip");
      setBusy(null);
    }
  }

  async function openDemo() {
    setBusy("demo");
    setError(null);
    try {
      const result = await api<{ code: string }>("/api/demo", { method: "POST" });
      router.push(`/t/${result.code}`);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not open the demo trip");
      setBusy(null);
    }
  }

  return (
    <>
      <ScrollScene />
      <main id="main-content" tabIndex={-1} className="wrap wrap-wide">
        <header className="row-between" style={{ marginBottom: 22 }}>
          <span className="wordmark">
            Trip<em>Split</em>
          </span>
          <div className="row" style={{ gap: 8 }}>
            <ThemeToggle />
          </div>
        </header>

        <section className="hero">
          <div className="hero-copy rise">
            <p className="hero-eyebrow">Group trips, honestly settled</p>
            <h1>
              <span className="reveal">
                <span>Multi-stop trips.</span>
              </span>
              <span className="reveal">
                <span className="title-accent">Honest money.</span>
              </span>
            </h1>
            <p className="hero-sub">
              Route the whole journey stop by stop, let people join and leave halfway, and close the trip
              with a settlement that balances to the paisa. No spreadsheets, no group-chat archaeology.
            </p>
            <div className="hero-actions">
              <a className="btn btn-primary" href="#start">
                <Icon name="plus" size={16} />
                Start a trip
              </a>
              <a className="btn" href="#join">
                Join with a code
                <Icon name="right" size={16} />
              </a>
            </div>
          </div>

          <aside className="hero-aside" aria-hidden>
            <div className="aside-card">
              <p className="eyebrow">How it works</p>
              <ol className="steps">
                <li className="step">
                  <span className="step-no">01</span>
                  <div>
                    <b>Plan the route</b>
                    <p>Any number of stops, a travel mode for every leg, times and notes.</p>
                  </div>
                </li>
                <li className="step">
                  <span className="step-no">02</span>
                  <div>
                    <b>Everyone joins</b>
                    <p>One link, one name. Late arrivals are only charged from their day onward.</p>
                  </div>
                </li>
                <li className="step">
                  <span className="step-no">03</span>
                  <div>
                    <b>Close and settle</b>
                    <p>Paid vs consumed, a category donut, and n − 1 transfers to make it square.</p>
                  </div>
                </li>
              </ol>
              <div className="aside-foot">
                <Icon name="spark" size={14} />
                Integer paise, end to end — no rounding drift
              </div>
            </div>
          </aside>
        </section>

        {myTrips.length > 0 ? (
          <section className="card rise" style={{ marginTop: 28 }}>
            <div className="row-between">
              <div>
                <p className="eyebrow">Continue</p>
                <h2 style={{ marginTop: 6 }}>Your trips</h2>
              </div>
              <span className="badge">
                {myTrips.length} {myTrips.length === 1 ? "trip" : "trips"}
              </span>
            </div>
            <div className="list" style={{ marginTop: 14 }}>
              {myTrips.map((trip) => (
                <Link key={trip.code} href={`/t/${trip.code}`} className="trip-row">
                  <span className={`tile ${trip.status === "open" ? "" : "other"}`} aria-hidden>
                    <Icon name="route" size={20} />
                  </span>
                  <div className="grow">
                    <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
                      <b style={{ fontFamily: "var(--font-display)", fontSize: 17, letterSpacing: "-0.02em" }}>
                        {trip.name}
                      </b>
                      <span className={`badge ${trip.status === "open" ? "badge-accent" : ""}`}>
                        {trip.status === "open" ? "Open" : "Closed"}
                      </span>
                    </div>
                    <p className="tiny muted">
                      {trip.origin} → {trip.destination} · {trip.startDay} → {trip.endDay} · {trip.members}{" "}
                      {trip.members === 1 ? "traveller" : "travellers"}
                    </p>
                  </div>
                  <Icon name="right" size={16} />
                </Link>
              ))}
            </div>
          </section>
        ) : null}

        {error ? (
          <div
            className="card"
            role="alert"
            style={{ marginTop: 18, borderColor: "color-mix(in srgb, var(--warn) 45%, transparent)" }}
          >
            <p className="small" style={{ color: "var(--warn)", fontWeight: 700 }}>
              {error}
            </p>
          </div>
        ) : null}

        <div className="grid-2 stagger" style={{ marginTop: 34 }}>
          <Tilt strength={9}>
            <section className="card card-3d" id="start" style={{ scrollMarginTop: 20 }}>
              <p className="eyebrow">New trip</p>
              <h2 style={{ margin: "8px 0 4px" }}>Start a trip</h2>
              <p className="small muted" style={{ marginBottom: 18 }}>
                You become the admin. Everything after this is one link.
              </p>
              <form className="stack" onSubmit={createTrip}>
                <Field label="Trip name" htmlFor="trip-name">
                  <input
                    id="trip-name"
                    className="input"
                    value={tripName}
                    onChange={(event) => setTripName(event.target.value)}
                    maxLength={60}
                    required
                  />
                </Field>
                <div className="row" style={{ gap: 10 }}>
                  <Field label="From" htmlFor="origin">
                    <div className="input-icon">
                      <Icon name="pin" size={15} />
                      <input
                        id="origin"
                        className="input"
                        value={origin}
                        onChange={(event) => setOrigin(event.target.value)}
                        required
                      />
                    </div>
                  </Field>
                  <Field label="To" htmlFor="destination">
                    <div className="input-icon">
                      <Icon name="pin" size={15} />
                      <input
                        id="destination"
                        className="input"
                        value={destination}
                        onChange={(event) => setDestination(event.target.value)}
                        required
                      />
                    </div>
                  </Field>
                </div>
                <div className="row" style={{ gap: 10 }}>
                  <Field label="Start" htmlFor="start-day">
                    <div className="input-icon">
                      <Icon name="calendar" size={15} />
                      <input
                        id="start-day"
                        className="input"
                        type="date"
                        value={startDay}
                        onChange={(event) => setStartDay(event.target.value)}
                        required
                      />
                    </div>
                  </Field>
                  <Field label="End" htmlFor="end-day">
                    <div className="input-icon">
                      <Icon name="calendar" size={15} />
                      <input
                        id="end-day"
                        className="input"
                        type="date"
                        value={endDay}
                        onChange={(event) => setEndDay(event.target.value)}
                        min={startDay}
                        required
                      />
                    </div>
                  </Field>
                </div>
                <Field label="Your name" htmlFor="admin-name">
                  <div className="input-icon">
                    <Icon name="users" size={15} />
                    <input
                      id="admin-name"
                      className="input"
                      value={adminName}
                      onChange={(event) => setAdminName(event.target.value)}
                      placeholder="Aman"
                      required
                    />
                  </div>
                </Field>
                <div className="row form-split" style={{ gap: 10 }}>
                  <Field label="Your PIN" htmlFor="admin-pin" hint="4 digits — your way back in.">
                    <input
                      id="admin-pin" aria-describedby="admin-pin-hint"
                      className="input"
                      inputMode="numeric"
                      pattern="[0-9]{4}"
                      maxLength={4}
                      value={adminPin}
                      onChange={(event) => setAdminPin(event.target.value.replace(/[^0-9]/g, "").slice(0, 4))}
                      placeholder="1234"
                      required
                    />
                  </Field>
                  <div>
                    <Field label="Currency" htmlFor="currency">
                      <select
                        id="currency"
                        className="select"
                        value={currency}
                        onChange={(event) => setCurrency(event.target.value)}
                      >
                        {["INR", "USD", "EUR", "GBP", "AED", "SGD"].map((code) => (
                          <option key={code} value={code}>
                            {code}
                          </option>
                        ))}
                      </select>
                    </Field>
                  </div>
                </div>
                <button className="btn btn-primary btn-block" type="submit" disabled={busy !== null}>
                  {busy === "create" ? "Creating…" : "Create trip"}
                </button>
              </form>

              <div className="demo-row">
                <p>
                  <strong style={{ color: "var(--ink)" }}>No time to type?</strong>
                  <br />
                  Open the Rajasthan worked example from the brief.
                </p>
                <button type="button" className="link-btn" onClick={openDemo} disabled={busy !== null}>
                  {busy === "demo" ? "Opening…" : "Try the demo trip"}
                  <Icon name="arrowUpRight" size={13} />
                </button>
              </div>
            </section>
          </Tilt>

          <Tilt strength={9}>
            <section className="card card-3d" id="join" style={{ scrollMarginTop: 20 }}>
              <p className="eyebrow">Invitation</p>
              <h2 style={{ margin: "8px 0 4px" }}>Join a trip</h2>
              <p className="small muted" style={{ marginBottom: 18 }}>
                Got a link or a code? You are in after one name — no signup, no email.
              </p>
              <form className="stack" onSubmit={joinTrip}>
                <Field label="Join code" htmlFor="join-code" hint="Six characters, from the link you were sent.">
                  <div className="input-icon">
                    <Icon name="route" size={15} />
                    <input
                      id="join-code" aria-describedby="join-code-hint"
                      className="input"
                      value={joinCode}
                      onChange={(event) => setJoinCode(event.target.value.toUpperCase())}
                      placeholder="RAJSTN"
                      maxLength={8}
                      style={{ letterSpacing: "0.2em", fontWeight: 800 }}
                      required
                    />
                  </div>
                </Field>
                <Field label="Your name" htmlFor="join-name">
                  <div className="input-icon">
                    <Icon name="users" size={15} />
                    <input
                      id="join-name"
                      className="input"
                      value={joinName}
                      onChange={(event) => setJoinName(event.target.value)}
                      placeholder="Neha"
                      required
                    />
                  </div>
                </Field>
                <Field label="Your PIN" htmlFor="join-pin" hint="4 digits. Already on this trip? The same PIN lets you back in.">
                  <input
                    id="join-pin" aria-describedby="join-pin-hint"
                    className="input"
                    inputMode="numeric"
                    pattern="[0-9]{4}"
                    maxLength={4}
                    value={joinPin}
                    onChange={(event) => setJoinPin(event.target.value.replace(/[^0-9]/g, "").slice(0, 4))}
                    placeholder="1234"
                    required
                  />
                </Field>
                <button className="btn btn-block" type="submit" disabled={busy !== null}>
                  {busy === "join" ? "Joining…" : "Join trip"}
                </button>
              </form>
              <div className="card-foot">
                <div className="divider" style={{ margin: "18px 0" }} />
                <p className="tiny muted">
                  Joining records today&apos;s date. You are only charged for expenses from today onwards — the
                  admin can still add you to something earlier.
                </p>
              </div>
            </section>
          </Tilt>
        </div>

        <p className="footer-note">
          Every rupee is integer paise, computed by deterministic code, then dressed up as currency.
          {" · "}<a href="https://github.com/mantrakhandelwaljee-lgtm/TripSplit" target="_blank" rel="noopener noreferrer">Source code</a>
        </p>
      </main>
    </>
  );
}
