"use client";

import { useEffect, useRef, useState } from "react";
import { CATEGORIES, type ExpenseWithLinks } from "@/lib/types";
import { formatPaise } from "@/lib/money";
import { photoUrl } from "@/lib/photo-url";
import ExpenseSheet from "./ExpenseSheet";
import Icon from "./icons";
import { PhotoImage } from "./PhotoField";
import { Empty, Field, Sheet } from "./ui";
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
  const normalizedQuery = query.trim().toLocaleLowerCase();
  const rows = allRows
    .filter(
      (row) =>
        (categoryFilter === "all" || row.category === categoryFilter) &&
        `${row.title} ${row.paidByName} ${row.participants.map((person) => person.name).join(" ")}`
          .toLocaleLowerCase()
          .includes(normalizedQuery),
    )
    .sort((a, b) => (a.occurredOn < b.occurredOn ? 1 : -1));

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
              <input
                id="expense-search"
                className="input"
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Title, payer or participant"
              />
            </Field>
            <Field label="Category" htmlFor="expense-category-filter">
              <select
                id="expense-category-filter"
                className="input"
                value={categoryFilter}
                onChange={(event) => setCategoryFilter(event.target.value)}
              >
                <option value="all">All categories</option>
                {CATEGORIES.map((category) => (
                  <option key={category.id} value={category.id}>
                    {category.label}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          <p className="tiny muted" role="status">
            {rows.length} of {allRows.length} expenses ·{" "}
            {formatPaise(rows.reduce((sum, row) => sum + row.totalPaise, 0), currency)} shown
          </p>
        </div>
      ) : null}

      {allRows.length > 0 && rows.length === 0 ? (
        <div className="card">
          <p>No matching expenses.</p>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => {
              setQuery("");
              setCategoryFilter("all");
            }}
          >
            Clear filters
          </button>
        </div>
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
            const readOnly = closed && !receipt;

            const content = (
              <>
                {receipt ? (
                  <PhotoImage src={receipt} alt="Receipt attached" className="receipt-thumbnail" />
                ) : (
                  <span className={`tile ${row.category}`} aria-hidden>
                    <Icon name={category?.icon ?? "box"} size={20} />
                  </span>
                )}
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
              </>
            );

            if (readOnly) {
              return (
                <div key={row.id} className="item">
                  {content}
                </div>
              );
            }

            return (
              <button
                key={row.id}
                type="button"
                className={`item item-hover ${pulseId === row.id ? "pulse" : ""}`}
                style={{ textAlign: "left", cursor: "pointer", width: "100%" }}
                onClick={() => setEditing(expense ?? null)}
              >
                {content}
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
          <PhotoImage
            src={editingReceipt}
            alt={`Receipt for ${editing.title}`}
            className="photo-edit-preview receipt-preview"
          />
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
