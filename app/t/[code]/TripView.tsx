"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { api, ClientError } from "@/lib/client";
import type { ViewerSnapshot } from "@/lib/types";
import { Empty, Sheet, Toast } from "@/app/components/ui";
import QrCode from "@/app/components/QrCode";
import ThemeToggle from "@/app/components/ThemeToggle";
import RouteTab from "@/app/components/RouteTab";
import ExpensesTab from "@/app/components/ExpensesTab";
import BalancesTab from "@/app/components/BalancesTab";
import SettleTab from "@/app/components/SettleTab";
import { formatPaise } from "@/lib/money";
import Icon from "@/app/components/icons";
import { copyText, shareText } from "@/lib/clipboard";

type Tab = "route" | "expenses" | "balances" | "settle";

const TAB_ORDER: [Tab, string][] = [
  ["route", "Route"],
  ["expenses", "Expenses"],
  ["balances", "Balances"],
  ["settle", "Settle"],
];

function initials(name: string): string {
  return name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
}

export default function TripView({ code }: { code: string }) {
  const [data, setData] = useState<ViewerSnapshot | null>(null);
  const [missing, setMissing] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const requestNumber = useRef(0);
  const [tab, setTab] = useState<Tab>("route");
  const [toast, setToast] = useState<string | null>(null);
  const [showActivity, setShowActivity] = useState(false);
  const [showAccount, setShowAccount] = useState(false);
  const [showQr, setShowQr] = useState(false);
  const [tripUrl, setTripUrl] = useState("");
  const [switchName, setSwitchName] = useState("");
  const [switchPin, setSwitchPin] = useState("");
  const [switching, setSwitching] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [joinName, setJoinName] = useState("");
  const [joinPin, setJoinPin] = useState("");
  const [joining, setJoining] = useState(false);
  const [copied, setCopied] = useState(false);

  const load = useCallback(async () => {
    const request = ++requestNumber.current;
    try {
      const snapshot = await api<ViewerSnapshot>(`/api/trips/${code}`);
      if (request !== requestNumber.current) return;
      setData(snapshot);
      setMissing(false);
      setLoadError(false);
    } catch (caught) {
      if (request !== requestNumber.current) return;
      if (caught instanceof ClientError && caught.status === 404) setMissing(true);
      else setLoadError(true);
    }
  }, [code]);

  useEffect(() => {
    setTripUrl(`${window.location.origin}/t/${code}`);
  }, [code]);

  useEffect(() => {
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      if (!document.hidden) await load();
      if (!stopped) timer = setTimeout(poll, 2500);
    };
    poll();
    const onVisible = () => {
      if (!document.hidden) load();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      stopped = true;
      requestNumber.current++;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [load]);

  async function mutate(
    path: string,
    options: { method: "POST" | "PATCH" | "PUT" | "DELETE"; body?: unknown },
  ): Promise<boolean> {
    try {
      await api(`/api/trips/${code}${path}`, options);
      await load();
      return true;
    } catch (caught) {
      if (caught instanceof ClientError && caught.status === 409) {
        setToast(caught.message);
        await load();
        return false;
      }
      setToast(caught instanceof Error ? caught.message : "That did not save");
      return false;
    }
  }

  async function join(event: React.FormEvent) {
    event.preventDefault();
    setJoining(true);
    try {
      await api(`/api/trips/${code}/join`, { method: "POST", body: { name: joinName, pin: joinPin } });
      await load();
      setTab("route");
    } catch (caught) {
      setToast(caught instanceof Error ? caught.message : "Could not join");
    } finally {
      setJoining(false);
    }
  }

  if (missing) {
    return (
      <main id="main-content" tabIndex={-1} className="wrap">
        <div className="row-between" style={{ marginBottom: 22 }}>
          <Link href="/" className="wordmark" aria-label="TripSplit home">
            Trip<em>Split</em>
          </Link>
          <ThemeToggle compact />
        </div>
        <div className="card rise">
          <p className="eyebrow">404</p>
          <h2 style={{ margin: "8px 0 6px" }}>That trip does not exist</h2>
          <p className="muted small">Check the link, or start a fresh trip from the home page.</p>
          <div className="row" style={{ marginTop: 20, gap: 10, flexWrap: "wrap" }}>
            {/* a plain anchor, not a client-side link: this must work even if the router is wedged */}
            <a className="btn btn-primary" href="/">
              Back home
            </a>
            <Link className="btn btn-ghost" href="/">
              Start a trip
            </Link>
          </div>
        </div>
      </main>
    );
  }

  if (!data) {
    if (loadError) return (
      <main id="main-content" tabIndex={-1} className="wrap">
        <div className="card" role="alert">
          <h1>Could not load this trip</h1>
          <p className="muted">Check your connection and try again.</p>
          <button type="button" className="btn btn-primary" onClick={() => load()}>Try again</button>
        </div>
      </main>
    );
    return (
      <main id="main-content" tabIndex={-1} className="wrap">
        <div className="stack" style={{ marginTop: 34 }}>
          <div className="skeleton" style={{ width: "42%", height: 26 }} />
          <div className="skeleton" style={{ width: "72%" }} />
          <div className="skeleton" style={{ height: 104, borderRadius: 22 }} />
          <div className="skeleton" style={{ height: 104, borderRadius: 22 }} />
        </div>
      </main>
    );
  }

  if (!data.me) {
    return (
      <main id="main-content" tabIndex={-1} className="wrap">
        <div className="row-between" style={{ marginBottom: 26 }}>
          <span className="wordmark">
            Trip<em>Split</em>
          </span>
          <ThemeToggle compact />
        </div>

        <div className="card rise">
          <p className="eyebrow">You are invited</p>
          <h1 style={{ fontSize: 36, margin: "10px 0 8px" }}>{data.trip.name}</h1>
          <p className="muted small">
            {data.trip.origin} → {data.trip.destination}
          </p>
          <div className="row" style={{ gap: 8, marginTop: 12, flexWrap: "wrap" }}>
            <span className="badge">{data.trip.startDay}</span>
            <Icon name="right" size={13} />
            <span className="badge">{data.trip.endDay}</span>
          </div>

          <div className="row" style={{ marginTop: 18, gap: 0 }}>
            {data.members.slice(0, 6).map((member, index) => (
              <span
                key={member.id}
                className={`avatar alt-${index % 5}`}
                style={{ marginLeft: index === 0 ? 0 : -8, border: "2px solid var(--surface)" }}
                title={member.name}
                aria-hidden
              >
                {initials(member.name)}
              </span>
            ))}
            <span className="small muted" style={{ marginLeft: 10 }}>
              {data.members.length} {data.members.length === 1 ? "traveller" : "travellers"} already in
            </span>
          </div>

          <form className="stack" style={{ marginTop: 22 }} onSubmit={join}>
            <div className="field">
              <label className="label" htmlFor="join-name">
                Your name
              </label>
              <input
                id="join-name"
                className="input"
                value={joinName}
                onChange={(event) => setJoinName(event.target.value)}
                placeholder="How the group knows you"
                required
                autoFocus
              />
            </div>
            <div className="field">
              <label className="label" htmlFor="join-pin">
                Your PIN
              </label>
              <input
                id="join-pin"
                className="input"
                inputMode="numeric"
                pattern="[0-9]{4}"
                maxLength={4}
                value={joinPin}
                onChange={(event) => setJoinPin(event.target.value.replace(/[^0-9]/g, "").slice(0, 4))}
                placeholder="4 digits"
                required
              />
              <p className="tiny muted" style={{ marginTop: 6 }}>
                Already on this trip? Enter the same name and PIN and you are back in — no duplicate traveller.
              </p>
            </div>
            <button className="btn btn-primary btn-block" type="submit" disabled={joining}>
              {joining ? "Joining…" : "Join the trip"}
            </button>
          </form>
          <p className="tiny muted" style={{ marginTop: 14 }}>
            You join as of today. Expenses dated before today are not charged to you unless the admin adds you
            to them.
          </p>
        </div>
      <Toast message={toast} onDone={() => setToast(null)} />
      </main>
    );
  }

  const closed = data.trip.status === "closed";
  const spent = formatPaise(data.ledger.totalPaise, data.trip.currency);

  return (
    <div className="app">
      {loadError ? <div className="wrap" role="status">Could not refresh. Showing the last loaded trip; retrying automatically.</div> : null}
      {data.trip.isDemo ? (
        <div className="demo-bar">
          <div className="wrap demo-bar-inner">
            <span className="demo-pill">Demo trip</span>
            <span className="tiny demo-note">A sandbox copy — change anything you like.</span>
            <Link href="/" className="btn btn-sm btn-primary demo-cta">
              Create a real trip
              <Icon name="right" size={13} />
            </Link>
          </div>
        </div>
      ) : null}

      <header className="wrap" style={{ paddingBottom: 0 }}>
        <div className="row-between">
          <Link href="/" className="backlink">
            <Icon name="left" size={14} />
            TripSplit
          </Link>
          <div className="row" style={{ gap: 8 }}>
            <button
              type="button"
              className="btn btn-icon btn-ghost"
              aria-label="Your account"
              onClick={() => setShowAccount(true)}
            >
              <Icon name="users" size={16} />
            </button>
            <button
              type="button"
              className="btn btn-icon btn-ghost"
              aria-label="Trip activity"
              onClick={() => setShowActivity(true)}
            >
              <Icon name="route" size={16} />
            </button>
            <ThemeToggle compact />
            <button
              type="button"
              className="btn btn-sm"
              onClick={async () => {
                const result = await shareText(data.trip.name, window.location.href);
                setToast(
                  result === "shared" ? "Invite shared" : result === "copied" ? "Invite link copied" : "Use the address bar to share",
                );
              }}
            >
              <Icon name="copy" size={14} />
              Invite
            </button>
          </div>
        </div>

        <div className="trip-head">
          <div className="trip-title">
            <h1>{data.trip.name}</h1>
            <span className="code-pill">
              {data.trip.code}
              <button
                type="button"
                className={`code-copy ${copied ? "done" : ""}`}
                aria-label="Copy join code"
                title="Copy join code"
                onClick={async () => {
                  const ok = await copyText(data.trip.code);
                  setCopied(ok);
                  setToast(ok ? "Join code copied" : `Code is ${data.trip.code}`);
                  if (ok) setTimeout(() => setCopied(false), 1800);
                }}
              >
                <Icon name={copied ? "check" : "copy"} size={14} />
              </button>
            </span>
            <button
              type="button"
              className="btn btn-sm btn-ghost code-qr"
              aria-label="Show a QR code for this trip"
              title="Show QR code"
              onClick={() => setShowQr(true)}
            >
              <Icon name="qr" size={15} />
              QR
            </button>
            {closed ? <span className="badge badge-warn">Closed</span> : <span className="badge badge-accent">Open</span>}
          </div>
          <p className="trip-route">
            {data.stops.map((stop) => stop.name).join(" → ") || `${data.trip.origin} → ${data.trip.destination}`}
          </p>

          <div className="row" style={{ gap: 10 }}>
            <span className="avatar-stack" aria-hidden>
              {data.members.slice(0, 5).map((member, index) => (
                <span key={member.id} className={`avatar alt-${index % 5}`} title={member.name}>
                  {initials(member.name)}
                </span>
              ))}
            </span>
            <span className="tiny muted">
              {data.members.length} {data.members.length === 1 ? "traveller" : "travellers"}
              {closed ? "" : " · live"}
            </span>
          </div>
          <p className="tiny muted row" style={{ gap: 8, flexWrap: "wrap", marginTop: 2 }}>
            {closed ? null : <span className="live-dot" aria-hidden />}
            <span>{closed ? "Snapshot" : "Live"}</span>
            <span style={{ opacity: 0.5 }}>·</span>
            <span>
              {data.trip.startDay} → {data.trip.endDay}
            </span>
            <span style={{ opacity: 0.5 }}>·</span>
            <span>
              {data.members.length} {data.members.length === 1 ? "traveller" : "travellers"}
            </span>
            <span style={{ opacity: 0.5 }}>·</span>
            <span className="money" style={{ color: "var(--ink)" }}>
              {spent}
            </span>
          </p>
        </div>
      </header>

      <nav className="tabs" role="tablist" aria-label="Trip sections">
        <span
          className="tab-pill"
          aria-hidden
          style={{ transform: `translateX(${TAB_ORDER.findIndex(([id]) => id === tab) * 100}%)` }}
        />
        {TAB_ORDER.map(([id, label]) => (
          <button
            key={id}
            role="tab"
            id={`tab-${id}`}
            aria-controls="trip-panel"
            tabIndex={tab === id ? 0 : -1}
            type="button"
            className="tab"
            aria-selected={tab === id}
            onKeyDown={(event) => {
              const index = TAB_ORDER.findIndex(([item]) => item === id);
              let next = index;
              if (event.key === "ArrowRight") next = (index + 1) % TAB_ORDER.length;
              else if (event.key === "ArrowLeft") next = (index + TAB_ORDER.length - 1) % TAB_ORDER.length;
              else if (event.key === "Home") next = 0;
              else if (event.key === "End") next = TAB_ORDER.length - 1;
              else return;
              event.preventDefault();
              const nextTab = TAB_ORDER[next][0];
              setTab(nextTab);
              document.getElementById(`tab-${nextTab}`)?.focus();
            }}
            onClick={() => {
              setTab(id);
              window.scrollTo({ top: 0, behavior: "smooth" });
            }}
          >
            {label}
          </button>
        ))}
      </nav>

      <main id="main-content" tabIndex={-1} className="wrap" style={{ paddingTop: 0 }}>
        <div className="tab-panel" key={tab} id="trip-panel" role="tabpanel" aria-labelledby={`tab-${tab}`} tabIndex={0}>
          {tab === "route" ? <RouteTab data={data} mutate={mutate} onToast={setToast} /> : null}
          {tab === "expenses" ? <ExpensesTab data={data} mutate={mutate} onToast={setToast} /> : null}
          {tab === "balances" ? <BalancesTab data={data} mutate={mutate} onToast={setToast} /> : null}
          {tab === "settle" ? <SettleTab data={data} mutate={mutate} onToast={setToast} /> : null}
        </div>
      </main>

      {showQr ? (
        <Sheet open title="Scan to join" onClose={() => setShowQr(false)}>
          <div className="stack" style={{ alignItems: "center", textAlign: "center" }}>
            <QrCode value={tripUrl} />
            <p className="small" style={{ marginTop: 4 }}>
              Point a phone camera at this and the trip opens with the join screen.
            </p>
            <p className="tiny muted mono" style={{ wordBreak: "break-all" }}>
              {tripUrl}
            </p>
            <div className="row" style={{ gap: 8 }}>
              <button
                type="button"
                className="btn btn-primary"
                onClick={async () => {
                  const ok = await copyText(tripUrl);
                  setToast(ok ? "Invite link copied" : "Copy failed — select the link above");
                }}
              >
                <Icon name="copy" size={14} />
                Copy link
              </button>
              <button type="button" className="btn" onClick={() => setShowQr(false)}>
                Done
              </button>
            </div>
            <p className="tiny muted">
              Join code <strong>{data.trip.code}</strong> works without the link.
            </p>
          </div>
        </Sheet>
      ) : null}

      {showAccount ? (
        <Sheet open title="You" onClose={() => setShowAccount(false)}>
          <div className="stack">
            <p className="small">
              Signed in as <strong>{data.me?.name}</strong>
              {data.me?.role === "admin" ? " · admin" : ""}
            </p>

            <div className="card" style={{ padding: 14 }}>
              <p className="eyebrow">Switch user</p>
              <p className="tiny muted" style={{ margin: "6px 0 10px" }}>
                Someone else on this device? Enter their name and PIN — you leave this seat and take theirs.
              </p>
              <div className="stack" style={{ gap: 8 }}>
                <input
                  className="input"
                  placeholder="Their name"
                  aria-label="Name to switch to"
                  value={switchName}
                  onChange={(event) => setSwitchName(event.target.value)}
                />
                <input
                  className="input"
                  inputMode="numeric"
                  pattern="[0-9]{4}"
                  maxLength={4}
                  placeholder="Their 4-digit PIN"
                  aria-label="PIN to switch to"
                  value={switchPin}
                  onChange={(event) => setSwitchPin(event.target.value.replace(/[^0-9]/g, "").slice(0, 4))}
                />
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={switching || !switchName.trim() || switchPin.length !== 4}
                  onClick={async () => {
                    setSwitching(true);
                    try {
                      const result = await api<{ member: { name: string } }>(`/api/trips/${code}/join`, {
                        method: "POST",
                        body: { name: switchName.trim(), pin: switchPin },
                      });
                      setShowAccount(false);
                      setToast(`Now ${result.member.name}`);
                      await load();
                    } catch (caught) {
                      setToast(caught instanceof Error ? caught.message : "Could not switch");
                    } finally {
                      setSwitching(false);
                    }
                  }}
                >
                  {switching ? "Switching…" : "Switch user"}
                </button>
              </div>
            </div>

            <button
              type="button"
              className="btn btn-block"
              disabled={loggingOut}
              onClick={async () => {
                setLoggingOut(true);
                try {
                  await api("/api/session", { method: "DELETE" });
                  window.location.href = "/";
                } catch (caught) {
                  setToast(caught instanceof Error ? caught.message : "Could not log out. Try again.");
                  setLoggingOut(false);
                }
              }}
            >
              {loggingOut ? "Logging out…" : "Log out"}
            </button>
            <p className="tiny muted">
              Logging out forgets this browser&apos;s seat. Your name stays on the trip — come back with the same
              name and PIN.
            </p>
          </div>
        </Sheet>
      ) : null}

      {showActivity ? (
        <Sheet open title="Trip activity" onClose={() => setShowActivity(false)}>
          {(data.activity ?? []).length === 0 ? (
            <Empty icon="route" title="Nothing yet" body="Every edit, join and expense lands here." />
          ) : (
            <div className="stack activity-list">
              {(data.activity ?? []).map((row) => (
                <div key={row.id} className="activity-row">
                  <span className={`activity-dot kind-${row.kind}`} aria-hidden />
                  <div className="grow">
                    <p className="small" style={{ fontWeight: 650 }}>
                      {row.summary}
                    </p>
                    <p className="tiny muted">
                      {row.actorName} · {new Date(row.createdAt).toLocaleString([], { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Sheet>
      ) : null}

      <Toast message={toast} onDone={() => setToast(null)} />
    </div>
  );
}
