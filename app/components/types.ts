import type { ViewerSnapshot } from "@/lib/types";

export interface TabProps {
  data: ViewerSnapshot;
  mutate: (
    path: string,
    options: { method: "POST" | "PATCH" | "PUT" | "DELETE"; body?: unknown },
  ) => Promise<boolean>;
  onToast: (message: string | null) => void;
}

/** True when the signed-in traveller is the trip's administrator. */
export function isTripAdmin(data: ViewerSnapshot): boolean {
  return Boolean(data.me?.role === "admin" || (data.me && data.me.id === data.trip.adminMemberId));
}

/** Extracts up to two uppercase initials for compact avatar badges. */
export function memberInitials(name: string): string {
  return name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
}
