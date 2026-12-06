import { describe, expect, it } from "vitest";
import { aggregateRows } from "@/lib/excel/aggregation";
import { buildCustomerIndex } from "@/lib/excel/customers";
import {
  analyzeShop,
  buildShopCustomerIndex,
  DEFAULT_SHOP_CUSTOMER_LIMIT,
  rankShopCustomers,
  type OtherShopSummary,
} from "@/lib/excel/shop-analysis";
import type { CustomerShopRecord } from "@/lib/excel/types";

/** Raw transaction fixture; counts computed independently below. */
const ROWS: [string, string][] = [
  ["C1", "Shop A"], ["C1", "Shop A"], ["C1", "Shop A"], // C1 @ A x3
  ["C2", "Shop A"], ["C2", "Shop A"], // C2 @ A x2
  ["C3", "Shop A"], // C3 @ A x1
  ["C1", "Shop B"], ["C1", "Shop B"], ["C1", "Shop C"], // C1 cross-shopping
  ["C2", "Shop B"], // C2 cross-shopping
  ["C1", "Shop Z"], // C1 also at Z
  ["C4", "Shop B"], ["C4", "Shop B"], ["C4", "Shop B"], ["C4", "Shop B"], // C4 @ B x4 (not at A)
  ["C5", "Shop C"], ["C5", "Shop C"], // C5 @ C x2 (not at A)
  ["", "Shop A"], // missing card at A: shop total only, no pair
  ["C6", ""], // missing shop: no pair, C6 not a customer
  ["C7", "Shop Z"], // C7 only at Z
];

function buildFixture() {
  const out = aggregateRows(ROWS);
  const customerIndex = buildCustomerIndex(out.pairs);
  const shopIndex = buildShopCustomerIndex(out.pairs);
  return { out, customerIndex, shopIndex };
}

function analyze(opts?: { metric?: "shopFrequency" | "totalCardFrequency"; limit?: number | "all" }) {
  const { out, customerIndex, shopIndex } = buildFixture();
  const shopA = out.shops.find((s) => s.key === "Shop A")!;
  return analyzeShop({
    shopKey: shopA.key,
    shopName: shopA.name,
    totalShopTransactions: shopA.transactionCount,
    shopPairs: shopIndex.get(shopA.key) ?? [],
    customerIndex,
    metric: opts?.metric ?? "shopFrequency",
    limit: opts?.limit ?? DEFAULT_SHOP_CUSTOMER_LIMIT,
  });
}

describe("fixture sanity (independent recomputation)", () => {
  it("matches naive recount", () => {
    const { out } = buildFixture();
    expect(out.stats.totalRows).toBe(ROWS.length);
    expect(out.shops.find((s) => s.key === "Shop A")!.transactionCount).toBe(7); // 6 valid-card + 1 missing-card
    const a = out.pairs.filter((p) => p.shopKey === "Shop A");
    expect(a.map((p) => p.cardNumber).sort()).toEqual(["C1", "C2", "C3"]);
  });
});

describe("buildShopCustomerIndex", () => {
  it("groups pairs by normalized shopKey without mutating", () => {
    const { out, shopIndex } = buildFixture();
    expect([...shopIndex.keys()].sort()).toEqual(["Shop A", "Shop B", "Shop C", "Shop Z"]);
    expect(shopIndex.get("Shop A")!.every((p) => p.shopKey === "Shop A")).toBe(true);
    expect(shopIndex.get("Shop A")!.reduce((n, p) => n + p.shopFrequency, 0)).toBe(6); // valid-card rows at A
    expect(out.pairs.length).toBeGreaterThan(0);
  });
});

