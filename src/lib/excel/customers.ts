/** Customer detail derived from the FULL aggregated dataset (never filtered). */
import type { CustomerDetail, CustomerShopRecord } from "./types";

export function buildCustomerDetail(
  pairs: readonly CustomerShopRecord[],
  cardNumber: string,
): CustomerDetail | null {
  let totalCardFrequency = 0;
  let displayCardNumber = cardNumber;
  const shops: CustomerDetail["shops"] = [];

  for (const p of pairs) {
    if (p.cardNumber !== cardNumber) continue;
    totalCardFrequency = p.totalCardFrequency; // identical on every row for a card
    displayCardNumber = p.displayCardNumber;
    shops.push({ shopKey: p.shopKey, shopName: p.shopName, shopFrequency: p.shopFrequency });
  }

  if (shops.length === 0) return null;

  shops.sort((a, b) => b.shopFrequency - a.shopFrequency || a.shopName.localeCompare(b.shopName));

  return {
    cardNumber,
    displayCardNumber,
    totalCardFrequency,
    numberOfShops: shops.length,
    shops,
  };
}

/** Index for O(1) customer lookup; built once from full pairs. */
export function buildCustomerIndex(
  pairs: readonly CustomerShopRecord[],
): Map<string, CustomerDetail> {
  const index = new Map<string, CustomerDetail>();
  // group preserving insertion order, then sort shops
  const grouped = new Map<string, CustomerShopRecord[]>();
  for (const p of pairs) {
    const list = grouped.get(p.cardNumber);
    if (list) list.push(p);
    else grouped.set(p.cardNumber, [p]);
  }
  for (const [card, list] of grouped) {
    const first = list[0]!;
    const shops = list
      .map((p) => ({ shopKey: p.shopKey, shopName: p.shopName, shopFrequency: p.shopFrequency }))
      .sort((a, b) => b.shopFrequency - a.shopFrequency || a.shopName.localeCompare(b.shopName));
    index.set(card, {
      cardNumber: card,
      displayCardNumber: first.displayCardNumber,
      totalCardFrequency: first.totalCardFrequency,
      numberOfShops: shops.length,
      shops,
    });
  }
  return index;
}
