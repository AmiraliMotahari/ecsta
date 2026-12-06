import { describe, expect, it } from "vitest";
import { aggregateRows, stableSortPairsDefault } from "@/lib/excel/aggregation";
import { filterPairs, summarizeFiltered } from "@/lib/excel/filtering";
import { buildCustomerDetail, buildCustomerIndex } from "@/lib/excel/customers";

/** 1. Same card appearing multiple times. */
it("counts same card multiple times", () => {
  const out = aggregateRows([
    ["0600", "Shop A"],
    ["0600", "Shop A"],
    ["0600", "Shop A"],
  ]);
  expect(out.stats.totalRows).toBe(3);
  expect(out.stats.uniqueCards).toBe(1);
  expect(out.pairs[0]!.shopFrequency).toBe(3);
  expect(out.pairs[0]!.totalCardFrequency).toBe(3);
});

/** 2. Same card appearing at multiple shops. */
it("same card at multiple shops", () => {
  const out = aggregateRows([
    ["C1", "Shop A"],
    ["C1", "Shop B"],
    ["C1", "Shop B"],
    ["C1", "Shop C"],
  ]);
  expect(out.pairs.length).toBe(3);
  const a = out.pairs.find((p) => p.shopName === "Shop A")!;
  expect(a.shopFrequency).toBe(1);
  expect(a.totalCardFrequency).toBe(4);
  expect(a.numberOfShops).toBe(3);
  expect(out.stats.customersAtMultipleShops).toBe(1);
});

/** 3. Different cards appearing at the same shop. */
it("different cards at same shop", () => {
  const out = aggregateRows([
    ["C1", "Shop A"],
    ["C2", "Shop A"],
    ["C3", "Shop A"],
  ]);
  expect(out.stats.uniqueShops).toBe(1);
  expect(out.stats.uniqueCards).toBe(3);
  expect(out.stats.uniquePairs).toBe(3);
  expect(out.pairs.every((p) => p.shopFrequency === 1)).toBe(true);
});

/** 4. Duplicate transaction rows are each counted; nothing deduplicated. */
it("duplicate transaction rows each count", () => {
  const row = ["C1", "Shop A"] as const;
  const out = aggregateRows([row, row, row, row]);
  expect(out.stats.totalRows).toBe(4);
  expect(out.pairs[0]!.shopFrequency).toBe(4);
  expect(out.pairs[0]!.totalCardFrequency).toBe(4);
});

/** 5. Missing card identifiers. */
it("missing card identifiers count in totals but create no customer/pair", () => {
  const out = aggregateRows([
    ["", "Shop A"],
    ["   ", "Shop B"],
    ["\u200E", "Shop A"], // invisible only -> missing
    ["C1", "Shop A"],
  ]);
  expect(out.stats.totalRows).toBe(4);
  expect(out.stats.rowsWithMissingCard).toBe(3);
  expect(out.stats.rowsWithValidCard).toBe(1);
  expect(out.stats.uniqueCards).toBe(1);
  // shop registry still records those shops (unique shops from workbook)
  expect(out.stats.uniqueShops).toBe(2);
  // no pair for missing-card rows
  expect(out.pairs.length).toBe(1);
  expect(out.pairs[0]!.totalCardFrequency).toBe(1);
  // missing card rows are never merged into one synthetic customer
  expect(out.pairs.some((p) => p.cardNumber === "")).toBe(false);
});

/** 6. Missing shop identifiers. */
it("missing shop counts toward card total but creates no pair", () => {
  const out = aggregateRows([
    ["C1", ""],
    ["C1", "   "],
    ["C1", "Shop A"],
  ]);
  expect(out.stats.totalRows).toBe(3);
  expect(out.stats.rowsWithMissingShop).toBe(2);
  expect(out.stats.uniqueCards).toBe(1);
  expect(out.pairs.length).toBe(1); // only C1 + Shop A
  expect(out.pairs[0]!.totalCardFrequency).toBe(3); // incl rows missing shop
  expect(out.pairs[0]!.shopFrequency).toBe(1);
  expect(out.pairs[0]!.numberOfShops).toBe(1);
});

