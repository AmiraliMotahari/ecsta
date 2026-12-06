/** Stable sorting over aggregated pairs. */
import type { CustomerShopRecord } from "./types";

export type NumericSortKey = "totalCardFrequency" | "shopFrequency" | "numberOfShops";
export type SortDirection = "asc" | "desc";
export interface SortState {
  key: NumericSortKey;
  direction: SortDirection;
}

/** Default: totalCardFrequency desc, shopFrequency desc, stable ties. */
export const DEFAULT_SORT: SortState | null = null;

export function sortPairs(
  pairs: readonly CustomerShopRecord[],
  sort: SortState | null,
): CustomerShopRecord[] {
  if (!sort) return [...pairs]; // caller supplies already-default-ordered pairs
  const { key, direction } = sort;
  const sign = direction === "asc" ? 1 : -1;
  return pairs
    .map((p, i) => ({ p, i }))
    .sort((a, b) => sign * (a.p[key] - b.p[key]) || a.i - b.i)
    .map((x) => x.p);
}
