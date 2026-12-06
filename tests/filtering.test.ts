import { describe, expect, it } from "vitest";
import { filterPairs, summarizeFiltered, normalizeMinTransactions, activeFiltersSnapshot, EMPTY_FILTERS } from "../src/lib/excel/filtering";
import type { CustomerShopRecord } from "../src/lib/excel/types";

function pair(over: Partial<CustomerShopRecord> & Pick<CustomerShopRecord, "cardNumber" | "shopKey" | "shopName">): CustomerShopRecord {
  return {
    displayCardNumber: over.cardNumber,
    shopFrequency: 1,
    totalCardFrequency: 1,
    numberOfShops: 1,
    ...over,
  };
}

// card "freq" = 3 total across two shops; card "once" = 1; card "twice" = 2
const pairs: CustomerShopRecord[] = [
  pair({ cardNumber: "freq", shopKey: "a", shopName: "A", shopFrequency: 2, totalCardFrequency: 3, numberOfShops: 2 }),
  pair({ cardNumber: "freq", shopKey: "b", shopName: "B", shopFrequency: 1, totalCardFrequency: 3, numberOfShops: 2 }),
  pair({ cardNumber: "twice", shopKey: "a", shopName: "A", shopFrequency: 2, totalCardFrequency: 2, numberOfShops: 1 }),
  pair({ cardNumber: "once", shopKey: "b", shopName: "B", shopFrequency: 1, totalCardFrequency: 1, numberOfShops: 1 }),
];

describe("minTransactions (frequent customers)", () => {
  it("default/absent = 1 keeps everything", () => {
    expect(filterPairs(pairs, { shopKeys: [], cardQuery: "" })).toHaveLength(4);
    expect(filterPairs(pairs, { shopKeys: [], cardQuery: "", minTransactions: 1 })).toHaveLength(4);
    expect(filterPairs(pairs, EMPTY_FILTERS)).toHaveLength(4);
  });

  it("keeps customers with totalCardFrequency >= N (boundary inclusive), all their pairs", () => {
    const r2 = filterPairs(pairs, { shopKeys: [], cardQuery: "", minTransactions: 2 });
    expect(r2.map((p) => p.cardNumber).sort()).toEqual(["freq", "freq", "twice"]);
    const r3 = filterPairs(pairs, { shopKeys: [], cardQuery: "", minTransactions: 3 });
    expect(r3.map((p) => p.cardNumber)).toEqual(["freq", "freq"]);
  });

  it("applies on full-dataset totals, composes with shop OR + card AND after threshold", () => {
    // threshold first: 'once' removed; shop filter then restricts table rows
    const r = filterPairs(pairs, { shopKeys: ["a"], cardQuery: "", minTransactions: 2 });
    expect(r.map((p) => `${p.cardNumber}@${p.shopKey}`).sort()).toEqual(["freq@a", "twice@a"]);
    const withCard = filterPairs(pairs, { shopKeys: ["a"], cardQuery: "freq", minTransactions: 2 });
    expect(withCard.map((p) => `${p.cardNumber}@${p.shopKey}`)).toEqual(["freq@a"]);
  });

  it("does not mutate or recompute global totals", () => {
    const snapshot = pairs.map((p) => ({ ...p }));
    filterPairs(pairs, { shopKeys: ["a"], cardQuery: "freq", minTransactions: 2 });
    expect(pairs).toEqual(snapshot);
  });

  it("summarizeFiltered counts matching unique customers after threshold", () => {
    const filtered = filterPairs(pairs, { shopKeys: [], cardQuery: "", minTransactions: 2 });
    const info = summarizeFiltered(filtered, { shopKeys: [], cardQuery: "", minTransactions: 2 });
    expect(info.matchingUniqueCustomers).toBe(2); // freq + twice
    expect(info.matchingCombinations).toBe(3);
  });

  it("normalizeMinTransactions clamps to integer >= 1", () => {
    expect(normalizeMinTransactions(0)).toBe(1);
    expect(normalizeMinTransactions(-5)).toBe(1);
    expect(normalizeMinTransactions(2.9)).toBe(2);
    expect(normalizeMinTransactions(NaN)).toBe(1);
    expect(normalizeMinTransactions("3")).toBe(3);
    expect(normalizeMinTransactions(undefined)).toBe(1);
    expect(normalizeMinTransactions(Infinity)).toBe(1);
  });

  it("activeFiltersSnapshot records minTransactions (default 1)", () => {
    const snap = activeFiltersSnapshot({ shopKeys: [], cardQuery: "", minTransactions: 4 }, new Map());
    expect(snap.minTransactions).toBe(4);
    expect(activeFiltersSnapshot({ shopKeys: [], cardQuery: "" }, new Map()).minTransactions).toBe(1);
  });
});