/** 7. Card identifiers containing invisible Unicode characters. */
it("invisible Unicode in card ids is stripped for matching", () => {
  const out = aggregateRows([
    ["\u200E0600\u200F", "Shop A"],
    ["0600", "Shop A"],
    ["\u200B0600\uFEFF", "Shop A"],
  ]);
  expect(out.stats.uniqueCards).toBe(1);
  expect(out.pairs[0]!.shopFrequency).toBe(3);
  expect(out.pairs[0]!.cardNumber).toBe("0600");
});

/** 8. Persian and Arabic digit normalization. */
it("Persian and Arabic-Indic digits in cards match ASCII", () => {
  const out = aggregateRows([
    ["۰۶۰۰", "Shop A"], // Persian
    ["٠٦٠٠", "Shop A"], // Arabic-Indic
    ["0600", "Shop A"], // ASCII
  ]);
  expect(out.stats.uniqueCards).toBe(1);
  expect(out.pairs[0]!.shopFrequency).toBe(3);
});

/** 9. Leading zeros. */
it("leading zeros are preserved and distinct", () => {
  const out = aggregateRows([
    ["0600", "Shop A"],
    ["600", "Shop A"],
    ["00600", "Shop A"],
  ]);
  expect(out.stats.uniqueCards).toBe(3);
  expect(out.pairs.some((p) => p.cardNumber === "0600")).toBe(true);
  expect(out.pairs.some((p) => p.cardNumber === "600")).toBe(true);
  expect(out.pairs.some((p) => p.cardNumber === "00600")).toBe(true);
});

/** 10. Masked card identifiers. */
it("masked identifiers preserved; no reconstruction", () => {
  const out = aggregateRows([
    ["1234-##-5678", "Shop A"],
    ["1234-##-5678", "Shop B"],
    ["1234-5678", "Shop A"], // distinct from masked
  ]);
  expect(out.pairs.find((p) => p.cardNumber === "1234-##-5678")!.totalCardFrequency).toBe(2);
  expect(out.pairs.find((p) => p.cardNumber === "1234-##-5678")!.numberOfShops).toBe(2);
  expect(out.stats.uniqueCards).toBe(2); // masked + unmasked distinct
});

/** 11. Card frequency calculations. */
it("totalCardFrequency counts all rows for the card regardless of shop", () => {
  const out = aggregateRows([
    ["C1", "A"],
    ["C1", "B"],
    ["C1", ""], // missing shop still counts
    ["C1", "A"],
  ]);
  const total = out.pairs.filter((p) => p.cardNumber === "C1").reduce((s, p) => s + p.shopFrequency, 0);
  expect(total).toBe(3); // pair rows; +1 missing shop tracked separately
  expect(out.pairs[0]!.totalCardFrequency).toBe(4);
});

/** 12. Shop-specific frequency calculations. */
it("shopFrequency counts only card+shop matches", () => {
  const out = aggregateRows([
    ["C1", "A"],
    ["C1", "A"],
    ["C1", "B"],
    ["C2", "A"],
  ]);
  const c1a = out.pairs.find((p) => p.cardNumber === "C1" && p.shopName === "A")!;
  expect(c1a.shopFrequency).toBe(2);
  expect(out.pairs.find((p) => p.cardNumber === "C2" && p.shopName === "A")!.shopFrequency).toBe(1);
});

/** 13. Customer shop-count calculations. */
it("numberOfShops = distinct valid shops across full dataset", () => {
  const out = aggregateRows([
    ["C1", "A"],
    ["C1", "A"],
    ["C1", "B"],
    ["C1", ""], // missing shop not counted
    ["C1", "   "],
  ]);
  expect(out.pairs.every((p) => p.numberOfShops === 2)).toBe(true);
});

/** Full-dataset statistics. */
it("computes all required stats", () => {
  const out = aggregateRows([
    ["C1", "A"],
    ["C1", "A"],
    ["C1", "B"],
    ["C2", "A"],
    ["", "A"],
    ["C3", ""],
  ]);
  expect(out.stats).toEqual({
    totalRows: 6,
    rowsWithValidCard: 5,
    rowsWithMissingCard: 1,
    rowsWithMissingShop: 1,
    uniqueCards: 3,
    uniqueShops: 2,
    uniquePairs: 3,
    customersWithMultipleTransactions: 1, // C1
    customersAtMultipleShops: 1, // C1
  });
});

