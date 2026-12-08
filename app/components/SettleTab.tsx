"use client";

import { photoUrl } from "@/lib/photo-url";

import { useEffect, useState } from "react";
import { CATEGORIES } from "@/lib/types";
import { formatPaise } from "@/lib/money";
import { spendingWindow } from "@/lib/spending";
import { toCsv } from "@/lib/csv";
import { copyText } from "@/lib/clipboard";
import { Confetti, CountUp, Money } from "./ui";
import Icon from "./icons";
import TripSettingsSheet from "./TripSettingsSheet";
import UpiSheet from "./UpiSheet";
import { isTripAdmin, type TabProps } from "./types";

function Bars({
  items,
  alt = false,
  currency = "INR",
}: {
  items: { label: string; paise: number }[];
  alt?: boolean;
  currency?: string;
}) {
  const max = Math.max(...items.map((item) => item.paise), 1);
  return (
    <div className="stack" style={{ gap: 8 }}>
      {items.map((item) => (
        <div className="bar-row" key={item.label}>
          <span className="truncate">{item.label}</span>
          <span className="bar-track" aria-hidden>
            <span
              className={`bar-fill ${alt ? "alt" : ""}`}
              style={{ width: `${item.paise === 0 ? 0 : Math.max(3, Math.round((item.paise / max) * 100))}%` }}
            />
          </span>
          <span className="money tiny" style={{ textAlign: "right" }}>
            {formatPaise(item.paise, currency)}
          </span>
        </div>
      ))}
    </div>
  );
}

function Donut({
  items,
  total,
  currency,
}: {
  items: { label: string; paise: number; colour: string }[];
  total: number;
  currency: string;
}) {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setReady(true), 120);
    return () => clearTimeout(timer);
  }, []);

  const radius = 52;
  const stroke = 16;
  const circumference = 2 * Math.PI * radius;
  let cursor = 0;
  const chartSummary = items
    .map((item) => `${item.label} ${Math.round((item.paise / Math.max(total, 1)) * 100)}%`)
    .join(", ");

  return (
    <div className="donut-wrap">
      <div className="donut">
        <svg viewBox="0 0 132 132" role="img" aria-label={`Spending by category: ${chartSummary}`}>
          <title>Spending by category: {chartSummary}</title>
          <circle cx="66" cy="66" r={radius} fill="none" stroke="var(--surface-2)" strokeWidth={stroke} />
          {items.map((item) => {
            const length = total > 0 ? (item.paise / total) * circumference : 0;
            const offset = cursor;
            cursor += length;
            return (
              <circle
                key={item.label}
                cx="66"
                cy="66"
                r={radius}
                fill="none"
                stroke={item.colour}
                strokeWidth={stroke}
                strokeDasharray={ready ? `${Math.max(length - 2.5, 0)} ${circumference}` : `0 ${circumference}`}
                strokeDashoffset={-offset}
              />
            );
          })}
        </svg>
        <div className="donut-centre">
          <b>{formatPaise(total, currency)}</b>
          <small>total</small>
        </div>
      </div>
      <div className="legend">
        {items.map((item) => (
          <div className="legend-row" key={item.label}>
            <span className="legend-dot" style={{ background: item.colour }} aria-hidden />
            <span>{item.label}</span>
            <b>{Math.round((item.paise / Math.max(total, 1)) * 100)}%</b>
          </div>
        ))}
      </div>
    </div>
  );
}

