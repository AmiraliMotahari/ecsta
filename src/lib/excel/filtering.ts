/** Framework-independent filtering over aggregated pairs. Global counts untouched. */
import { normalizeCardSearchQuery } from "./normalization";
import type { ActiveFilters, CustomerShopRecord } from "./types";

export interface FilterState {
  /** Normalized shop keys; OR logic. */
  shopKeys: readonly string[];
  /** Raw card search string; normalized inside. */
  cardQuery: string;
  /** Minimum total transactions per customer (full dataset); default 1 = off. */
  minTransactions?: number;
}

export const EMPTY_FILTERS: FilterState = { shopKeys: [], cardQuery: "", minTransactions: 1 };

/** Clamp to a positive integer threshold; invalid -> 1. */
export function normalizeMinTransactions(value: unknown): number {
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n)) return 1;
  return Math.max(1, Math.floor(n));
}

export function normalizedCardQuery(cardQuery: string): string {
  return normalizeCardSearchQuery(cardQuery);
}

export function isCardSearchActive(filters: FilterState): boolean {
  return normalizedCardQuery(filters.cardQuery).length > 0;
}

export function filterPairs(
  pairs: readonly CustomerShopRecord[],
  filters: FilterState,
): CustomerShopRecord[] {
  const shopSet = filters.shopKeys.length > 0 ? new Set(filters.shopKeys) : null;
  const cardNeedle = normalizedCardQuery(filters.cardQuery);
  const minTransactions = normalizeMinTransactions(filters.minTransactions ?? 1);

  return pairs.filter((p) => {
    if (p.totalCardFrequency < minTransactions) return false; // frequent-customer threshold, full-dataset total
    if (shopSet && !shopSet.has(p.shopKey)) return false; // OR within shops, AND with card
    if (cardNeedle && !p.cardNumber.includes(cardNeedle)) return false; // partial match
    return true;
  });
}

export interface FilteredInfo {
  matchingCombinations: number;
  matchingUniqueCustomers: number;
  activeShopFilters: number;
  cardSearchActive: boolean;
}

export function summarizeFiltered(filtered: readonly CustomerShopRecord[], filters: FilterState): FilteredInfo {
  const customers = new Set<string>();
  for (const p of filtered) customers.add(p.cardNumber);
  return {
    matchingCombinations: filtered.length,
    matchingUniqueCustomers: customers.size,
    activeShopFilters: filters.shopKeys.length,
    cardSearchActive: isCardSearchActive(filters),
  };
}

export function activeFiltersSnapshot(filters: FilterState, shopNameByKey: Map<string, string>): ActiveFilters {
  return {
    shopKeys: [...filters.shopKeys],
    shopNames: filters.shopKeys.map((k) => shopNameByKey.get(k) ?? k),
    cardQuery: filters.cardQuery,
    normalizedCardQuery: normalizedCardQuery(filters.cardQuery),
    minTransactions: normalizeMinTransactions(filters.minTransactions ?? 1),
  };
}
