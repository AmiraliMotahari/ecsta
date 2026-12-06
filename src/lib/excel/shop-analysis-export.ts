/**
 * Framework-independent XLSX export for the Shop cross-shopping view.
 * Serializes already-computed, displayed data; no re-aggregation, no re-sorting,
 * no mutation. Card IDs stay verbatim text; shop names preserved (incl. Persian);
 * no executable formulas; no silent truncation (continuation sheets).
 */
import * as XLSX from "xlsx";
import { makeSheet, safeTextCell, type Cell } from "./export";
import { XLSX_MAX_ROWS_PER_SHEET } from "./limits";
import type { CustomerRankingMetric, OtherShopSummary, ShopCustomerEntry, ShopCustomerLimit } from "./shop-analysis";

export const SHOP_CUSTOMERS_SHEET_NAME = "Shop Customers";
export const OTHER_SHOPS_SHEET_NAME = "Other Shops";
export const CUSTOMER_OTHER_SHOPS_SHEET_NAME = "Customer Other Shops";
export const SHOP_SUMMARY_SHEET_NAME = "Summary";
export const SHOP_EXPORT_TYPE = "Shop cross-shopping";

export const SHOP_CUSTOMER_HEADERS = [
  "Card Number",
  "Shop Frequency",
  "Total Card Frequency",
  "Number of Shops",
  "Other Shops",
] as const;

export const OTHER_SHOP_HEADERS = [
  "Shop Name",
  "Customer Count",
  "Total Shop Frequency",
  "Share of Analyzed Customers",
] as const;

export const CUSTOMER_OTHER_SHOP_HEADERS = ["Card Number", "Other Shop", "Shop Frequency"] as const;

const MAX_DATA_ROWS_PER_SHEET = XLSX_MAX_ROWS_PER_SHEET - 1; // header row

export interface ShopAnalysisExportInput {
  shopKey: string;
  shopName: string;
  /** Non-empty transaction rows at this shop (valid or missing card). */
  totalShopTransactions: number;
  /** Customers with a valid card at this shop (full dataset). */
  uniqueCustomers: number;
  /** Size of analyzed customer list. */
  analyzedCustomerCount: number;
  /** Analyzed customers with no other shop. */
  customersWithNoOtherShops: number;
  metric: CustomerRankingMetric;
  limit: ShopCustomerLimit;
  /** Analyzed customers in currently displayed order. */
  customers: readonly ShopCustomerEntry[];
  /** Aggregated other shops in currently displayed order. */
  otherShops: readonly OtherShopSummary[];
  sourceFileName?: string;
  sourceSheetName?: string;
  /** Injected for deterministic tests. */
  now?: Date;
}

interface FlatOtherShopRow {
  cardNumber: string; // readable original card id
  otherShop: string;
  shopFrequency: number;
}

export function chunkRows<T>(rows: readonly T[], perSheet = MAX_DATA_ROWS_PER_SHEET): T[][] {
  if (perSheet <= 0) throw new Error("perSheet must be positive");
  if (rows.length === 0) return [[]];
  const chunks: T[][] = [];
  for (let i = 0; i < rows.length; i += perSheet) chunks.push(rows.slice(i, i + perSheet));
  return chunks;
}

function continuationSheetName(base: string, chunkIndex: number): string {
  return chunkIndex === 0 ? base : `${base} (${chunkIndex + 1})`;
}

function appendChunkedSheet(
  wb: XLSX.WorkBook,
  baseName: string,
  header: readonly string[],
  rows: readonly Cell[][],
  widths: number[],
  textColumns: number[],
): { emitted: number; sheetCount: number } {
  const chunks = chunkRows(rows);
  chunks.forEach((chunk, chunkIndex) => {
    const sheetRows: Cell[][] = [[...header], ...chunk];
    const ws = makeSheet(sheetRows, widths, textColumns);
    XLSX.utils.book_append_sheet(wb, ws, continuationSheetName(baseName, chunkIndex));
  });
  // validate: re-count emitted rows across continuation sheets
  let emitted = 0;
  for (const name of wb.SheetNames.filter((n) => n === baseName || n.startsWith(`${baseName} (`))) {
    const ws = wb.Sheets[name];
    if (!ws || !ws["!ref"]) throw new Error(`Sheet ${name} missing range.`);
    const range = XLSX.utils.decode_range(ws["!ref"]);
    const rowsOnSheet = range.e.r + 1;
    if (rowsOnSheet > XLSX_MAX_ROWS_PER_SHEET) throw new Error(`Sheet ${name} exceeds XLSX row limit.`);
    emitted += rowsOnSheet - 1; // minus header
  }
  if (emitted !== rows.length) throw new Error(`Output row count mismatch on ${baseName}: ${emitted} vs ${rows.length}.`);
  return { emitted, sheetCount: chunks.length };
}

function metricLabel(metric: CustomerRankingMetric): string {
  return metric === "shopFrequency" ? "Frequency at selected shop" : "Total transactions (all shops)";
}

