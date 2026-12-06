/**
 * Shop-anchored cross-shopping analysis over aggregated pairs.
 * Framework-independent, read-only, full-dataset; no re-parsing, no global
 * recomputation, no filtering interaction. Deterministic ordering.
 */
import type { CustomerDetail, CustomerShopRecord } from "./types";

/** How "most frequent customers" at the selected shop are ranked. */
export type CustomerRankingMetric = "shopFrequency" | "totalCardFrequency";

/** Maximum number of analyzed customers, or "all". */
export type ShopCustomerLimit = number | "all";

export const SHOP_CUSTOMER_LIMITS = [10, 25, 50, 100] as const;
export const DEFAULT_SHOP_CUSTOMER_LIMIT = 25;
export const DEFAULT_CUSTOMER_RANKING_METRIC: CustomerRankingMetric = "shopFrequency";

/** A shop other than the selected one, with this customer's transaction count there. */
export interface OtherShop {
  shopKey: string;
  shopName: string;
  shopFrequency: number;
}

/** One customer ranked at the selected shop. */
export interface ShopCustomerEntry {
  /** Canonical normalized card identifier. */
  cardNumber: string;
  /** Readable original card identifier (deterministic). */
  displayCardNumber: string;
  /** Transactions for this card at the selected shop. */
  shopFrequency: number;
  /** Transactions for this card across the entire dataset. */
  totalCardFrequency: number;
  /** Distinct valid shops for this card across the entire dataset. */
  numberOfShops: number;
  /** Other shops (excluding selected), full dataset; shopFrequency desc, name asc. */
  otherShops: OtherShop[];
  /** otherShops.length; 0 = customer only buys at the selected shop. */
  otherShopCount: number;
}

/** Aggregated other-shop row across the analyzed customer set. */
export interface OtherShopSummary {
  shopKey: string;
  shopName: string;
  /** Number of analyzed customers who also buy at this shop. */
  customerCount: number;
  /** Sum of those customers' transactions at this shop (full dataset). */
  totalShopFrequency: number;
  /** customerCount / analyzedCustomerCount (0 when no analyzed customers). */
  shareOfAnalyzedCustomers: number;
}

export interface ShopAnalysis {
  shopKey: string;
  shopName: string;
  /** Non-empty transaction rows at this shop (valid or missing card). */
  totalShopTransactions: number;
  /** Customers with a valid card at this shop (full dataset). */
  uniqueCustomers: number;
  /** Size of the analyzed (ranked, sliced) customer list. */
  analyzedCustomerCount: number;
  /** Ranked customers, sliced to `limit`. */
  customers: ShopCustomerEntry[];
  /** Aggregated other shops across `customers`; selected shop excluded. */
  otherShops: OtherShopSummary[];
  /** Analyzed customers with no other shop (included in `customers`). */
  customersWithNoOtherShops: number;
}

/** Group pairs by shopKey; one list per shop. Input order preserved. */
export function buildShopCustomerIndex(
  pairs: readonly CustomerShopRecord[],
): Map<string, CustomerShopRecord[]> {
  const index = new Map<string, CustomerShopRecord[]>();
  for (const p of pairs) {
    const list = index.get(p.shopKey);
    if (list) list.push(p);
    else index.set(p.shopKey, [p]);
  }
  return index;
}

