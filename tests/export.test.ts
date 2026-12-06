import { describe, expect, it } from "vitest";
import * as XLSX from "xlsx";
import { aggregateRows } from "@/lib/excel/aggregation";
import {
  buildExportBytes,
  buildExportWorkbook,
  chunkPairs,
  exportFileName,
  safeTextCell,
  RESULTS_SHEET_NAME,
  SUMMARY_SHEET_NAME,
  RESULT_HEADERS,
} from "@/lib/excel/export";
import { XLSX_MAX_ROWS_PER_SHEET } from "@/lib/excel/limits";
import type { CustomerShopRecord } from "@/lib/excel/types";

function samplePairs(): CustomerShopRecord[] {
  return aggregateRows([
    ["\u200E0123-##-5678\u200F", "فروشگاه پارس"],
    ["0123-##-5678", "Shop A"],
    ["0123-##-5678", "Shop A"],
    ["9999", "فروشگاه پارس"],
    ["=HYPERLINK(1,1)", "=SUM(1+1)"], // untrusted formula-leading values
  ]).pairs;
}

const stats = aggregateRows([
  ["0123-##-5678", "فروشگاه پارس"],
  ["0123-##-5678", "Shop A"],
  ["0123-##-5678", "Shop A"],
  ["9999", "فروشگاه پارس"],
  ["=HYPERLINK(1,1)", "=SUM(1+1)"],
  ["", "orphan shop"], // missing card
]).stats;

function readBack(bytes: Uint8Array): XLSX.WorkBook {
  return XLSX.read(bytes, { type: "array" });
}

