/** Stable sorting over aggregated pairs. */
import type { CustomerShopRecord } from "./types";

export type NumericSortKey = "totalCardFrequency" | "shopFrequency" | "numberOfShops";
export type SortDirection = "asc" | "desc";
export interface SortState {
  key: NumericSortKey;
  direction: SortDirection;
}

/** Generic column sort; `key: null` (or no sort) -> default order handled by caller. */
export interface ColumnSort {
  key: string;
  direction: SortDirection;
}

/** Stable sort over any list by numeric key; non-numeric/NaN treated as 0; input not mutated. */
export function sortStableNumeric<T>(items: readonly T[], key: string, direction: SortDirection): T[] {
  const sign = direction === "asc" ? 1 : -1;
  const num = (v: unknown): number => {
    const n = Number(v);
    return Number.isFinite(n) ? n : 0;
  };
  return items
    .map((p, i) => ({ p, i }))
    .sort((a, b) => sign * (num((a.p as Record<string, unknown>)[key]) - num((b.p as Record<string, unknown>)[key])) || a.i - b.i)
    .map((x) => x.p);
}

/** Cycle for column sorting, matching table convention: desc -> asc -> null; key switch -> desc. */
export function toggleSortState(cur: ColumnSort | null, key: string): ColumnSort | null {
  if (cur?.key !== key) return { key, direction: "desc" };
  if (cur.direction === "desc") return { key, direction: "asc" };
  return null;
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
