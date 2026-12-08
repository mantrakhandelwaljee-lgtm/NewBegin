export interface Payment { from: string; to: string; paise: number }

/** Bounded exact search; the feasible fallback always clears every balance. */
export function settlementPlan(net: Map<string, number>, budget = 250_000) {
  const entries = [...net].filter(([, value]) => value !== 0).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0);
  if (entries.some(([, value]) => !Number.isSafeInteger(value)) || entries.reduce((n, [, value]) => n + value, 0) !== 0) {
    throw new Error("Balances must be safe integers and sum to zero");
  }
  function direct(ids: string[]): Payment[] {
    const debtors = ids.filter((id) => net.get(id)! < 0).map((id) => ({ id, amount: -net.get(id)! }));
    const creditors = ids.filter((id) => net.get(id)! > 0).map((id) => ({ id, amount: net.get(id)! }));
    const payments: Payment[] = [];
    let i = 0, j = 0;
    while (i < debtors.length && j < creditors.length) {
      const paise = Math.min(debtors[i].amount, creditors[j].amount);
      payments.push({ from: debtors[i].id, to: creditors[j].id, paise });
      debtors[i].amount -= paise;
      creditors[j].amount -= paise;
      if (!debtors[i].amount) i++;
      if (!creditors[j].amount) j++;
    }
    return payments;
  }
  let best = direct(entries.map(([id]) => id));
  // Large groups keep a responsive, valid plan without risking stack exhaustion.
  if (entries.length > 24) return { payments: best, optimal: false };
  const values = entries.map(([, value]) => value);
  const path: Payment[] = [];
  let visited = 0, exhausted = false;
  function search(start: number) {
    if (++visited > budget) { exhausted = true; return; }
    while (start < values.length && values[start] === 0) start++;
    if (start === values.length) {
      if (path.length < best.length) best = path.map((row) => ({ ...row }));
      return;
    }
    const remaining = values.slice(start).filter(Boolean);
    const lower = Math.max(remaining.filter((v) => v > 0).length, remaining.filter((v) => v < 0).length);
    if (path.length + lower >= best.length) return;
    const seen = new Set<number>();
    for (let k = start + 1; k < values.length; k++) {
      if ((values[start] > 0) === (values[k] > 0) || values[k] === 0 || seen.has(values[k])) continue;
      seen.add(values[k]);
      const previous = values[k];
      path.push(values[start] < 0
        ? { from: entries[start][0], to: entries[k][0], paise: -values[start] }
        : { from: entries[k][0], to: entries[start][0], paise: values[start] });
      values[k] += values[start];
      search(start + 1);
      values[k] = previous;
      path.pop();
      if (previous + values[start] === 0 || exhausted) break;
    }
  }
  search(0);
  // Search may use intermediaries. Rebuild each zero-sum component as direct
  // debtor → creditor payments, so nobody must pay more than their net debt.
  const parent = new Map(entries.map(([id]) => [id, id]));
  function find(id: string): string {
    const p = parent.get(id)!;
    if (p !== id) parent.set(id, find(p));
    return parent.get(id)!;
  }
  for (const row of best) parent.set(find(row.from), find(row.to));
  const groups = new Map<string, string[]>();
  for (const [id] of entries) groups.set(find(id), [...(groups.get(find(id)) ?? []), id]);
  return { payments: [...groups.values()].flatMap(direct), optimal: !exhausted };
}
