"use client";

import { useEffect, useMemo, useState } from "react";
import { CATEGORIES, type Category, type ExpenseWithLinks, type Member, type SplitMode } from "@/lib/types";
import { activeOn, bySeniority, splitEqual, splitShares } from "@/lib/ledger";
import { formatPaise, paiseToInput, parsePaise } from "@/lib/money";
import { photoUrl } from "@/lib/photo-url";
import { Field, Sheet } from "./ui";
import Icon from "./icons";
import PhotoField from "./PhotoField";
import { isTripAdmin, type TabProps } from "./types";

function defaultDate(data: TabProps["data"]): string {
  const today = data.serverToday;
  if (today < data.trip.startDay) return data.trip.startDay;
  if (today > data.trip.endDay) return data.trip.endDay;
  return today;
}

function formatLocalDateTimeInput(instant: Date): string {
  const localDay = `${instant.getFullYear()}-${String(instant.getMonth() + 1).padStart(2, "0")}-${String(instant.getDate()).padStart(2, "0")}`;
  return `${localDay}T${String(instant.getHours()).padStart(2, "0")}:${String(instant.getMinutes()).padStart(2, "0")}:${String(instant.getSeconds()).padStart(2, "0")}.${String(instant.getMilliseconds()).padStart(3, "0")}`;
}

function initialSelection(expense: ExpenseWithLinks | null, members: Member[], day: string, at: string | null): Set<string> {
  const activeIds = members.filter((member) => activeOn(member, day, at)).map((member) => member.id);
  if (!expense) return new Set(activeIds);
  const includes = expense.participants.filter((row) => row.role === "include").map((row) => row.memberId);
  if (expense.audience === "explicit") return new Set(includes);
  return new Set([...activeIds, ...includes]);
}

function initialWeights(expense: ExpenseWithLinks | null, members: Member[], day: string, at: string | null): Record<string, number> {
  const map: Record<string, number> = {};
  if (expense?.splitMode === "shares") {
    for (const row of expense.participants) {
      if (row.role === "include") map[row.memberId] = row.weight;
    }
  } else {
    for (const member of members) map[member.id] = activeOn(member, day, at) ? 1 : 0;
  }
  return map;
}

function initialExactAmounts(expense: ExpenseWithLinks | null): Record<string, string> {
  const map: Record<string, string> = {};
  if (expense?.splitMode === "exact") {
    for (const row of expense.participants) {
      if (row.role === "include" && row.paise !== null) map[row.memberId] = paiseToInput(row.paise);
    }
  }
  return map;
}

