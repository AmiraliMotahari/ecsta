/** Framework-independent XLSX export. Produces bytes; the caller triggers the
 * download on the main thread. No silent truncation; sheet-row-limit overflow
 * splits across clearly named continuation sheets. */
import * as XLSX from "xlsx";
import { XLSX_MAX_ROWS_PER_SHEET } from "./limits";
import type { ActiveFilters, AnalysisStats, CustomerShopRecord, ExportType } from "./types";

export const RESULTS_SHEET_NAME = "Customer-Shop Results";
export const SUMMARY_SHEET_NAME = "Summary";

export const RESULT_HEADERS = [
  "Card Number",
  "Shop Name",
  "Shop Frequency",
  "Total Card Frequency",
  "Number of Shops",
] as const;

const MAX_DATA_ROWS_PER_SHEET = XLSX_MAX_ROWS_PER_SHEET - 1; // header row

export type Cell = string | number;

/** Neutralize formula-leading characters in untrusted text cells.
 * Every emitted cell is explicitly `t:"s"` with no `<f>`, so nothing can
 * execute; this is defense-in-depth. `-` is NOT guarded (hyphens preserved). */
export function safeTextCell(value: string): string {
  const stripped = value.replace(/^[\uFEFF\u200B-\u200F\u2060]+/, "");
  if (/^\s*[=+@\t\r\n]/.test(stripped)) return `'${value}`;
  return value;
}

/** Card cells are always explicit text; preserved verbatim (never formula). */
function cardCell(value: string): XLSX.CellObject {
  return { t: "s", v: value, z: "@" };
}

function textCell(value: string): XLSX.CellObject {
  return { t: "s", v: safeTextCell(value), z: "@" };
}

function numberCell(value: number): XLSX.CellObject {
  return { t: "n", v: value, z: "0" };
}

export function makeSheet(rows: Cell[][], widths: number[], textColumns: number[]): XLSX.WorkSheet {
  // Build cells explicitly so card IDs stay text and no formulas are emitted.
  const ws: XLSX.WorkSheet = {};
  let maxCol = 0;
  rows.forEach((row, r) => {
    row.forEach((value, c) => {
      const addr = XLSX.utils.encode_cell({ r, c });
      const isTextCol = textColumns.includes(c);
      if (typeof value === "number") ws[addr] = numberCell(value);
      else ws[addr] = isTextCol ? cardCellOrText(c, value) : textCell(value);
      maxCol = Math.max(maxCol, c);
    });
  });
  ws["!ref"] = XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: rows.length - 1, c: maxCol } });
  ws["!cols"] = widths.map((wch) => ({ wch }));
  return ws;
}

function cardCellOrText(col: number, value: string): XLSX.CellObject {
  // card number column (index 0 in results sheets) gets verbatim text treatment
  return col === 0 ? cardCell(value) : textCell(value);
}

export function chunkPairs(pairs: readonly CustomerShopRecord[], perSheet = MAX_DATA_ROWS_PER_SHEET): CustomerShopRecord[][] {
  if (perSheet <= 0) throw new Error("perSheet must be positive");
  if (pairs.length === 0) return [[]];
  const chunks: CustomerShopRecord[][] = [];
  for (let i = 0; i < pairs.length; i += perSheet) chunks.push(pairs.slice(i, i + perSheet));
  return chunks;
}

export function resultsSheetName(chunkIndex: number): string {
  return chunkIndex === 0 ? RESULTS_SHEET_NAME : `${RESULTS_SHEET_NAME} (${chunkIndex + 1})`;
}

export interface ExportInput {
  pairs: readonly CustomerShopRecord[];
  stats: AnalysisStats;
  exportType: ExportType;
  activeFilters?: ActiveFilters;
  sourceFileName?: string;
  sourceSheetName?: string;
  exportedPairCount?: number; // defaults to pairs.length; validated
  now?: Date;
}

