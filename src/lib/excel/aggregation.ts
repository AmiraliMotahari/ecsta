/**
 * Framework-independent aggregation engine. Kept separate from Excel parsing:
 * callers feed raw (untrusted) card/shop strings; every non-empty source row
 * must be passed exactly once. No deduplication anywhere.
 */
import {
  cleanDisplayCardNumber,
  cleanShopDisplay,
  isValidCardNumber,
  isValidShopKey,
  normalizeCardNumber,
  normalizeShopKey,
  pickDisplayLabel,
} from "./normalization";
import type { AnalysisStats, CustomerShopRecord, ShopInfo } from "./types";

interface ShopCount {
  count: number;
}

interface CardAcc {
  total: number;
  display: string;
  shops: Map<string, ShopCount>;
}

interface ShopAcc {
  name: string;
  transactionCount: number;
}

export interface AggregationOutput {
  stats: AnalysisStats;
  pairs: CustomerShopRecord[];
  shops: ShopInfo[];
}

export class TransactionAggregator {
  private totalRows = 0;
  private rowsWithValidCard = 0;
  private rowsWithMissingCard = 0;
  private rowsWithMissingShop = 0;
  private readonly cards = new Map<string, CardAcc>();
  private readonly shops = new Map<string, ShopAcc>();

  /** Add one non-empty transaction row with raw, untrusted cell text. */
  add(cardRaw: unknown, shopRaw: unknown): void {
    this.totalRows++;

    const shopKey = normalizeShopKey(shopRaw);
    const shopValid = isValidShopKey(shopKey);
    if (!shopValid) {
      this.rowsWithMissingShop++;
    } else {
      const shopDisplay = cleanShopDisplay(shopRaw);
      const shop = this.shops.get(shopKey);
      if (shop) {
        shop.transactionCount++;
        shop.name = pickDisplayLabel(shop.name, shopDisplay);
      } else {
        this.shops.set(shopKey, { name: shopDisplay, transactionCount: 1 });
      }
    }

    const cardKey = normalizeCardNumber(cardRaw);
    if (!isValidCardNumber(cardKey)) {
      this.rowsWithMissingCard++;
      return; // missing card counts in totals but creates no customer/pair
    }
    this.rowsWithValidCard++;

    const cardDisplay = cleanDisplayCardNumber(cardRaw);
    let card = this.cards.get(cardKey);
    if (!card) {
      card = { total: 0, display: cardDisplay, shops: new Map() };
      this.cards.set(cardKey, card);
    }
    card.total++;
    card.display = pickDisplayLabel(card.display, cardDisplay);

    if (shopValid) {
      const existing = card.shops.get(shopKey);
      if (existing) existing.count++;
      else card.shops.set(shopKey, { count: 1 });
    }
  }

  finish(): AggregationOutput {
    const pairs: CustomerShopRecord[] = [];
    let customersWithMultipleTransactions = 0;
    let customersAtMultipleShops = 0;
    let uniquePairs = 0;

    for (const [cardNumber, card] of this.cards) {
      if (card.total > 1) customersWithMultipleTransactions++;
      const numberOfShops = card.shops.size;
      if (numberOfShops > 1) customersAtMultipleShops++;
      uniquePairs += numberOfShops;

      for (const [shopKey, { count }] of card.shops) {
        pairs.push({
          cardNumber,
          displayCardNumber: card.display,
          shopKey,
          shopName: this.shops.get(shopKey)?.name ?? shopKey,
          shopFrequency: count,
          totalCardFrequency: card.total,
          numberOfShops,
        });
      }
    }

    const shops: ShopInfo[] = [...this.shops.entries()].map(([key, s]) => ({
      key,
      name: s.name,
      transactionCount: s.transactionCount,
    }));

    // Deterministic default ordering; stable ties preserve insertion order.
    const orderedPairs = stableSortPairsDefault(pairs);

    const stats: AnalysisStats = {
      totalRows: this.totalRows,
      rowsWithValidCard: this.rowsWithValidCard,
      rowsWithMissingCard: this.rowsWithMissingCard,
      rowsWithMissingShop: this.rowsWithMissingShop,
      uniqueCards: this.cards.size,
      uniqueShops: this.shops.size,
      uniquePairs,
      customersWithMultipleTransactions,
      customersAtMultipleShops,
    };

    return { stats, pairs: orderedPairs, shops };
  }
}

/** Default sort: totalCardFrequency desc, shopFrequency desc, stable ties. */
export function stableSortPairsDefault(pairs: CustomerShopRecord[]): CustomerShopRecord[] {
  return pairs
    .map((p, i) => ({ p, i }))
    .sort(
      (a, b) =>
        b.p.totalCardFrequency - a.p.totalCardFrequency ||
        b.p.shopFrequency - a.p.shopFrequency ||
        a.i - b.i,
    )
    .map((x) => x.p);
}

/** Convenience one-shot aggregation over an array of raw rows. */
export function aggregateRows(rows: Iterable<readonly [unknown, unknown]>): AggregationOutput {
  const agg = new TransactionAggregator();
  for (const [card, shop] of rows) agg.add(card, shop);
  return agg.finish();
}