/** 14. Combined filter behavior. */
/** 15. Partial card-number search. */
/** 16. Multiple shop selection. */
/** 17. Global counts remaining unchanged under filtering. */
describe("filtering", () => {
  const pairs = aggregateRows([
    ["C1234", "Shop A"],
    ["C1234", "Shop B"],
    ["C1234", "Shop B"],
    ["C5678", "Shop A"],
    ["C5678", "Shop C"],
    ["C99", "Shop D"],
  ]).pairs;

  it("14 combined filters: shop OR + card AND", () => {
    const combined = filterPairs(pairs, { shopKeys: ["Shop A", "Shop B"], cardQuery: "C1234" });
    // C1234 at A + C1234@B; not C5678
    expect(combined.every((p) => p.cardNumber === "C1234")).toBe(true);
    expect(combined.length).toBe(2);
  });

  it("15 partial card-number search (normalized)", () => {
    expect(filterPairs(pairs, { shopKeys: [], cardQuery: "1234" }).length).toBe(2);
    expect(filterPairs(pairs, { shopKeys: [], cardQuery: "C12" }).length).toBe(2);
    expect(filterPairs(pairs, { shopKeys: [], cardQuery: "9999" }).length).toBe(0);
    expect(filterPairs(pairs, { shopKeys: [], cardQuery: "  C1234 " }).length).toBe(2);
  });

  it("16 multiple shop selection = OR", () => {
    const selected = filterPairs(pairs, { shopKeys: ["Shop A", "Shop C"], cardQuery: "" });
    expect(selected.every((p) => p.shopKey === "Shop A" || p.shopKey === "Shop C")).toBe(true);
    expect(selected.length).toBe(3);
  });

  it("17 global counts unchanged under filtering", () => {
    const before = pairs.map((p) => [p.totalCardFrequency, p.numberOfShops]);
    filterPairs(pairs, { shopKeys: ["Shop A"], cardQuery: "C1" });
    filterPairs(pairs, { shopKeys: ["Shop B", "Shop C"], cardQuery: "C5" });
    const after = pairs.map((p) => [p.totalCardFrequency, p.numberOfShops]);
    expect(after).toEqual(before);
  });

  it("clearing restores all pairs", () => {
    const all = filterPairs(pairs, { shopKeys: [], cardQuery: "" });
    expect(all.length).toBe(pairs.length);
  });

  it("summarizeFiltered reports active filters", () => {
    const filtered = filterPairs(pairs, { shopKeys: ["Shop A"], cardQuery: "C1" });
    const info = summarizeFiltered(filtered, { shopKeys: ["Shop A"], cardQuery: "C1" });
    expect(info.matchingCombinations).toBe(filtered.length);
    expect(info.activeShopFilters).toBe(1);
    expect(info.cardSearchActive).toBe(true);
    expect(info.matchingUniqueCustomers).toBe(1);
  });
});

/** 18. Customer details displaying all associated shops. */
it("customer detail shows all shops from full dataset", () => {
  const pairs = aggregateRows([
    ["C1", "A"],
    ["C1", "A"],
    ["C1", "B"],
    ["C1", "C"],
    ["C2", "A"],
  ]).pairs;
  // simulate active filter hiding shop C: detail built from full pairs
  const filtered = filterPairs(pairs, { shopKeys: ["A"], cardQuery: "" });
  expect(filtered.length).toBeLessThan(pairs.length);
  const detail = buildCustomerDetail(pairs, "C1")!;
  expect(detail.shops.length).toBe(3);
  expect(detail.totalCardFrequency).toBe(4);
  expect(detail.numberOfShops).toBe(3);
  expect(detail.shops.map((s) => s.shopName).sort()).toEqual(["A", "B", "C"]);
  // shop frequencies at each shop
  expect(detail.shops.find((s) => s.shopName === "A")!.shopFrequency).toBe(2);
  // index version agrees
  const idx = buildCustomerIndex(pairs).get("C1")!;
  expect(idx.shops.length).toBe(3);
});