export function buildExportWorkbook(input: ExportInput): XLSX.WorkBook {
  const { pairs, stats, exportType } = input;
  const exportedPairCount = input.exportedPairCount ?? pairs.length;
  if (exportedPairCount !== pairs.length) {
    throw new Error(`Output row count mismatch: ${exportedPairCount} declared vs ${pairs.length} provided.`);
  }

  const wb = XLSX.utils.book_new();

  // Sheet 1: Customer-Shop Results (+ continuation sheets, never truncated).
  const chunks = chunkPairs(pairs);
  chunks.forEach((chunk, chunkIndex) => {
    const rows: Cell[][] = [[...RESULT_HEADERS]];
    for (const p of chunk) {
      rows.push([
        p.displayCardNumber, // card identifier as readable original, text cell
        p.shopName,
        p.shopFrequency,
        p.totalCardFrequency,
        p.numberOfShops,
      ]);
    }
    const ws = makeSheet(rows, [22, 32, 14, 18, 14], [0, 1]);
    XLSX.utils.book_append_sheet(wb, ws, resultsSheetName(chunkIndex));
  });

  // Sheet 2: Summary (full-dataset stats + export info).
  const now = input.now ?? new Date();
  const summaryRows: Cell[][] = [["Metric", "Value"]];
  const push = (k: string, v: string | number) => summaryRows.push([k, v]);
  push("Total imported transactions", stats.totalRows);
  push("Rows with valid card identifiers", stats.rowsWithValidCard);
  push("Rows with missing card identifiers", stats.rowsWithMissingCard);
  push("Rows with missing shop names", stats.rowsWithMissingShop);
  push("Unique card identifiers", stats.uniqueCards);
  push("Unique shops", stats.uniqueShops);
  push("Unique customer-shop combinations", stats.uniquePairs);
  push("Customers with multiple transactions", stats.customersWithMultipleTransactions);
  push("Customers appearing at multiple shops", stats.customersAtMultipleShops);
  push("Number of exported customer-shop relationships", exportedPairCount);
  push("Export type", exportType === "filtered" ? "Filtered results" : "All results");
  push("Export date", now.toISOString());
  if (input.sourceFileName) push("Source file", input.sourceFileName);
  if (input.sourceSheetName) push("Source worksheet", input.sourceSheetName);
  if (exportType === "filtered" && input.activeFilters) {
    const f = input.activeFilters;
    push("Active shop filters", f.shopKeys.length === 0 ? "None" : f.shopNames.map(safeTextCell).join("; "));
    push("Active card search", f.cardQuery.trim() === "" ? "None" : safeTextCell(f.cardQuery));
    push("Active normalized card search", f.normalizedCardQuery === "" ? "None" : safeTextCell(f.normalizedCardQuery));
    push("Active min transactions per customer", f.minTransactions ?? 1);
  } else {
    push("Active filters", "None");
  }
  const summaryWs = makeSheet(summaryRows, [44, 60], [0, 1]);
  XLSX.utils.book_append_sheet(wb, summaryWs, SUMMARY_SHEET_NAME);

  // Validate output row counts (constructed vs intended).
  const resultSheets = wb.SheetNames.filter((n) => n.startsWith(RESULTS_SHEET_NAME));
  let emitted = 0;
  for (const name of resultSheets) {
    const ws = wb.Sheets[name];
    if (!ws || !ws["!ref"]) throw new Error(`Sheet ${name} missing range.`);
    const range = XLSX.utils.decode_range(ws["!ref"]);
    const rowsOnSheet = range.e.r + 1;
    if (rowsOnSheet > XLSX_MAX_ROWS_PER_SHEET) throw new Error(`Sheet ${name} exceeds XLSX row limit.`);
    emitted += rowsOnSheet - 1; // minus header
  }
  if (emitted !== exportedPairCount) {
    throw new Error(`Output row count mismatch after building workbook: ${emitted} vs ${exportedPairCount}.`);
  }

  return wb;
}

/** Serialize to XLSX bytes (safe to call in a Worker). */
export function buildExportBytes(input: ExportInput): Uint8Array {
  const wb = buildExportWorkbook(input);
  const out = XLSX.writeXLSX(wb, { type: "array", compression: true });
  return out instanceof Uint8Array ? out : new Uint8Array(out as ArrayBuffer);
}

/** Default export filename: type + date. */
export function exportFileName(exportType: ExportType, now = new Date()): string {
  const date = now.toISOString().slice(0, 10);
  return `customer-shop-results-${exportType}-${date}.xlsx`;
}
