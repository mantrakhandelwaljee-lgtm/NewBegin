"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { CATEGORIES, type Category, type ExpenseWithLinks, type SplitMode } from "@/lib/types";
import { activeOn, bySeniority, splitEqual, splitShares } from "@/lib/ledger";
import { formatPaise, parsePaise } from "@/lib/money";
import { Empty, Field, Sheet } from "./ui";
import PhotoField, { PhotoImage } from "./PhotoField";
import { photoUrl } from "@/lib/photo-url";
import Icon from "./icons";
import type { TabProps } from "./types";

export default function ExpensesTab({ data, mutate, onToast }: TabProps) {
  const [query, setQuery] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<ExpenseWithLinks | null>(null);
  const [pulseId, setPulseId] = useState<string | null>(null);
  const seen = useRef<Set<string> | null>(null);
  const closed = data.trip.status === "closed";
  const editingReceipt = editing ? photoUrl(data.trip.code, "expenses", editing) : undefined;

  // A new expense (added here or by someone else, seen on the next poll) flashes once.
  useEffect(() => {
    const ids = new Set(data.expenses.map((expense) => expense.id));
    if (seen.current) {
      const added = [...ids].find((id) => !seen.current!.has(id));
      seen.current = ids;
      if (added) {
        setPulseId(added);
        const timer = setTimeout(() => setPulseId(null), 1600);
        return () => clearTimeout(timer);
      }
      return;
    }
    seen.current = ids;
  }, [data.expenses]);
  const currency = data.trip.currency;
  const allRows = data.ledger.expenses;
  const expensesById = new Map(data.expenses.map((expense) => [expense.id, expense]));
  const rows = allRows.filter((row) => (categoryFilter === "all" || row.category === categoryFilter) && `${row.title} ${row.paidByName} ${row.participants.map((person) => person.name).join(" ")}`.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase())).sort((a, b) => (a.occurredOn < b.occurredOn ? 1 : -1));

  return (
    <div className="stack">
      <div className="card">
        <div className="row-between">
          <div>
            <p className="eyebrow">Trip spend so far</p>
            <p className="amount grad-text" style={{ fontSize: 38, marginTop: 6 }}>
              {formatPaise(data.ledger.totalPaise, currency)}
            </p>
            <p className="tiny muted">
              {allRows.length} expenses · {data.ledger.people.filter((person) => person.paidPaise > 0).length} people paid
            </p>
          </div>
          {!closed ? (
            <button type="button" className="btn btn-primary" onClick={() => setAdding(true)}>
              <Icon name="plus" size={15} />
              Add expense
            </button>
          ) : null}
        </div>
      </div>

      {allRows.length > 0 ? (
        <div className="card stack" style={{ gap: 12 }}>
          <div className="row" style={{ gap: 12, flexWrap: "wrap" }}>
            <Field label="Find an expense" htmlFor="expense-search">
              <input id="expense-search" className="input" type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Title, payer or participant" />
            </Field>
            <Field label="Category" htmlFor="expense-category-filter">
              <select id="expense-category-filter" className="input" value={categoryFilter} onChange={(event) => setCategoryFilter(event.target.value)}>
                <option value="all">All categories</option>
                {CATEGORIES.map((category) => <option key={category.id} value={category.id}>{category.label}</option>)}
              </select>
            </Field>
          </div>
          <p className="tiny muted" role="status">{rows.length} of {allRows.length} expenses · {formatPaise(rows.reduce((sum, row) => sum + row.totalPaise, 0), currency)} shown</p>
        </div>
      ) : null}
      {allRows.length > 0 && rows.length === 0 ? (
        <div className="card"><p>No matching expenses.</p><button type="button" className="btn btn-sm" onClick={() => { setQuery(""); setCategoryFilter("all"); }}>Clear filters</button></div>
      ) : rows.length === 0 ? (
        <Empty
          icon="ticket"
          title="No expenses yet"
          body="Add the first one: who paid, how much, and who was on the trip that day."
        />
      ) : (
        <div className="list stagger">
          {rows.map((row) => {
            const category = CATEGORIES.find((item) => item.id === row.category);
            const expense = expensesById.get(row.id);
            const receipt = expense && photoUrl(data.trip.code, "expenses", expense);
            return (
              <button
                key={row.id}
                type="button"
                className={`item item-hover ${pulseId === row.id ? "pulse" : ""}`}
                style={{ textAlign: "left", cursor: closed && !receipt ? "default" : "pointer", width: "100%" }}
                disabled={closed && !receipt}
                onClick={() => setEditing(expense ?? null)}
              >
                {receipt ? <PhotoImage src={receipt} alt="Receipt attached" className="receipt-thumbnail" /> : <span className={`tile ${row.category}`} aria-hidden>
                  <Icon name={category?.icon ?? "box"} size={20} />
                </span>}
                <div className="grow">
                  <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
                    <strong style={{ fontSize: 15.5 }}>{row.title}</strong>
                    {row.isFixed ? <span className="badge">Fixed</span> : null}
                    {row.splitMode === "exact" ? <span className="badge">Exact</span> : null}
                  </div>
                  <p className="tiny muted">
                    {row.paidByName} paid · {row.occurredOn} · split {row.participants.length}{" "}
                    {row.participants.length === 1 ? "way" : "ways"}
                  </p>
                </div>
                <span className="amount">{formatPaise(row.totalPaise, currency)}</span>
              </button>
            );
          })}
        </div>
      )}

      {!closed ? (
        <button type="button" className="fab" onClick={() => setAdding(true)} aria-label="Add an expense">
          <Icon name="plus" size={19} />
          Add expense
        </button>
      ) : null}

      {adding ? (
        <ExpenseSheet
          key="new"
          expense={null}
          data={data}
          mutate={mutate}
          onClose={() => setAdding(false)}
          onSaved={async () => {
            setAdding(false);
            onToast("Expense added");
          }}
          onToast={onToast}
        />
      ) : null}

      {editing && closed && editingReceipt ? (
        <Sheet open title={`Receipt for ${editing.title}`} onClose={() => setEditing(null)}>
          <PhotoImage src={editingReceipt} alt={`Receipt for ${editing.title}`} className="photo-edit-preview receipt-preview" />
        </Sheet>
      ) : editing && !closed ? (
        <ExpenseSheet
          key={editing.id}
          expense={editing}
          data={data}
          mutate={mutate}
          onClose={() => setEditing(null)}
          onSaved={async () => {
            setEditing(null);
            onToast("Expense updated");
          }}
          onToast={onToast}
        />
      ) : null}
    </div>
  );
}