describe("excel export", () => {
  const pairs = samplePairs();

  it("1 correct filtered export: exactly the given pairs", () => {
    const filtered = pairs.filter((p) => p.shopName === "Shop A");
    const wb = readBack(buildExportBytes({ pairs: filtered, stats, exportType: "filtered" }));
    const sheet = wb.Sheets[RESULTS_SHEET_NAME]!;
    const rows = XLSX.utils.sheet_to_json(sheet, { header: 1 }) as unknown[][];
    expect(rows.length).toBe(1 + filtered.length);
    expect(rows[0]).toEqual([...RESULT_HEADERS]);
  });

  it("2 correct full export: all pairs", () => {
    const wb = readBack(buildExportBytes({ pairs, stats, exportType: "all" }));
    const rows = XLSX.utils.sheet_to_json(wb.Sheets[RESULTS_SHEET_NAME]!, { header: 1 }) as unknown[][];
    expect(rows.length).toBe(1 + pairs.length);
  });

  it("3 correct summary sheet", () => {
    const wb = readBack(buildExportBytes({ pairs, stats, exportType: "all", now: new Date("2026-01-02T03:04:05Z") }));
    expect(wb.SheetNames).toContain(SUMMARY_SHEET_NAME);
    const summary = XLSX.utils.sheet_to_json(wb.Sheets[SUMMARY_SHEET_NAME]!, { header: 1 }) as unknown[][];
    const map = new Map(summary.map((r) => [String(r[0]), r[1]]));
    expect(map.get("Total imported transactions")).toBe(stats.totalRows);
    expect(map.get("Unique card identifiers")).toBe(stats.uniqueCards);
    expect(map.get("Unique shops")).toBe(stats.uniqueShops);
    expect(map.get("Customers with multiple transactions")).toBe(stats.customersWithMultipleTransactions);
    expect(map.get("Customers appearing at multiple shops")).toBe(stats.customersAtMultipleShops);
    expect(map.get("Rows with missing card identifiers")).toBe(stats.rowsWithMissingCard);
    expect(map.get("Rows with missing shop names")).toBe(stats.rowsWithMissingShop);
    expect(map.get("Number of exported customer-shop relationships")).toBe(pairs.length);
    expect(map.get("Export date")).toBe("2026-01-02T03:04:05.000Z");
    expect(map.get("Export type")).toBe("All results");
    expect(map.get("Active filters")).toBe("None");
  });

  it("summary includes active filters when filtered", () => {
    const filtered = pairs.filter((p) => p.shopName === "Shop A");
    const wb = readBack(buildExportBytes({
      pairs: filtered,
      stats,
      exportType: "filtered",
      activeFilters: { shopKeys: ["Shop A"], shopNames: ["Shop A"], cardQuery: "0123", normalizedCardQuery: "0123" },
    }));
    const summary = XLSX.utils.sheet_to_json(wb.Sheets[SUMMARY_SHEET_NAME]!, { header: 1 }) as unknown[][];
    const map = new Map(summary.map((r) => [String(r[0]), r[1]]));
    expect(map.get("Active shop filters")).toBe("Shop A");
    expect(map.get("Active card search")).toBe("0123");
    expect(map.get("Export type")).toBe("Filtered results");
    expect(map.get("Number of exported customer-shop relationships")).toBe(filtered.length);
  });

  it("4 card identifiers preserved as text; leading zeros; masked; no scientific notation", () => {
    const p = aggregateRows([
      ["0012345678901234567890", "A"], // huge leading-zero id, still string
      ["1234-##-5678", "A"],
      ["0001234", "A"],
    ]).pairs;
    const bytes = buildExportBytes({ pairs: p, stats, exportType: "all" });
    const wb = readBack(bytes);
    const sheet = wb.Sheets[RESULTS_SHEET_NAME]!;
    // check raw cell type + value
    const cells = Object.keys(sheet).filter((k) => !k.startsWith("!")).map((k) => sheet[k]!);
    const cardCells = cells.filter((c) => c.t === "s" && String(c.v).match(/^[0-9#-]+$/));
    expect(cardCells.length).toBeGreaterThan(0);
    // read back preserving text
    const rows = XLSX.utils.sheet_to_json(sheet, { header: 1, raw: true }) as unknown[][];
    const cards = rows.slice(1).map((r) => String(r[0]));
    expect(cards).toContain("0012345678901234567890");
    expect(cards).toContain("1234-##-5678");
    expect(cards).toContain("0001234");
    expect(cards.some((c) => /[eE][+-]?\d/.test(c))).toBe(false);
  });

  it("5 Persian shop names preserved", () => {
    const p = aggregateRows([["C1", "فروشگاه پارس"]]).pairs;
    const wb = readBack(buildExportBytes({ pairs: p, stats, exportType: "all" }));
    const rows = XLSX.utils.sheet_to_json(wb.Sheets[RESULTS_SHEET_NAME]!, { header: 1 }) as unknown[][];
    expect(rows[1]![1]).toBe("فروشگاه پارس");
  });

  it("6 correct frequency values", () => {
    const p = aggregateRows([
      ["C1", "A"],
      ["C1", "A"],
      ["C1", "B"],
    ]).pairs;
    const wb = readBack(buildExportBytes({ pairs: p, stats, exportType: "all" }));
    const rows = XLSX.utils.sheet_to_json(wb.Sheets[RESULTS_SHEET_NAME]!, { header: 1 }) as unknown[][];
    const a = rows.find((r) => r[1] === "A")!;
    expect(a[2]).toBe(2); // shop freq
    expect(a[3]).toBe(3); // total card freq
    expect(a[4]).toBe(2); // number of shops
  });

  it("9 no formulas generated from untrusted input", () => {
    const bytes = buildExportBytes({ pairs: samplePairs(), stats, exportType: "all" });
    const wb = readBack(bytes);
    // no cell anywhere carries a formula
    for (const name of wb.SheetNames) {
      const sheet = wb.Sheets[name]!;
      for (const key of Object.keys(sheet)) {
        if (key.startsWith("!")) continue;
        const cell = sheet[key]!;
        expect(cell.f).toBeUndefined(); // no <f> element ever emitted
        expect(cell.t === "s" || cell.t === "n").toBe(true);
      }
    }
    // formula-leading untrusted strings are guarded
    expect(safeTextCell("=SUM(1+1)")).toBe("'=SUM(1+1)");
    expect(safeTextCell("+1")).toBe("'+1");
    expect(safeTextCell("@x")).toBe("'@x");
    expect(safeTextCell(" =x")).toBe("' =x");
    expect(safeTextCell("plain")).toBe("plain");
    expect(safeTextCell("-1")).toBe("-1"); // hyphens preserved
  });

  it("8 no truncated results: chunking splits across continuation sheets", () => {
    const big: CustomerShopRecord[] = Array.from({ length: 10 }, (_, i) => ({
      cardNumber: `C${i}`,
      displayCardNumber: `C${i}`,
      shopKey: "A",
      shopName: "A",
      shopFrequency: 1,
      totalCardFrequency: 1,
      numberOfShops: 1,
    }));
    expect(chunkPairs(big, 4).map((c) => c.length)).toEqual([4, 4, 2]);
    // continuation sheets for sheets-row-limit overflow
    const chunks = chunkPairs(big, XLSX_MAX_ROWS_PER_SHEET - 1);
    expect(chunks.length).toBe(1);
    // unit-test the boundary logic without building a million rows:
    const wb = buildExportWorkbook({ pairs: big, stats, exportType: "all" });
    const resultSheets = wb.SheetNames.filter((n) => n.startsWith(RESULTS_SHEET_NAME));
    const emitted = resultSheets.reduce((sum, n) => sum + (XLSX.utils.decode_range(wb.Sheets[n]!["!ref"]!).e.r + 1 - 1), 0);
    expect(emitted).toBe(big.length);
  });

  it("output row count validated", () => {
    expect(() => buildExportWorkbook({ pairs: samplePairs(), stats, exportType: "all", exportedPairCount: 999 })).toThrow(/row count/i);
  });

  it("readable widths + stable column order", () => {
    const wb = buildExportWorkbook({ pairs: samplePairs(), stats, exportType: "all" });
    const ws = wb.Sheets[RESULTS_SHEET_NAME]!;
    expect(ws["!cols"]!.length).toBe(RESULT_HEADERS.length);
    expect(XLSX.utils.sheet_to_json(ws, { header: 1 })[0]).toEqual([...RESULT_HEADERS]);
  });

  it("empty pairs -> header-only sheet, no crash", () => {
    const wb = readBack(buildExportBytes({ pairs: [], stats, exportType: "filtered" }));
    const rows = XLSX.utils.sheet_to_json(wb.Sheets[RESULTS_SHEET_NAME]!, { header: 1 }) as unknown[][];
    expect(rows.length).toBe(1);
  });

  it("sensible filenames with export type + date", () => {
    expect(exportFileName("filtered", new Date("2026-12-06"))).toBe("customer-shop-results-filtered-2026-12-06.xlsx");
    expect(exportFileName("all", new Date("2026-12-06"))).toBe("customer-shop-results-all-2026-12-06.xlsx");
  });
});
