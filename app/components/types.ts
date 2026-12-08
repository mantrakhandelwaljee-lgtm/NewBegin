import type { ViewerSnapshot } from "@/lib/types";

export type Mutate = (
  path: string,
  options: { method: "POST" | "PATCH" | "PUT" | "DELETE"; body?: unknown },
) => Promise<boolean>;

export interface TabProps {
  data: ViewerSnapshot;
  mutate: Mutate;
  onToast: (message: string | null) => void;
}