/** Modal sheet for adding, editing, or deleting a trip expense. */
export default function ExpenseSheet({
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
  const isAdmin = isTripAdmin(data);
  const currency = data.trip.currency;
  const initialDay = expense?.occurredOn ?? defaultDate(data);

  const [amount, setAmount] = useState(expense ? paiseToInput(expense.totalPaise) : "");
  const [title, setTitle] = useState(expense?.title ?? "");
  const [category, setCategory] = useState<Category>(expense?.category ?? "food");
  const [occurredOn, setOccurredOn] = useState(initialDay);
  const [occurredTime, setOccurredTime] = useState(() => {
    if (!expense?.occurredAt) return "";
    const parsed = new Date(expense.occurredAt);
    return Number.isFinite(parsed.getTime()) ? formatLocalDateTimeInput(parsed) : "";
  });
  const [paidBy, setPaidBy] = useState(expense?.paidByMemberId ?? data.me?.id ?? members[0]?.id ?? "");
  const [splitMode, setSplitMode] = useState<SplitMode>(expense?.splitMode ?? "equal");
  const [isFixed, setIsFixed] = useState(expense?.isFixed ?? false);
  const [note, setNote] = useState(expense?.note ?? "");
  const [photo, setPhoto] = useState<string | null>();
  const [preparingPhoto, setPreparingPhoto] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (expense || occurredOn !== data.serverToday) return;
    setOccurredTime((current) => current || formatLocalDateTimeInput(new Date()));
  }, [expense, occurredOn, data.serverToday]);

  const timeValue = occurredTime ? new Date(occurredTime) : null;
  const occurredAt = timeValue && Number.isFinite(timeValue.getTime()) ? timeValue.toISOString() : null;

  const activeIds = useMemo(
    () => members.filter((member) => activeOn(member, occurredOn, occurredAt)).map((member) => member.id),
    [members, occurredOn, occurredAt],
  );

  const [selected, setSelected] = useState<Set<string>>(() =>
    initialSelection(expense, members, initialDay, expense?.occurredAt ?? null),
  );
  const [manualAudience, setManualAudience] = useState(
    Boolean(expense && (expense.audience === "explicit" || expense.participants.length)),
  );
  const [weights, setWeights] = useState<Record<string, number>>(() =>
    initialWeights(expense, members, initialDay, expense?.occurredAt ?? null),
  );
  const [exact, setExact] = useState<Record<string, string>>(() => initialExactAmounts(expense));

  useEffect(() => {
    if (manualAudience) return;
    const eligible = members.filter((member) => activeOn(member, occurredOn, occurredAt));
    setSelected(new Set(eligible.map((member) => member.id)));
    setWeights(
      Object.fromEntries(members.map((member) => [member.id, activeOn(member, occurredOn, occurredAt) ? 1 : 0])),
    );
  }, [members, occurredOn, occurredAt, manualAudience]);

  const bumpWeight = (memberId: string, delta: number) => {
    setManualAudience(true);
    setWeights((current) => ({
      ...current,
      [memberId]: Math.max(0, Math.min(99, (current[memberId] ?? 0) + delta)),
    }));
  };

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
            aria-invalid={Boolean(error)}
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

        <Field label="Category" group>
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
              id="expense-date"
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
          <Field label="Fixed cost?" htmlFor="expense-fixed" hint="Hotel, cab, tickets booked up front.">
            <button
              id="expense-fixed"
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

        <Field
          label="Date and time (optional)"
          htmlFor="expense-time"
          hint="Uses your device's time zone. Clear it to split by calendar day."
        >
          <input
            id="expense-time"
            className="input"
            type="datetime-local"
            step="0.001"
            value={occurredTime}
            onInput={(event) => setOccurredTime(event.currentTarget.value)}
          />
        </Field>

        <Field label="Who paid?" group>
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

        <Field label="How to split" group>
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
            group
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
            group
            hint={
              totalPaise === null
                ? "Enter the total first."
                : `Shares must add up to ${formatPaise(totalPaise, currency)} — currently ${formatPaise(exactSum, currency)}.`
            }
          >
            <div className="stack" style={{ gap: 8 }}>
              {members.map((member) => {
                const inputId = `exact-${member.id}`;
                return (
                  <div key={member.id} className="row" style={{ gap: 10 }}>
                    <label htmlFor={inputId} className="grow small">
                      {member.name}
                    </label>
                    <input
                      id={inputId}
                      className="input"
                      style={{ maxWidth: 140 }}
                      inputMode="decimal"
                      placeholder="0"
                      value={exact[member.id] ?? ""}
                      disabled={!isAdmin && !activeOn(member, occurredOn, occurredAt)}
                      onChange={(event) =>
                        setExact((current) => ({ ...current, [member.id]: event.target.value }))
                      }
                    />
                  </div>
                );
              })}
            </div>
            <div className="row" style={{ gap: 8, marginTop: 8 }}>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => {
                  if (!totalPaise) return;
                  const ids = members
                    .filter((member) => activeOn(member, occurredOn, occurredAt))
                    .map((member) => member.id);
                  if (!ids.length) {
                    setError("No travellers were active on this date. Enter exact amounts for the intended participants.");
                    return;
                  }
                  const parts = splitEqual(totalPaise, ids.length);
                  const next: Record<string, string> = {};
                  ids.forEach((id, index) => {
                    next[id] = paiseToInput(parts[index]);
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
            group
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

        <PhotoField
          id="expense-photo"
          label="Receipt image (optional)"
          value={photo}
          onChange={setPhoto}
          current={expense ? photoUrl(data.trip.code, "expenses", expense) : undefined}
          preparing={preparingPhoto}
          onPreparing={setPreparingPhoto}
          disabled={busy}
        />

        {error ? (
          <p className="small" role="alert" style={{ color: "var(--warn)" }}>
            {error}
          </p>
        ) : null}

        <div className="row-between">
          {expense ? (
            <button
              type="button"
              className="btn btn-danger btn-sm"
              disabled={busy}
              onClick={async () => {
                if (!window.confirm(`Delete “${expense.title}”?`)) return;
                setBusy(true);
                const ok = await mutate(`/expenses/${expense.id}`, {
                  method: "DELETE",
                  body: { version: expense.version },
                });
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