/** Deterministic code-unit string comparison. */
function compareStrings(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/** Rank customers at a shop; deterministic stable tie-breaks; input not mutated. */
export function rankShopCustomers(
  shopPairs: readonly CustomerShopRecord[],
  metric: CustomerRankingMetric,
): CustomerShopRecord[] {
  return shopPairs
    .map((p, i) => ({ p, i }))
    .sort((a, b) => {
      const primary =
        metric === "shopFrequency"
          ? b.p.shopFrequency - a.p.shopFrequency
          : b.p.totalCardFrequency - a.p.totalCardFrequency;
      const secondary =
        metric === "shopFrequency"
          ? b.p.totalCardFrequency - a.p.totalCardFrequency
          : b.p.shopFrequency - a.p.shopFrequency;
      return (
        primary ||
        secondary ||
        compareStrings(a.p.cardNumber, b.p.cardNumber) ||
        a.i - b.i
      );
    })
    .map((x) => x.p);
}

function normalizeLimit(limit: ShopCustomerLimit): number {
  if (limit === "all") return Number.POSITIVE_INFINITY;
  if (typeof limit !== "number" || !Number.isFinite(limit)) return DEFAULT_SHOP_CUSTOMER_LIMIT;
  return Math.max(0, Math.floor(limit));
}

/** Other shops for a card from the full-dataset customer index; selected shop excluded. */
function otherShopsForCard(
  customerIndex: ReadonlyMap<string, CustomerDetail>,
  cardNumber: string,
  shopKey: string,
): OtherShop[] {
  const detail = customerIndex.get(cardNumber);
  if (!detail) return [];
  return detail.shops
    .filter((s) => s.shopKey !== shopKey)
    .map((s) => ({ shopKey: s.shopKey, shopName: s.shopName, shopFrequency: s.shopFrequency }));
}

export interface AnalyzeShopArgs {
  shopKey: string;
  shopName: string;
  /** ShopInfo.transactionCount (all non-empty rows at shop, incl. missing card). */
  totalShopTransactions: number;
  /** Aggregated pairs at this shop only (each has valid card + this shopKey). */
  shopPairs: readonly CustomerShopRecord[];
  /** Full-dataset customer index (e.g. buildCustomerIndex(pairs)). */
  customerIndex: ReadonlyMap<string, CustomerDetail>;
  metric?: CustomerRankingMetric;
  limit?: ShopCustomerLimit;
}

export function analyzeShop(args: AnalyzeShopArgs): ShopAnalysis {
  const metric = args.metric ?? DEFAULT_CUSTOMER_RANKING_METRIC;
  const limit = normalizeLimit(args.limit ?? DEFAULT_SHOP_CUSTOMER_LIMIT);

  const ranked = rankShopCustomers(args.shopPairs, metric);
  const uniqueCustomers = ranked.length;

  const customers: ShopCustomerEntry[] = ranked.slice(0, limit).map((p) => {
    const otherShops = otherShopsForCard(args.customerIndex, p.cardNumber, args.shopKey);
    return {
      cardNumber: p.cardNumber,
      displayCardNumber: p.displayCardNumber,
      shopFrequency: p.shopFrequency,
      totalCardFrequency: p.totalCardFrequency,
      numberOfShops: p.numberOfShops,
      otherShops,
      otherShopCount: otherShops.length,
    };
  });

  const analyzedCustomerCount = customers.length;
  let customersWithNoOtherShops = 0;
  const agg = new Map<string, { shopKey: string; shopName: string; customerCount: number; totalShopFrequency: number }>();

  for (const c of customers) {
    if (c.otherShopCount === 0) customersWithNoOtherShops++;
    for (const o of c.otherShops) {
      let e = agg.get(o.shopKey);
      if (!e) {
        e = { shopKey: o.shopKey, shopName: o.shopName, customerCount: 0, totalShopFrequency: 0 };
        agg.set(o.shopKey, e);
      }
      e.customerCount++; // one entry per (customer, shop) pair; counts distinct customers
      e.totalShopFrequency += o.shopFrequency;
    }
  }

  const otherShops: OtherShopSummary[] = [...agg.values()]
    .map((e) => ({
      shopKey: e.shopKey,
      shopName: e.shopName,
      customerCount: e.customerCount,
      totalShopFrequency: e.totalShopFrequency,
      shareOfAnalyzedCustomers: analyzedCustomerCount > 0 ? e.customerCount / analyzedCustomerCount : 0,
    }))
    .sort(
      (a, b) =>
        b.customerCount - a.customerCount ||
        b.totalShopFrequency - a.totalShopFrequency ||
        compareStrings(a.shopName, b.shopName) ||
        compareStrings(a.shopKey, b.shopKey),
    );

  return {
    shopKey: args.shopKey,
    shopName: args.shopName,
    totalShopTransactions: args.totalShopTransactions,
    uniqueCustomers,
    analyzedCustomerCount,
    customers,
    otherShops,
    customersWithNoOtherShops,
  };
}