function limitLabel(limit: ShopCustomerLimit): string {
  return limit === "all" ? "All" : String(limit);
}

export interface ShopAnalysisExportResult {
  workbook: XLSX.WorkBook;
  /** Total emitted data rows across all data sheets (customers + other shops + flattened). */
  exportedRowCount: number;
}

export function buildShopAnalysisExportWorkbook(input: ShopAnalysisExportInput): ShopAnalysisExportResult {
  const wb = XLSX.utils.book_new();

  // ---- Sheet 1: Shop Customers (displayed order) ----
  const customerRows: Cell[][] = input.customers.map((c) => [
    c.displayCardNumber, // verbatim text; preserves leading zeros / masking / Persian digits
    c.shopFrequency,
    c.totalCardFrequency,
    c.numberOfShops,
    c.otherShopCount,
  ]);
  const customers = appendChunkedSheet(wb, SHOP_CUSTOMERS_SHEET_NAME, SHOP_CUSTOMER_HEADERS, customerRows, [22, 14, 18, 14, 12], [0]);

  // ---- Sheet 2: Other Shops (aggregated, displayed order) ----
  const otherShopRows: Cell[][] = input.otherShops.map((o) => [
    o.shopName,
    o.customerCount,
    o.totalShopFrequency,
    o.shareOfAnalyzedCustomers,
  ]);
  const otherShops = appendChunkedSheet(wb, OTHER_SHOPS_SHEET_NAME, OTHER_SHOP_HEADERS, otherShopRows, [32, 14, 18, 22], []);

  // ---- Sheet 3: Customer Other Shops (flattened; customer order + inner order preserved) ----
  const flat: FlatOtherShopRow[] = [];
  for (const c of input.customers) {
    for (const o of c.otherShops) {
      flat.push({ cardNumber: c.displayCardNumber, otherShop: o.shopName, shopFrequency: o.shopFrequency });
    }
  }
  const flatRows: Cell[][] = flat.map((f) => [f.cardNumber, f.otherShop, f.shopFrequency]);
  const flattened = appendChunkedSheet(wb, CUSTOMER_OTHER_SHOPS_SHEET_NAME, CUSTOMER_OTHER_SHOP_HEADERS, flatRows, [22, 32, 14], [0, 1]);

  // ---- Sheet 4: Summary ----
  const now = input.now ?? new Date();
  const summaryRows: Cell[][] = [["Metric", "Value"]];
  const push = (k: string, v: string | number) => summaryRows.push([k, v]);
  push("Export type", SHOP_EXPORT_TYPE);
  push("Selected shop", safeTextCell(input.shopName));
  push("Selected shop key", safeTextCell(input.shopKey));
  push("Total transactions at shop", input.totalShopTransactions);
  push("Customers with valid card at shop", input.uniqueCustomers);
  push("Analyzed customer count", input.analyzedCustomerCount);
  push("Ranking metric", metricLabel(input.metric));
  push("Top customers limit", limitLabel(input.limit));
  push("Customers with no other shops", input.customersWithNoOtherShops);
  push("Exported customers", input.customers.length);
  push("Exported other shops", input.otherShops.length);
  push("Exported customer-other-shop rows", flat.length);
  push("Export date", now.toISOString());
  if (input.sourceFileName) push("Source file", safeTextCell(input.sourceFileName));
  if (input.sourceSheetName) push("Source worksheet", safeTextCell(input.sourceSheetName));
  const summaryWs = makeSheet(summaryRows, [44, 60], [0, 1]);
  XLSX.utils.book_append_sheet(wb, summaryWs, SHOP_SUMMARY_SHEET_NAME);

  return { workbook: wb, exportedRowCount: customers.emitted + otherShops.emitted + flattened.emitted };
}

/** Serialize to XLSX bytes (safe to call in a Worker). */
export function buildShopAnalysisExportBytes(input: ShopAnalysisExportInput): Uint8Array {
  const { workbook } = buildShopAnalysisExportWorkbook(input);
  const out = XLSX.writeXLSX(workbook, { type: "array", compression: true });
  return out instanceof Uint8Array ? out : new Uint8Array(out as ArrayBuffer);
}

/** Serialize + report exact emitted data-row count. */
export function buildShopAnalysisExport(input: ShopAnalysisExportInput): { bytes: Uint8Array; exportedRowCount: number } {
  const { workbook, exportedRowCount } = buildShopAnalysisExportWorkbook(input);
  const out = XLSX.writeXLSX(workbook, { type: "array", compression: true });
  return { bytes: out instanceof Uint8Array ? out : new Uint8Array(out as ArrayBuffer), exportedRowCount };
}

/** Default export filename: feature + date. */
export function shopAnalysisExportFileName(now = new Date()): string {
  return `shop-cross-shopping-${now.toISOString().slice(0, 10)}.xlsx`;
}
