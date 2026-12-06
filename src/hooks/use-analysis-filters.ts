"use client";

import { useCallback, useMemo, useState } from "react";
import { filterPairs, summarizeFiltered, normalizeMinTransactions, EMPTY_FILTERS, type FilterState, type FilteredInfo } from "@/lib/excel/filtering";
import { sortPairs, DEFAULT_SORT, type SortState } from "@/lib/excel/sorting";
import type { CustomerShopRecord } from "@/lib/excel/types";

export const PAGE_SIZES = [25, 50, 100] as const;

export function useAnalysisFilters(pairs: readonly CustomerShopRecord[]) {
  const [shopKeys, setShopKeys] = useState<string[]>([]);
  const [cardQuery, setCardQuery] = useState("");
  const [minTransactions, setMinTransactionsState] = useState(1);
  const [sort, setSort] = useState<SortState | null>(DEFAULT_SORT);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<number>(PAGE_SIZES[0]);

  const filters: FilterState = useMemo(() => ({ shopKeys, cardQuery, minTransactions }), [shopKeys, cardQuery, minTransactions]);

  const filtered = useMemo(() => filterPairs(pairs, filters), [pairs, filters]);
  const sorted = useMemo(() => sortPairs(filtered, sort), [filtered, sort]);
  const info: FilteredInfo = useMemo(() => summarizeFiltered(filtered, filters), [filtered, filters]);

  const pageCount = Math.max(1, Math.ceil(sorted.length / pageSize));
  const safePage = Math.min(page, pageCount);
  const pageItems = useMemo(
    () => sorted.slice((safePage - 1) * pageSize, safePage * pageSize),
    [sorted, safePage, pageSize],
  );

  // reset to first page when filters/sort/size change
  const resetPage = useCallback(() => setPage(1), []);

  const toggleShop = useCallback(
    (key: string) => {
      setShopKeys((cur) => (cur.includes(key) ? cur.filter((k) => k !== key) : [...cur, key]));
      resetPage();
    },
    [resetPage],
  );

  const setShopKeysAndReset = useCallback(
    (keys: string[]) => {
      setShopKeys(keys);
      resetPage();
    },
    [resetPage],
  );

  const setCardQueryAndReset = useCallback(
    (q: string) => {
      setCardQuery(q);
      resetPage();
    },
    [resetPage],
  );

  const setMinTransactions = useCallback(
    (n: number) => {
      setMinTransactionsState(normalizeMinTransactions(n));
      resetPage();
    },
    [resetPage],
  );

  const clearAllFilters = useCallback(() => {
    setShopKeys([]);
    setCardQuery("");
    setMinTransactionsState(1);
    resetPage();
  }, [resetPage]);

  const toggleSort = useCallback(
    (key: SortState["key"]) => {
      setSort((cur) => {
        if (cur?.key !== key) return { key, direction: "desc" };
        if (cur.direction === "desc") return { key, direction: "asc" };
        return null; // back to default ordering
      });
      resetPage();
    },
    [resetPage],
  );

  return {
    filters,
    filtered,
    sorted,
    info,
    shopKeys,
    cardQuery,
    minTransactions,
    sort,
    page: safePage,
    pageSize,
    pageCount,
    pageItems,
    totalFiltered: sorted.length,
    toggleShop,
    setShopKeys: setShopKeysAndReset,
    setCardQuery: setCardQueryAndReset,
    setMinTransactions,
    clearAllFilters,
    toggleSort,
    setPage,
    setPageSize: useCallback((n: number) => { setPageSize(n); resetPage(); }, [resetPage]),
    resetFilters: useCallback(() => { setShopKeys([]); setCardQuery(""); setMinTransactionsState(1); setSort(DEFAULT_SORT); setPage(1); }, []),
    emptyFilters: EMPTY_FILTERS,
  };
}