function defaultDate(data: TabProps["data"]): string {
  const today = data.serverToday;
  if (today < data.trip.startDay) return data.trip.startDay;
  if (today > data.trip.endDay) return data.trip.endDay;
  return today;
}

function ExpenseSheet({
  expense,
  data,
  mutate,
  onClose,
  onSaved,
  onToast,
}: {
  expense: ExpenseWithLinks | null;
  data: TabProps["data"];
  mutate: TabProps["mutate"];
  onClose: () => void;
  onSaved: () => Promise<void>;
  onToast: (message: string | null) => void;
}) {
  const members = useMemo(() => [...data.members].sort(bySeniority), [data.members]);
  const isAdmin = data.me?.role === "admin" || data.me?.id === data.trip.adminMemberId;
  const currency = data.trip.currency;
  const [amount, setAmount] = useState(expense ? (expense.totalPaise / 100).toFixed(2).replace(/\.00$/, "") : "");
  const [title, setTitle] = useState(expense?.title ?? "");
  const [category, setCategory] = useState<Category>(expense?.category ?? "food");
  const [occurredOn, setOccurredOn] = useState(expense?.occurredOn ?? defaultDate(data));
  const [occurredTime, setOccurredTime] = useState("");
  const [paidBy, setPaidBy] = useState(expense?.paidByMemberId ?? data.me?.id ?? members[0]?.id ?? "");
  const [splitMode, setSplitMode] = useState<SplitMode>(expense?.splitMode ?? "equal");
  const [isFixed, setIsFixed] = useState(expense?.isFixed ?? false);
  const [note, setNote] = useState(expense?.note ?? "");
  const [photo, setPhoto] = useState<string | null>();
  const [preparingPhoto, setPreparingPhoto] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const instant = expense?.occurredAt ? new Date(expense.occurredAt) : !expense && occurredOn === data.serverToday ? new Date() : null;
    if (!instant || !Number.isFinite(instant.getTime())) return;
    const localDay = `${instant.getFullYear()}-${String(instant.getMonth() + 1).padStart(2, "0")}-${String(instant.getDate()).padStart(2, "0")}`;
    setOccurredTime(`${localDay}T${String(instant.getHours()).padStart(2, "0")}:${String(instant.getMinutes()).padStart(2, "0")}:${String(instant.getSeconds()).padStart(2, "0")}.${String(instant.getMilliseconds()).padStart(3, "0")}`);
  // Initialize only when the sheet opens.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const timeValue = occurredTime ? new Date(occurredTime) : null;
  const occurredAt = timeValue && Number.isFinite(timeValue.getTime()) ? timeValue.toISOString() : null;

  const activeIds = useMemo(
    () => members.filter((member) => activeOn(member, occurredOn, occurredAt)).map((member) => member.id),
    [members, occurredOn, occurredAt],
  );

  const initialSelected = useMemo(() => {
    if (!expense) return new Set(activeIds);
    const includes = expense.participants.filter((row) => row.role === "include").map((row) => row.memberId);
    if (expense.audience === "explicit") return new Set(includes);
    return new Set([...activeIds, ...includes]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const [selected, setSelected] = useState<Set<string>>(initialSelected);
  const [manualAudience, setManualAudience] = useState(Boolean(expense && (expense.audience === "explicit" || expense.participants.length)));
  const [weights, setWeights] = useState<Record<string, number>>(() => {
    const map: Record<string, number> = {};
    if (expense?.splitMode === "shares") {
      for (const row of expense.participants) {
        if (row.role === "include") map[row.memberId] = row.weight;
      }
    } else {
      for (const member of members) map[member.id] = activeOn(member, occurredOn, occurredAt) ? 1 : 0;
    }
    return map;
  });

  useEffect(() => {
    if (manualAudience) return;
    const eligible = members.filter((member) => activeOn(member, occurredOn, occurredAt));
    setSelected(new Set(eligible.map((member) => member.id)));
    setWeights(Object.fromEntries(members.map((member) => [member.id, activeOn(member, occurredOn, occurredAt) ? 1 : 0])));
  }, [members, occurredOn, occurredAt, manualAudience]);

  const bumpWeight = (memberId: string, delta: number) => {
    setManualAudience(true);
    setWeights((current) => ({
      ...current,
      [memberId]: Math.max(0, Math.min(99, (current[memberId] ?? 0) + delta)),
    }));
  };
  const [exact, setExact] = useState<Record<string, string>>(() => {
    const map: Record<string, string> = {};
    if (expense?.splitMode === "exact") {
      for (const row of expense.participants) {
        if (row.role === "include" && row.paise !== null) map[row.memberId] = (row.paise / 100).toFixed(2).replace(/\.00$/, "");
      }
    }
    return map;
  });

  const totalPaise = useMemo(() => {
    try {
      return parsePaise(amount);
    } catch {
      return null;
    }
  }, [amount]);

  const previewShares = useMemo(() => {
    if (!totalPaise) return [];
    if (splitMode === "equal") {
      if (selected.size === 0) return [];
      const ids = members.filter((member) => selected.has(member.id)).map((member) => member.id);
      if (!ids.length) return [];
      const parts = splitEqual(totalPaise, ids.length);
      return ids.map((id, index) => ({ id, paise: parts[index] }));
    }
    if (splitMode === "shares") {
      const ids = members.filter((member) => (weights[member.id] ?? 0) > 0).map((member) => member.id);
      if (!ids.length) return [];
      const parts = splitShares(totalPaise, ids.map((id) => weights[id]));
      return ids.map((id, index) => ({ id, paise: parts[index] }));
    }
    return [];
  }, [totalPaise, splitMode, selected, members, weights]);

  const exactSum = useMemo(() => {
    return Object.values(exact).reduce((sum, value) => {
      try {
        return sum + parsePaise(value);
      } catch {
        return sum;
      }
    }, 0);
  }, [exact]);

  function toggle(memberId: string) {
    setManualAudience(true);
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(memberId)) next.delete(memberId);
      else next.add(memberId);
      return next;
    });
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (preparingPhoto) return;
    setBusy(true);
    setError(null);

    const activeSet = new Set(activeIds);
    const extras = [...selected].filter((id) => !activeSet.has(id));
    const missing = activeIds.filter((id) => !selected.has(id));
    const audience = !isFixed && !manualAudience && missing.length === 0 ? "auto" : "explicit";

    const body = {
      title,
      category,
      amount,
      occurredOn,
      occurredAt,
      paidByMemberId: paidBy,
      splitMode,
      audience,
      participantIds: audience === "auto" ? extras : [...selected],
      exactAmounts: splitMode === "exact" ? exact : undefined,
      shareWeights: splitMode === "shares" ? weights : undefined,
      isFixed,
      note: note || null,
      photo,
      version: expense?.version,
    };

    const ok = expense
      ? await mutate(`/expenses/${expense.id}`, { method: "PATCH", body })
      : await mutate("/expenses", { method: "POST", body });
    setBusy(false);
    if (ok) await onSaved();
    else setError("That expense did not save. Check the amounts above.");
  }

  return (
    <Sheet open title={expense ? "Edit expense" : "Add an expense"} onClose={onClose}>
      <form className="stack" onSubmit={submit}>
        <Field label="Amount" htmlFor="expense-amount">
          <input
            id="expense-amount"
            className="input input-money"
            inputMode="decimal"
            value={amount}
            onChange={(event) => setAmount(event.target.value)}
            placeholder="₹0"
            required
          />
        </Field>

        <Field label="What was it for?" htmlFor="expense-title">
          <input
            id="expense-title"
            className="input"
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            placeholder="Dinner in Jaipur"
            required
          />
        </Field>

        <Field label="Category">
          <div className="chips">
            {CATEGORIES.map((item) => (
              <button
                key={item.id}
                type="button"
                className="chip chip-soft"
                aria-pressed={category === item.id}
                onClick={() => setCategory(item.id)}
              >
                <Icon name={item.icon} size={16} />
                {item.label}
              </button>
            ))}
          </div>
        </Field>

        <div className="row" style={{ gap: 10 }}>
          <Field label="Date" htmlFor="expense-date" hint="The calendar day in the trip timezone.">
            <input
              id="expense-date" aria-describedby="expense-date-hint"
              className="input"
              type="date"
              value={occurredOn}
              onInput={(event) => {
                const day = event.currentTarget.value;
                setOccurredOn(day);
                setOccurredTime("");
              }}
              required
            />
          </Field>
          <Field label="Fixed cost?" hint="Hotel, cab, tickets booked up front.">
            <button
              type="button"
              className="chip"
              aria-pressed={isFixed}
              onClick={() => setIsFixed((value) => !value)}
              style={{ marginTop: 2 }}
            >
              {isFixed ? "Yes, fixed" : "No"}
            </button>
          </Field>
        </div>

        <Field label="Date and time (optional)" htmlFor="expense-time" hint="Uses your device's time zone. Clear it to split by calendar day.">
          <input id="expense-time" aria-describedby="expense-time-hint" className="input" type="datetime-local" step="0.001" value={occurredTime} onInput={(event) => setOccurredTime(event.currentTarget.value)} />
        </Field>

        <Field label="Who paid?">
          <div className="chips">
            {members.map((member) => (
              <button
                key={member.id}
                type="button"
                className="chip"
                aria-pressed={paidBy === member.id}
                onClick={() => setPaidBy(member.id)}
              >
                {member.name}
                {member.id === data.me?.id ? <span className="sr-only"> (you)</span> : null}
              </button>
            ))}
          </div>
        </Field>

        <Field label="How to split">
          <div className="chip-soft chips">
            <button
              type="button"
              className="chip chip-soft"
              aria-pressed={splitMode === "equal"}
              onClick={() => setSplitMode("equal")}
            >
              Equal
            </button>
            <button
              type="button"
              className="chip chip-soft"
              aria-pressed={splitMode === "exact"}
              onClick={() => setSplitMode("exact")}
            >
              Exact amounts
            </button>
            <button
              type="button"
              className="chip chip-soft"
              aria-pressed={splitMode === "shares"}
              onClick={() => setSplitMode("shares")}
            >
              Shares
            </button>
          </div>
        </Field>

        {splitMode === "equal" ? (
          <Field
            label="Split between"
            hint="Eligible travellers are pre-selected. An admin can include someone outside their participation window."
          >
            <div className="chips">
              {members.map((member) => {
                const active = activeOn(member, occurredOn, occurredAt);
                const isSelected = selected.has(member.id);
                return (
                  <button
                    key={member.id}
                    type="button"
                    className="chip"
                    aria-pressed={isSelected}
                    onClick={() => toggle(member.id)}
                    disabled={!active && !isAdmin}
                    title={active ? undefined : `Joined ${member.joinedDay}`}
                    style={!active && !isSelected ? { opacity: 0.55 } : undefined}
                  >
                    {member.name}
                    {!active ? <span className="tiny" aria-hidden> · joined {member.joinedDay.slice(5)}</span> : null}
                  </button>
                );
              })}
            </div>
            {previewShares.length > 0 ? (
              <p className="tiny muted">
                {previewShares.some((share) => share.paise !== previewShares[0].paise)
                  ? `${formatPaise(Math.min(...previewShares.map((share) => share.paise)), currency)}–${formatPaise(Math.max(...previewShares.map((share) => share.paise)), currency)} per person · ${previewShares.length} travellers (remainder assigned by seniority)`
                  : `${formatPaise(previewShares[0].paise, currency)} each for ${previewShares.length}`}
              </p>
            ) : null}
            {[...selected].some((id) => !activeIds.includes(id)) ? (
              <p className="tiny" style={{ color: "var(--accent)", fontWeight: 600 }}>
                Admin override: includes someone outside their participation dates.
              </p>
            ) : null}
          </Field>
        ) : splitMode === "exact" ? (
          <Field
            label="Exact amounts"
            hint={
              totalPaise === null
                ? "Enter the total first."
                : `Shares must add up to ${formatPaise(totalPaise, currency)} — currently ${formatPaise(exactSum, currency)}.`
            }
          >
            <div className="stack" style={{ gap: 8 }}>
              {members.map((member) => (
                <div key={member.id} className="row" style={{ gap: 10 }}>
                  <span className="grow small">{member.name}</span>
                  <input
                    className="input"
                    style={{ maxWidth: 140 }}
                    inputMode="decimal"
                    placeholder="0"
                    value={exact[member.id] ?? ""}
                    aria-label={`Exact amount for ${member.name}`}
                    disabled={!isAdmin && !activeOn(member, occurredOn, occurredAt)}
                    onChange={(event) => setExact((current) => ({ ...current, [member.id]: event.target.value }))}
                  />
                </div>
              ))}
            </div>
            <div className="row" style={{ gap: 8, marginTop: 8 }}>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => {
                  if (!totalPaise) return;
                  const ids = members.filter((member) => activeOn(member, occurredOn, occurredAt)).map((member) => member.id);
                  if (!ids.length) { setError("No travellers were active on this date. Enter exact amounts for the intended participants."); return; }
                  const parts = splitEqual(totalPaise, ids.length);
                  const next: Record<string, string> = {};
                  ids.forEach((id, index) => {
                    next[id] = (parts[index] / 100).toFixed(2).replace(/\.00$/, "");
                  });
                  setExact(next);
                }}
              >
                Fill equally
              </button>
            </div>
          </Field>
        ) : null}

        {splitMode === "shares" ? (
          <Field
            label="Shares"
            hint="Weights, not money. 2 : 1 : 1 gives the first person twice the share of the others."
          >
            <div className="stack" style={{ gap: 6 }}>
              {members.map((member) => {
                const weight = weights[member.id] ?? 0;
                const share = previewShares.find((row) => row.id === member.id)?.paise ?? 0;
                return (
                  <div key={member.id} className="share-row">
                    <span className="small">{member.name}</span>
                    <div className="row" style={{ gap: 6, alignItems: "center" }}>
                      {share > 0 ? <span className="tiny muted">{formatPaise(share, currency)}</span> : null}
                      <button
                        type="button"
                        className="btn btn-icon btn-ghost"
                        aria-label={`Less share for ${member.name}`}
                        disabled={weight <= 0 || (!isAdmin && !activeOn(member, occurredOn, occurredAt))}
                        onClick={() => bumpWeight(member.id, -1)}
                      >
                        −
                      </button>
                      <span className="share-count" aria-label={`${member.name} weight`}>
                        {weight}
                      </span>
                      <button
                        type="button"
                        className="btn btn-icon btn-ghost"
                        aria-label={`More share for ${member.name}`}
                        disabled={!isAdmin && !activeOn(member, occurredOn, occurredAt)}
                        onClick={() => bumpWeight(member.id, 1)}
                      >
                        +
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
            <div className="row" style={{ gap: 8, marginTop: 8 }}>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => {
                  const next: Record<string, number> = {};
                  for (const member of members) next[member.id] = activeOn(member, occurredOn, occurredAt) ? 1 : 0;
                  setManualAudience(false);
                  setWeights(next);
                }}
              >
                All equal
              </button>
            </div>
          </Field>
        ) : null}

        <Field label="Note" htmlFor="expense-note">
          <input
            id="expense-note"
            className="input"
            value={note}
            onChange={(event) => setNote(event.target.value)}
            placeholder="Optional"
          />
        </Field>

        <PhotoField id="expense-photo" label="Receipt image (optional)" value={photo} onChange={setPhoto}
          current={expense ? photoUrl(data.trip.code, "expenses", expense) : undefined}
          preparing={preparingPhoto} onPreparing={setPreparingPhoto} disabled={busy} />

        {error ? <p className="small" style={{ color: "var(--warn)" }}>{error}</p> : null}

        <div className="row-between">
          {expense ? (
            <button
              type="button"
              className="btn btn-danger btn-sm"
              disabled={busy}
              onClick={async () => {
                if (!window.confirm(`Delete “${expense.title}”?`)) return;
                setBusy(true);
                const ok = await mutate(`/expenses/${expense.id}`, { method: "DELETE", body: { version: expense.version } });
                setBusy(false);
                if (ok) {
                  onToast("Expense deleted");
                  await onSaved();
                }
              }}
            >
              Delete
            </button>
          ) : (
            <span />
          )}
          <button type="submit" className="btn btn-primary" disabled={busy || preparingPhoto}>
            {busy ? "Saving…" : expense ? "Save expense" : "Add expense"}
          </button>
        </div>
      </form>
    </Sheet>
  );
}
