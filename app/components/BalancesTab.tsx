"use client";

import { useEffect, useRef, useState } from "react";
import type { Member } from "@/lib/types";
import { formatPaise } from "@/lib/money";
import { Money } from "./ui";
import Icon from "./icons";
import { copyText } from "@/lib/clipboard";
import type { TabProps } from "./types";

export default function BalancesTab({ data, mutate, onToast }: TabProps) {
  const isAdmin = data.me?.role === "admin" || data.me?.id === data.trip.adminMemberId;
  const closed = data.trip.status === "closed";
  const people = data.ledger.people;
  const currency = data.trip.currency;
  const total = data.ledger.totalPaise;

  return (
    <div className="stack stagger">
      <div className="card">
        <p className="eyebrow">Live ledger</p>
        <h2 style={{ margin: "6px 0 2px" }}>Who is owed what</h2>
        <p className="tiny muted" style={{ marginBottom: 14 }}>
          Paid minus consumed, straight from the expense list. Positive means the group owes them.
        </p>
        {total === 0 ? (
          <p className="muted small">No expenses yet, so every balance is zero.</p>
        ) : (
          <div className="list">
            {people.map((person, index) => {
              const share = total === 0 ? 0 : Math.round((person.consumedPaise / total) * 100);
              return (
                <div key={person.memberId} className="item item-soft item-hover" style={{ alignItems: "center" }}>
                  <span className={`avatar alt-${index % 5}`} aria-hidden>
                    {person.name.slice(0, 1).toUpperCase()}
                  </span>
                  <div className="grow">
                    <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
                      <strong>{person.name}</strong>
                      {person.memberId === data.me?.id ? <span className="badge badge-accent">You</span> : null}
                      {person.role === "admin" ? <span className="badge">Admin</span> : null}
                      {person.leftDay ? <span className="badge badge-warn">Left {person.leftDay}</span> : null}
                      {!person.leftDay && person.joinedDay > data.trip.startDay ? (
                        <span className="badge">Joined {person.joinedDay}</span>
                      ) : null}
                    </div>
                    <p className="tiny muted">
                      paid {formatPaise(person.paidPaise, currency)} · consumed {formatPaise(person.consumedPaise, currency)} ·{" "}
                      {share}% of the trip
                    </p>
                  </div>
                  <div style={{ textAlign: "right" }}>
                    <Money
                      paise={person.netPaise}
                      currency={currency}
                      signed
                      className={`amount ${person.netPaise > 0 ? "pos" : person.netPaise < 0 ? "neg" : ""}`}
                    />
                    <p className="tiny muted">{person.netPaise > 0 ? "gets back" : person.netPaise < 0 ? "owes" : "settled"}</p>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <div className="card">
        <div className="row-between" style={{ marginBottom: 12 }}>
          <div>
            <p className="eyebrow">Membership</p>
            <h2 style={{ marginTop: 6 }}>People</h2>
            <p className="tiny muted">Join and leave dates decide who gets charged, day by day.</p>
          </div>
          <span className="code-pill">{data.trip.code}</span>
        </div>

        <div className="list">
          {data.members.map((member) => (
            <MemberRow
              key={member.id}
              member={member}
              isAdmin={Boolean(isAdmin)}
              closed={closed}
              isMe={member.id === data.me?.id}
              myPin={data.myPin}
              mutate={mutate}
              onToast={onToast}
            />
          ))}
        </div>

        <div className="divider" style={{ margin: "14px 0" }} />
        <button
          type="button"
          className="btn btn-sm"
          onClick={async () => {
            const ok = await copyText(`${window.location.origin}/t/${data.trip.code}`);
            onToast(ok ? "Invite link copied" : `Share code ${data.trip.code}`);
          }}
        >
          Copy invite link
        </button>
      </div>
    </div>
  );
}

function MemberRow({
  member,
  isAdmin,
  closed,
  isMe,
  myPin,
  mutate,
  onToast,
}: {
  member: Member;
  isAdmin: boolean;
  closed: boolean;
  isMe: boolean;
  myPin?: string | null;
  mutate: TabProps["mutate"];
  onToast: (message: string | null) => void;
}) {
  const [leftDay, setLeftDay] = useState(member.leftDay ?? "");
  const [upiId, setUpiId] = useState(member.upiId ?? "");
  const [name, setName] = useState(member.name);
  const [renaming, setRenaming] = useState(false);
  const [showPin, setShowPin] = useState(false);
  const [busy, setBusy] = useState(false);
  const [joinedTime, setJoinedTime] = useState<string | null>(null);
  const editVersion = useRef(member.version);
  const canEdit = isAdmin || isMe;

  // formatted on the client only: the server renders in UTC, the reader is not
  useEffect(() => {
    if (!member.joinedAt) return;
    setJoinedTime(
      new Date(member.joinedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
    );
  }, [member.joinedAt]);

  const patch = async (body: Record<string, unknown>, message: string, version = member.version) => {
    setBusy(true);
    const ok = await mutate(`/members/${member.id}`, {
      method: "PATCH",
      body: { ...body, version },
    });
    setBusy(false);
    if (ok) onToast(message);
    return ok;
  };

  return (
    <div className="member-card" style={closed ? { opacity: 0.85 } : undefined}>
      <div className="member-head">
        <div className="grow" style={{ minWidth: 0 }}>
          {renaming ? (
            <div className="row" style={{ gap: 6 }}>
              <input
                className="input"
                value={name}
                autoFocus
                aria-label={`New name for ${member.name}`}
                onChange={(event) => setName(event.target.value)}
                style={{ maxWidth: 190, padding: "7px 9px" }}
              />
              <button
                type="button"
                className="btn btn-sm btn-primary"
                disabled={busy || !name.trim()}
                onClick={async () => {
                  const ok = await patch({ name: name.trim() }, `Renamed to ${name.trim()}`, editVersion.current);
                  if (ok) setRenaming(false);
                }}
              >
                Save
              </button>
              <button
                type="button"
                className="btn btn-sm btn-ghost"
                onClick={() => {
                  setName(member.name);
                  setRenaming(false);
                }}
              >
                Cancel
              </button>
            </div>
          ) : (
            <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
              <strong>{member.name}</strong>
              {isMe ? <span className="badge badge-accent">You</span> : null}
              {member.role === "admin" ? <span className="badge">Admin</span> : null}
              {member.upiId ? <span className="badge badge-accent">UPI</span> : null}
            </div>
          )}
          <p className="tiny muted">
            Joined {member.joinedDay}
            {joinedTime ? ` at ${joinedTime}` : ""}
            {member.leftDay ? ` · left after ${member.leftDay}` : " · still on the trip"}
          </p>
        </div>
        {isAdmin && !closed && !isMe && !renaming ? (
          <div className="member-tools">
            <button
              type="button"
              className="btn btn-icon btn-ghost"
              aria-label={`Rename ${member.name}`}
              disabled={busy}
              onClick={() => { editVersion.current = member.version; setName(member.name); setRenaming(true); }}
            >
              <Icon name="pencil" size={14} />
            </button>
            <button
              type="button"
              className="btn btn-icon btn-ghost member-trash"
              aria-label={`Remove ${member.name}`}
              disabled={busy}
              onClick={async () => {
                if (!window.confirm(`Remove ${member.name} from this trip?`)) return;
                setBusy(true);
                const ok = await mutate(`/members/${member.id}`, { method: "DELETE", body: { version: member.version } });
                setBusy(false);
                onToast(ok ? `${member.name} removed` : null);
              }}
            >
              <Icon name="close" size={14} />
            </button>
          </div>
        ) : null}
      </div>

      {canEdit && !renaming ? (
        <div className="member-fields">
          <label className="member-field">
            <span>UPI ID</span>
            <input
              className="input upi-input"
              value={upiId}
              placeholder="name@bank"
              aria-label={`UPI ID for ${member.name}`}
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              onFocus={() => { editVersion.current = member.version; setUpiId(member.upiId ?? ""); }}
              onChange={(event) => setUpiId(event.target.value)}
              onBlur={async () => {
                const next = upiId.trim().toLowerCase();
                if (next === (member.upiId ?? "")) return;
                const ok = await patch(
                  { upiId: next || null },
                  next ? `${member.name} can now be paid by UPI` : `${member.name}'s UPI ID removed`, editVersion.current,
                );
                if (!ok) setUpiId(member.upiId ?? "");
              }}
            />
          </label>

          {!closed ? (
            <div className="member-field">
              <span>Last day</span>
              <input
                className="input"
                type="date"
                value={leftDay}
                aria-label={`Last day for ${member.name}`}
                onFocus={() => { editVersion.current = member.version; setLeftDay(member.leftDay ?? ""); }}
                onChange={(event) => setLeftDay(event.target.value)}
                onBlur={async () => {
                  if ((leftDay || "") === (member.leftDay ?? "")) return;
                  const ok = await patch(
                    { leftDay: leftDay || null },
                    leftDay ? `${member.name}'s last day is ${leftDay}` : `${member.name} is on the whole trip`, editVersion.current,
                  );
                  if (!ok) setLeftDay(member.leftDay ?? "");
                }}
              />
              {member.leftDay ? (
                <button
                  type="button"
                  className="btn btn-sm btn-ghost"
                  disabled={busy}
                  onClick={async () => {
                    setLeftDay("");
                    await patch({ leftDay: null }, `${member.name} is back on the trip`);
                  }}
                >
                  Rejoin
                </button>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}

      {isMe && myPin ? (
        <div className="pin-row">
          <span className="pin-label">Your PIN</span>
          <button
            type="button"
            className="btn btn-sm pin-value"
            aria-label={showPin ? "Hide your PIN" : "Show your PIN"}
            onClick={() => setShowPin((value) => !value)}
          >
            {showPin ? myPin : "••••"}
          </button>
          {showPin ? (
            <button
              type="button"
              className="btn btn-sm btn-ghost"
              onClick={async () => {
                await copyText(myPin);
                onToast("PIN copied");
              }}
            >
              <Icon name="copy" size={13} />
              Copy
            </button>
          ) : null}
        </div>
      ) : null}

    </div>
  );
}
