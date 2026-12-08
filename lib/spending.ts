import { addDays, daysBetween } from "./dates";
import type { Day } from "./types";
/** Bounded daily chart window: includes zero days and expenses outside planned dates. */
export function spendingWindow(totals: { day: Day; paise: number }[], start: Day, end: Day, requestedPage = 0, pageSize = 14) {
  const days = totals.map((row) => row.day).sort();
  const from = days[0] && days[0] < start ? days[0] : start;
  const to = days.at(-1) && days.at(-1)! > end ? days.at(-1)! : end;
  const count = Math.max(1, daysBetween(from, to) + 1);
  const size = Math.max(1, Math.min(31, Math.floor(pageSize)));
  const pages = Math.ceil(count / size);
  const page = Math.max(0, Math.min(pages - 1, Math.floor(requestedPage)));
  const byDay = new Map(totals.map((row) => [row.day, row.paise]));
  const rows = Array.from({ length: Math.min(size, count - page * size) }, (_, index) => {
    const day = addDays(from, page * size + index);
    return { day, paise: byDay.get(day) ?? 0 };
  });
  return { rows, page, pages, count };
}