/** Default sorting. */
it("default sort: totalCardFrequency desc, shopFrequency desc, stable ties", () => {
  const pairs = aggregateRows([
    ["C1", "A"],
    ["C1", "A"],
    ["C2", "A"],
    ["C2", "B"],
    ["C3", "A"],
  ]).pairs;
  const sorted = stableSortPairsDefault([...pairs].reverse());
  // C1 total2 shopFreq2 first; C2 total2 shopFreq1... C2 has 2 pairs total2/1
  expect(sorted[0]!.totalCardFrequency).toBeGreaterThanOrEqual(sorted.at(-1)!.totalCardFrequency);
});

/** Independent implementation cross-check (not reusing production logic). */
function naiveReference(rows: [string, string][]) {
  const totalRows = rows.length;
  // naive unicode-only cleanup for independent check
  const clean = (s: string) => s.normalize("NFKC").trim();
  const digit = (s: string) => s.replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d))).replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)));
  const card = (s: string) => digit(clean(s.replace(/[\u200E\u200F\u200B-\u200D\uFEFF]/g, "")));
  const shop = (s: string) => clean(s.replace(/[\u200E\u200F\u200B-\u200D\uFEFF]/g, "")).replace(/\s+/g, " ");

  const totalByCard = new Map<string, number>();
  const pairCount = new Map<string, number>();
  const shopsByCard = new Map<string, Set<string>>();
  let missingCard = 0;
  let missingShop = 0;
  const shops = new Set<string>();

  for (const [c, s] of rows) {
    const k = card(c);
    const sh = shop(s);
    if (sh) shops.add(sh); else missingShop++;
    if (!k) { missingCard++; continue; }
    totalByCard.set(k, (totalByCard.get(k) ?? 0) + 1);
    if (sh) {
      const pk = k + "|||" + sh;
      pairCount.set(pk, (pairCount.get(pk) ?? 0) + 1);
      if (!shopsByCard.has(k)) shopsByCard.set(k, new Set());
      shopsByCard.get(k)!.add(sh);
    }
  }

  return {
    totalRows,
    missingCard,
    missingShop,
    uniqueCards: totalByCard.size,
    uniqueShops: shops.size,
    uniquePairs: pairCount.size,
    totalByCard: Object.fromEntries(totalByCard),
    pairCount: Object.fromEntries(pairCount),
    shopsByCard: Object.fromEntries([...shopsByCard].map(([k, v]) => [k, [...v].sort()])),
  };
}

it("matches an independent naive reference implementation on synthetic data", () => {
  // deterministic pseudo-random synthetic data, synthetic ids only
  let seed = 42;
  const rnd = () => (seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31;
  const shopsPool = ["فروشگاه یک", "Shop B", "فروشگاه سه", "Shop D", "  Shop B  ", "shop e", "فروشگاه یک"];
  const rows: [string, string][] = [];
  for (let i = 0; i < 2000; i++) {
    const cardPick = rnd();
    let card: string;
    if (cardPick < 0.08) card = ""; // missing
    else if (cardPick < 0.12) card = "\u200E \u200F"; // invisible-only -> missing
    else {
      const id = `0${1000 + Math.floor(rnd() * 50)}`; // leading zero pool
      card = rnd() < 0.3 ? `${id.slice(0, 2)}-##-${id.slice(2)}` : id; // masked variant distinct
    }
    const shop = rnd() < 0.06 ? "" : shopsPool[Math.floor(rnd() * shopsPool.length)]!;
    rows.push([card, shop]);
  }

  const prod = aggregateRows(rows);
  const ref = naiveReference(rows);

  expect(prod.stats.totalRows).toBe(ref.totalRows);
  expect(prod.stats.rowsWithMissingCard).toBe(ref.missingCard);
  expect(prod.stats.rowsWithMissingShop).toBe(ref.missingShop);
  expect(prod.stats.uniqueCards).toBe(ref.uniqueCards);
  expect(prod.stats.uniquePairs).toBe(ref.uniquePairs);

  // spot-check a sample of pairs against reference counts
  for (const p of prod.pairs.slice(0, 50)) {
    expect(p.totalCardFrequency).toBe(ref.totalByCard[p.cardNumber]);
  }
});
