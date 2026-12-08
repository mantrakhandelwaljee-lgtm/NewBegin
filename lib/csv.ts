/** Quote commas/newlines and neutralize spreadsheet formulas in user-controlled fields. */
export function csvCell(value: unknown): string {
  const text = String(value ?? "");
  const safe = /^[\s\u0000-\u001f]*[=+@-]/.test(text) || /^[\t\r\n]/.test(text) ? `'${text}` : text;
  return `"${safe.replace(/"/g, '""')}"`;
}
export function toCsv(rows: unknown[][]): string { return '\uFEFF' + rows.map((row) => row.map(csvCell).join(',')).join('\r\n'); }