export default function SettleTab({ data, mutate, onToast }: TabProps) {
  const [spendPage, setSpendPage] = useState(0);
  const [payTarget, setPayTarget] = useState<{ memberId: string; paise: number } | null>(null);
  const memberById = new Map(data.members.map((member) => [member.id, member]));
  const payTargetMember = payTarget ? memberById.get(payTarget.memberId) : undefined;
  const [busy, setBusy] = useState(false);
  const [celebrate, setCelebrate] = useState(false);
  const [settings, setSettings] = useState(false);
  const ledger = data.ledger;
  const currency = data.trip.currency;
  const closed = data.trip.status === "closed";
  const receipts = new Map(data.expenses.map((expense) => [expense.id, photoUrl(data.trip.code, "expenses", expense)]));
  const isAdmin = isTripAdmin(data);

  const daily = spendingWindow(ledger.dayTotals, data.trip.startDay, data.trip.endDay, spendPage);
  const dayItems = daily.rows.map((row) => ({
    label: row.day.slice(5),
    paise: row.paise,
  }));

  /** Paste-ready for the group chat: the whole plan as text, not a screenshot. */
  async function copyPlan() {
    const lines = [
      `${data.trip.name} — ${formatPaise(ledger.totalPaise, currency)} across ${ledger.expenses.length} expenses`,
      "",
      ...ledger.settlement.map(
        (transfer) => `${transfer.fromName} → ${transfer.toName}: ${formatPaise(transfer.paise, currency)}`,
      ),
      "",
      `Settles in ${ledger.settlement.length} transfer${ledger.settlement.length === 1 ? "" : "s"}.`,
    ];
    const ok = await copyText(lines.join("\n"));
    onToast(ok ? "Settlement copied" : "Copy failed — select the text instead");
  }

  /** A free byproduct of already having the ledger: one tap, a spreadsheet the group can keep. */
  function exportCsv() {
    const header = ["date", "title", "category", "paid_by", `amount_${currency.toLowerCase()}`, "participants"];
    const rows = ledger.expenses.map((row) => [
      row.occurredOn,
      row.title,
      row.category,
      row.paidByName,
      (row.totalPaise / 100).toFixed(2),
      row.participants.map((person) => `${person.name} ${(person.paise / 100).toFixed(2)}`).join(" | "),
    ]);
    const csv = toCsv([header, ...rows]);
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `tripsplit-${data.trip.code}.csv`;
    link.click();
    URL.revokeObjectURL(url);
    onToast("Expenses exported as CSV");
  }

  return (
    <div className="stack stagger">
      <div className="card">
        <div className="row-between" style={{ alignItems: "flex-start", gap: 12 }}>
          <div>
            <p className="eyebrow">{closed ? "Trip closed" : "Live preview"}</p>
            <p className="amount grad-text" style={{ fontSize: 44, margin: "8px 0 2px", lineHeight: 1 }}>
              <CountUp paise={ledger.totalPaise} currency={currency} />
            </p>
            <p className="tiny muted">
              {ledger.expenses.length} expenses · {ledger.people.length} travellers ·{" "}
              {formatPaise(Math.round(ledger.totalPaise / Math.max(ledger.people.length, 1)), currency)} average
            </p>
          </div>
          {isAdmin ? (
            <div className="row" style={{ gap: 6, flexWrap: "wrap", justifyContent: "flex-end" }}>
              <button
                type="button"
                className="btn btn-sm btn-ghost"
                disabled={closed}
                onClick={() => setSettings(true)}
              >
                <Icon name="calendar" size={14} />
                Dates
              </button>
              <button
                type="button"
                className={closed ? "btn btn-sm" : "btn btn-sm btn-primary"}
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  const ok = await mutate("", {
                    method: "PATCH",
                    body: { status: closed ? "open" : "closed", version: data.trip.version },
                  });
                  setBusy(false);
                  if (ok) {
                    onToast(closed ? "Trip reopened for edits" : "Trip closed — the snapshot below is final");
                    if (!closed) setCelebrate(true);
                  }
                }}
              >
                {busy ? "Saving…" : closed ? "Reopen trip" : "Close the trip"}
              </button>
            </div>
          ) : null}
        </div>
        {payTarget && payTargetMember ? (
          <UpiSheet
            member={payTargetMember}
            paise={payTarget.paise}
            currency={currency}
            tripName={data.trip.name}
            onClose={() => setPayTarget(null)}
            onToast={onToast}
          />
        ) : null}

        {closed ? (
          <p className="tiny" style={{ marginTop: 10, color: "var(--warn)", fontWeight: 600 }}>
            Closed. Expenses and stops are locked; the admin can reopen if a bill turns up late.
          </p>
        ) : null}
      </div>

      <div className="card">
        <div className="row-between" style={{ margin: "6px 0 14px", alignItems: "flex-end" }}>
          <div>
            <p className="eyebrow">Settlement</p>
            <h2 style={{ marginTop: 6 }}>Who pays whom</h2>
          </div>
          <button type="button" className="btn btn-sm" onClick={copyPlan} disabled={ledger.settlement.length === 0}>
            <Icon name="copy" size={14} />
            Copy plan
          </button>
        </div>
        {ledger.settlement.length === 0 ? (
          <p className="muted small">Nothing to settle — everyone is square.</p>
        ) : (
          <div className="list">
            {ledger.settlement.map((transfer, index) => (
              <div key={`${transfer.fromMemberId}-${transfer.toMemberId}`} className="pay-card">
                <span className={`avatar alt-${index % 5}`} aria-hidden>
                  {transfer.fromName.slice(0, 1).toUpperCase()}
                </span>
                <div className="grow" style={{ minWidth: 0 }}>
                  <p className="small" style={{ fontWeight: 700 }}>
                    {transfer.fromName}
                    <span className="pay-arrow" aria-hidden>
                      <Icon name="right" size={13} />
                    </span>
                    {transfer.toName}
                  </p>
                  <p className="tiny muted">one transfer, settles both</p>
                </div>
                <div className="col pay-side">
                  <Money paise={transfer.paise} className="amount" currency={currency} />
                  {transfer.fromMemberId === data.me?.id ? (
                    memberById.get(transfer.toMemberId)?.upiId ? (
                      <button
                        type="button"
                        className="btn btn-sm btn-primary pay-upi"
                        onClick={() => setPayTarget({ memberId: transfer.toMemberId, paise: transfer.paise })}
                      >
                        <Icon name="arrowUpRight" size={13} />
                        Pay
                      </button>
                    ) : (
                      <span className="tiny muted">they have no UPI ID</span>
                    )
                  ) : null}
                </div>
              </div>
            ))}
          </div>
        )}
        <p className="tiny muted" style={{ marginTop: 12 }}>
          {ledger.settlementOptimal ? "Minimum proven: " : "Simplified plan (minimum not proven): "}
          {ledger.settlement.length} transfers. Upper bound:{" "}
          {Math.max(ledger.people.filter((person) => person.netPaise !== 0).length - 1, 0)}. Balances sum to{" "}
          {formatPaise(ledger.people.reduce((sum, person) => sum + person.netPaise, 0), currency)}.
        </p>
      </div>

      <div className="card">
        <p className="eyebrow">The two numbers</p>
        <h2 style={{ margin: "6px 0 4px" }}>Paid vs consumed</h2>
        <p className="tiny muted" style={{ marginBottom: 14 }}>
          The settlement is derived from exactly this difference.
        </p>
        <div className="list stagger">
          {ledger.people.map((person) => {
            const share = ledger.totalPaise > 0 ? Math.round((person.consumedPaise / ledger.totalPaise) * 100) : 0;
            return (
              <div key={person.memberId} className="col" style={{ gap: 5 }}>
                <div className="row-between" style={{ gap: 10 }}>
                  <span className="small" style={{ fontWeight: 700 }}>
                    {person.name}
                  </span>
                  <Money
                    paise={person.netPaise}
                    signed
                    currency={currency}
                    className={`amount ${person.netPaise >= 0 ? "pos" : "neg"}`}
                  />
                </div>
                <div className="bar-track" style={{ height: 6 }} aria-hidden>
                  <span
                    className="bar-fill"
                    style={{ width: `${person.consumedPaise === 0 ? 0 : Math.max(share, 2)}%` }}
                  />
                </div>
                <div className="row-between tiny muted">
                  <span>paid {formatPaise(person.paidPaise, currency)}</span>
                  <span>
                    ate {formatPaise(person.consumedPaise, currency)} · {share}%
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <div className="card">
        <p className="eyebrow">Where it went</p>
        <h2 style={{ margin: "6px 0 12px" }}>By category</h2>
        {ledger.categoryTotals.length ? (
          <Donut
            total={ledger.totalPaise}
            currency={currency}
            items={ledger.categoryTotals.map((row, index) => ({
              label: CATEGORIES.find((item) => item.id === row.category)?.label ?? row.category,
              paise: row.paise,
              colour: `var(--chart-${(index % 6) + 1})`,
            }))}
          />
        ) : (
          <p className="muted small">No expenses yet.</p>
        )}
      </div>

      <div className="card">
        <p className="eyebrow">When it went</p>
        <h2 style={{ margin: "6px 0 12px" }}>Day by day</h2>
        {ledger.expenses.length ? (
          <>
            <p className="tiny muted" style={{ marginBottom: 12 }}>
              {daily.rows[0]?.day} → {daily.rows.at(-1)?.day} · zero-spend days included
            </p>
            <Bars items={dayItems} alt currency={currency} />
            {daily.pages > 1 ? (
              <div className="row-between" style={{ marginTop: 14 }}>
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={daily.page === 0}
                  onClick={() => setSpendPage(daily.page - 1)}
                >
                  Earlier days
                </button>
                <span className="tiny muted">
                  {daily.page + 1} / {daily.pages}
                </span>
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={daily.page + 1 === daily.pages}
                  onClick={() => setSpendPage(daily.page + 1)}
                >
                  Later days
                </button>
              </div>
            ) : null}
          </>
        ) : (
          <p className="muted small">No expenses yet.</p>
        )}
      </div>

      <Confetti show={celebrate} onDone={() => setCelebrate(false)} />

      {settings ? (
        <TripSettingsSheet
          key="settings"
          data={data}
          mutate={mutate}
          onClose={() => setSettings(false)}
          onSaved={() => {
            setSettings(false);
            onToast("Trip updated");
          }}
        />
      ) : null}

      <div className="card">
        <div className="row-between" style={{ marginBottom: 8 }}>
          <h2 style={{ fontSize: 20 }}>Every expense</h2>
          <button type="button" className="btn btn-sm" onClick={exportCsv} disabled={ledger.expenses.length === 0}>
            <Icon name="download" size={14} />
            Export CSV
          </button>
        </div>
        <div className="stack" style={{ gap: 10 }}>
          {ledger.expenses.map((row) => (
            <div key={row.id} className="col">
              <div className="row-between">
                <span className="small" style={{ fontWeight: 600 }}>
                  {row.title}
                </span>
                <span className="money small">{formatPaise(row.totalPaise, currency)}</span>
              </div>
              <p className="tiny muted">
                {row.occurredOn} · {row.paidByName} paid · {row.participants.map((person) => person.name).join(", ")}
              </p>
              {receipts.get(row.id) ? (
                <a
                  href={receipts.get(row.id)}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={`View receipt for ${row.title} (opens in a new tab)`}
                  className="receipt-link"
                >
                  View receipt
                </a>
              ) : null}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
