export function localInput(iso, timeZone) {
  if (!iso) return '';
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    })
      .formatToParts(new Date(iso))
      .map((p) => [p.type, p.value]),
  );
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;
}
export function fromLocal(value, timeZone) {
  if (!value) return null;
  const intended = Date.parse(`${value}:00Z`);
  if (!Number.isFinite(intended)) throw new Error('Enter a valid date and time.');
  let candidate = intended;
  for (let i = 0; i < 4; i++) {
    const represented = Date.parse(
      `${localInput(new Date(candidate).toISOString(), timeZone)}:00Z`,
    );
    const delta = intended - represented;
    if (!delta) break;
    candidate += delta;
  }
  const iso = new Date(candidate).toISOString();
  if (localInput(iso, timeZone) !== value)
    throw new Error('This local time does not exist in the trip timezone. Choose another time.');
  return iso;
}
export function dateTime(value, timeZone, options = {}) {
  return value
    ? new Intl.DateTimeFormat('en-IN', {
        timeZone,
        day: 'numeric',
        month: 'short',
        hour: 'numeric',
        minute: '2-digit',
        ...options,
      }).format(new Date(value))
    : 'Not scheduled';
}
export function shortDate(value) {
  return new Intl.DateTimeFormat('en-IN', {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  }).format(new Date(`${value}T12:00:00Z`));
}
