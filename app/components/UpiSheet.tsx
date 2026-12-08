"use client";

import { useState } from "react";
import { formatPaise, paiseToInput, parsePaise } from "@/lib/money";
import { upiLink } from "@/lib/upi";
import { copyText } from "@/lib/clipboard";
import { Field, Sheet } from "./ui";
import Icon from "./icons";

/** Modal sheet for preparing a UPI payment handoff link or copying the payee's VPA. */
export default function UpiSheet({
  member,
  paise,
  currency,
  tripName,
  onClose,
  onToast,
}: {
  member: { id: string; name: string; upiId: string | null };
  paise: number;
  currency: string;
  tripName: string;
  onClose: () => void;
  onToast: (message: string | null) => void;
}) {
  const [amount, setAmount] = useState(paiseToInput(paise));
  const [error, setError] = useState<string | null>(null);

  let paiseNow = 0;
  try {
    paiseNow = parsePaise(amount);
  } catch {
    paiseNow = 0;
  }

  const link = upiLink({
    vpa: member.upiId ?? "",
    name: member.name,
    amountPaise: paiseNow,
    note: tripName,
  });

  return (
    <Sheet open title={`Pay ${member.name}`} onClose={onClose}>
      <div className="stack">
        <div className="card upi-card">
          <p className="eyebrow">UPI ID</p>
          <p className="mono" style={{ margin: "4px 0 0", fontWeight: 700 }}>
            {member.upiId}
          </p>
          <p className="tiny muted" style={{ marginTop: 6 }}>
            The amount is filled in for you — change it before you open the app if you are paying something else.
          </p>
        </div>

        <Field label="Amount" htmlFor="upi-amount" hint="Edit this to pay a custom amount.">
          <input
            id="upi-amount"
            className="input input-money"
            inputMode="decimal"
            value={amount}
            aria-invalid={Boolean(error)}
            onChange={(event) => {
              setAmount(event.target.value);
              setError(null);
            }}
            onBlur={() => {
              if (!amount.trim()) return;
              try {
                parsePaise(amount);
              } catch {
                setError("That is not an amount");
              }
            }}
          />
        </Field>

        {error ? (
          <p className="small" role="alert" style={{ color: "var(--warn)" }}>
            {error}
          </p>
        ) : null}

        <a className="btn btn-primary btn-block" href={link} onClick={() => onToast("Opening your UPI app…")}>
          <Icon name="arrowUpRight" size={15} />
          Open UPI app{paiseNow > 0 ? ` · ${formatPaise(paiseNow, currency)}` : ""}
        </a>
        <button
          type="button"
          className="btn btn-block"
          onClick={async () => {
            await copyText(member.upiId ?? "");
            onToast("UPI ID copied");
          }}
        >
          <Icon name="copy" size={14} />
          Copy UPI ID
        </button>
        <p className="tiny muted">
          On a laptop the UPI link has nothing to open — copy the ID and pay from your phone.
        </p>
      </div>
    </Sheet>
  );
}