describe("analyzeShop", () => {
  it("ranks most frequent customers at the selected shop (shopFrequency, default)", () => {
    const r = analyze();
    expect(r.customers.map((c) => c.cardNumber)).toEqual(["C1", "C2", "C3"]);
    expect(r.customers.map((c) => c.shopFrequency)).toEqual([3, 2, 1]);
    expect(r.uniqueCustomers).toBe(3);
    expect(r.totalShopTransactions).toBe(7); // incl. missing-card row
    expect(r.analyzedCustomerCount).toBe(3);
    expect(r.shopKey).toBe("Shop A");
  });

  it("full-dataset totals passed through unchanged", () => {
    const r = analyze();
    const c1 = r.customers.find((c) => c.cardNumber === "C1")!;
    expect(c1.totalCardFrequency).toBe(7); // A3+B2+C1+Z1
    expect(c1.numberOfShops).toBe(4);
    expect(c1.shopFrequency).toBe(3);
  });

  it("can rank by totalCardFrequency overall instead", () => {
    const r = analyze({ metric: "totalCardFrequency" });
    expect(r.customers.map((c) => c.cardNumber)).toEqual(["C1", "C2", "C3"]); // 7,3,1
    const top = analyze({ metric: "totalCardFrequency", limit: 1 });
    expect(top.customers.map((c) => c.cardNumber)).toEqual(["C1"]);
    expect(top.customers[0]!.totalCardFrequency).toBe(7);
  });

  it("tie-break: metric primary, secondary, then cardNumber stable", () => {
    const mk = (card: string, shopFreq: number, total: number): CustomerShopRecord => ({
      cardNumber: card, displayCardNumber: card, shopKey: "Shop A", shopName: "Shop A",
      shopFrequency: shopFreq, totalCardFrequency: total, numberOfShops: 1,
    });
    // same shopFrequency; secondary totalCardFrequency breaks tie
    const a = [mk("C9", 2, 5), mk("C8", 2, 9)];
    expect(rankShopCustomers(a, "shopFrequency").map((p) => p.cardNumber)).toEqual(["C8", "C9"]);
    // full tie -> cardNumber ascending; input order not relied on
    const b = [mk("C9", 2, 5), mk("C8", 2, 5)];
    expect(rankShopCustomers(b, "shopFrequency").map((p) => p.cardNumber)).toEqual(["C8", "C9"]);
    // totalCardFrequency metric: primary total; secondary shopFrequency
    const c = [mk("C1", 9, 10), mk("C2", 1, 10)];
    expect(rankShopCustomers(c, "totalCardFrequency").map((p) => p.cardNumber)).toEqual(["C1", "C2"]);
    // input array not mutated
    expect(a.map((p) => p.cardNumber)).toEqual(["C9", "C8"]);
  });

  it("top-N slicing; 'all' returns everyone; default 25", () => {
    expect(analyze({ limit: 2 }).customers.map((c) => c.cardNumber)).toEqual(["C1", "C2"]);
    expect(analyze({ limit: 1 }).analyzedCustomerCount).toBe(1);
    expect(analyze({ limit: "all" }).analyzedCustomerCount).toBe(3);
    expect(analyze({ limit: 999 }).analyzedCustomerCount).toBe(3);
    expect(analyze({ limit: 0 }).analyzedCustomerCount).toBe(0);
    expect(DEFAULT_SHOP_CUSTOMER_LIMIT).toBe(25);
  });

  it("otherShops exclude selected shop; sorted freq desc, name asc; full dataset", () => {
    const r = analyze({ limit: 1 });
    const c1 = r.customers[0]!;
    expect(c1.cardNumber).toBe("C1");
    expect(c1.otherShops).toEqual([
      { shopKey: "Shop B", shopName: "Shop B", shopFrequency: 2 },
      { shopKey: "Shop C", shopName: "Shop C", shopFrequency: 1 },
      { shopKey: "Shop Z", shopName: "Shop Z", shopFrequency: 1 },
    ]);
    expect(c1.otherShopCount).toBe(3);
    expect(c1.otherShops.every((o) => o.shopKey !== "Shop A")).toBe(true);
  });

  it("customer who only buys at selected shop: included, marked, contributes nothing", () => {
    const r = analyze();
    const c3 = r.customers.find((c) => c.cardNumber === "C3")!;
    expect(c3.otherShops).toEqual([]);
    expect(c3.otherShopCount).toBe(0);
    expect(c3.numberOfShops).toBe(1);
    expect(r.customersWithNoOtherShops).toBe(1);
    expect(r.analyzedCustomerCount).toBe(3); // still counted
  });

  it("aggregated other shops: distinct customer count + summed transactions; selected shop excluded", () => {
    const r = analyze(); // analyzed: C1,C2,C3
    expect(r.otherShops).toEqual<OtherShopSummary[]>([
      { shopKey: "Shop B", shopName: "Shop B", customerCount: 2, totalShopFrequency: 3, shareOfAnalyzedCustomers: 2 / 3 },
      { shopKey: "Shop C", shopName: "Shop C", customerCount: 1, totalShopFrequency: 1, shareOfAnalyzedCustomers: 1 / 3 },
      { shopKey: "Shop Z", shopName: "Shop Z", customerCount: 1, totalShopFrequency: 1, shareOfAnalyzedCustomers: 1 / 3 },
    ]);
    expect(r.otherShops.every((o) => o.shopKey !== "Shop A")).toBe(true);
  });

  it("aggregated set depends on analyzed top-N; non-analyzed customers never leak in", () => {
    const r = analyze({ limit: 1 }); // only C1
    expect(r.otherShops.map((o) => o.shopKey)).toEqual(["Shop B", "Shop C", "Shop Z"]);
    // C4 @ B x4 and C5 @ C x2 are NOT at Shop A and NOT analyzed -> excluded
    expect(r.otherShops.find((o) => o.shopKey === "Shop B")!.totalShopFrequency).toBe(2);
    expect(r.otherShops.find((o) => o.shopKey === "Shop C")!.totalShopFrequency).toBe(1);
    expect(r.otherShops.every((o) => o.customerCount <= r.analyzedCustomerCount)).toBe(true);
    expect(r.otherShops.every((o) => Math.abs(o.shareOfAnalyzedCustomers - o.customerCount / r.analyzedCustomerCount) < 1e-9)).toBe(true);
  });

  it("independent brute-force check of aggregated other shops", () => {
    const { out, shopIndex } = buildFixture();
    const shopKey = "Shop A";
    // naive independent recomputation from raw pairs, not via customerIndex
    const analyzedCards = (shopIndex.get(shopKey) ?? [])
      .sort((x, y) => y.shopFrequency - x.shopFrequency || y.totalCardFrequency - x.totalCardFrequency || (x.cardNumber < y.cardNumber ? -1 : 1))
      .slice(0, 25)
      .map((p) => p.cardNumber);
    const expected = new Map<string, { customerCount: number; totalShopFrequency: number }>();
    for (const card of analyzedCards) {
      const others = out.pairs.filter((p) => p.cardNumber === card && p.shopKey !== shopKey);
      for (const o of others) {
        const e = expected.get(o.shopKey) ?? { customerCount: 0, totalShopFrequency: 0 };
        e.customerCount++;
        e.totalShopFrequency += o.shopFrequency;
        expected.set(o.shopKey, e);
      }
    }
    const r = analyze();
    expect(r.analyzedCustomerCount).toBe(analyzedCards.length);
    expect(r.otherShops.map((o) => [o.shopKey, o.customerCount, o.totalShopFrequency]).sort())
      .toEqual([...expected.entries()].map(([k, v]) => [k, v.customerCount, v.totalShopFrequency]).sort());
  });

  it("empty shop (no valid-card customers) yields empty analysis", () => {
    const out = aggregateRows([["", "Shop A"], ["", "Shop A"]]);
    const r = analyzeShop({
      shopKey: "Shop A", shopName: "Shop A", totalShopTransactions: 2,
      shopPairs: [], customerIndex: buildCustomerIndex(out.pairs), metric: "shopFrequency", limit: 25,
    });
    expect(r.customers).toEqual([]);
    expect(r.otherShops).toEqual([]);
    expect(r.analyzedCustomerCount).toBe(0);
    expect(r.uniqueCustomers).toBe(0);
    expect(r.totalShopTransactions).toBe(2);
    expect(r.customersWithNoOtherShops).toBe(0);
  });

  it("does not mutate input pairs or indexes", () => {
    const { out, customerIndex, shopIndex } = buildFixture();
    const pairsBefore = JSON.stringify(out.pairs);
    const shopPairsBefore = JSON.stringify(shopIndex.get("Shop A"));
    analyzeShop({
      shopKey: "Shop A", shopName: "Shop A", totalShopTransactions: 7,
      shopPairs: shopIndex.get("Shop A") ?? [], customerIndex, metric: "totalCardFrequency", limit: "all",
    });
    expect(JSON.stringify(out.pairs)).toBe(pairsBefore);
    expect(JSON.stringify(shopIndex.get("Shop A"))).toBe(shopPairsBefore);
  });

  it("Persian shop names: normalized keys, readable display preserved", () => {
    const rows: [string, string][] = [
      ["۱۲۳", "فروشگاه نان"], // Persian digits in card; Persian shop
      ["123", " فروشگاه   نان "], // ASCII-digit card normalizes to same card; shop whitespace variant same key
      ["456", "فروشگاه نان"],
      ["123", "فروشگاه شیر"],
      ["456", "فروشگاه شیر"],
    ];
    const out = aggregateRows(rows);
    const customerIndex = buildCustomerIndex(out.pairs);
    const shopIndex = buildShopCustomerIndex(out.pairs);
    const shop = out.shops.find((s) => s.name.includes("نان"))!;
    const r = analyzeShop({
      shopKey: shop.key, shopName: shop.name, totalShopTransactions: shop.transactionCount,
      shopPairs: shopIndex.get(shop.key) ?? [], customerIndex, metric: "shopFrequency", limit: 25,
    });
    expect(shop.key).toBe("فروشگاه نان");
    expect(r.uniqueCustomers).toBe(2); // ۱۲۳ == 123 normalized; no fuzzy merge
    expect(r.customers[0]!.cardNumber).toBe("123");
    const other = r.otherShops.find((o) => o.shopName.includes("شیر"))!;
    expect(other.shopName).toBe("فروشگاه شیر"); // readable original preserved
    expect(other.customerCount).toBe(2);
  });

  it("uses full-dataset other shops, ignoring any main-table filtering", () => {
    // analyzeShop receives full pairs; nothing filtered upstream
    const r = analyze({ limit: 1 });
    const c1 = r.customers[0]!;
    expect(c1.otherShopCount).toBe(c1.numberOfShops - 1);
  });
});
