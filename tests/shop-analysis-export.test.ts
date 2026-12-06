import { describe, expect, it } from "vitest";
import * as XLSX from "xlsx";
import {
  buildShopAnalysisExport,
  buildShopAnalysisExportBytes,
  buildShopAnalysisExportWorkbook,
  chunkRows,
  CUSTOMER_OTHER_SHOP_HEADERS,
  CUSTOMER_OTHER_SHOPS_SHEET_NAME,
  OTHER_SHOP_HEADERS,
  OTHER_SHOPS_SHEET_NAME,
  SHOP_CUSTOMER_HEADERS,
  SHOP_CUSTOMERS_SHEET_NAME,
  SHOP_EXPORT_TYPE,
  SHOP_SUMMARY_SHEET_NAME,
  shopAnalysisExportFileName,
  type ShopAnalysisExportInput,
} from "@/lib/excel/shop-analysis-export";
import type { OtherShopSummary, ShopCustomerEntry } from "@/lib/excel/shop-analysis";
import { ExportRequestSchema, ExportShopAnalysisRequestSchema } from "@/schemas/worker-messages";
import { XLSX_MAX_ROWS_PER_SHEET } from "@/lib/excel/limits";

const NOW = new Date("2026-01-02T03:04:05.000Z");

function entry(over: Partial<ShopCustomerEntry> = {}): ShopCustomerEntry {
  return {
    cardNumber: "C1",
    displayCardNumber: "C1",
    shopFrequency: 3,
    totalCardFrequency: 7,
    numberOfShops: 4,
    otherShops: [{ shopKey: "Shop B", shopName: "Shop B", shopFrequency: 2 }],
    otherShopCount: 1,
    ...over,
  };
}

function summary(over: Partial<OtherShopSummary> = {}): OtherShopSummary {
  return { shopKey: "Shop B", shopName: "Shop B", customerCount: 2, totalShopFrequency: 3, shareOfAnalyzedCustomers: 2 / 3, ...over };
}

function input(over: Partial<ShopAnalysisExportInput> = {}): ShopAnalysisExportInput {
  return {
    shopKey: "Shop A",
    shopName: "Shop A",
    totalShopTransactions: 7,
    uniqueCustomers: 3,
    analyzedCustomerCount: 1,
    customersWithNoOtherShops: 0,
    metric: "shopFrequency",
    limit: 25,
    customers: [entry()],
    otherShops: [summary()],
    sourceFileName: "book.xlsx",
    sourceSheetName: "Sheet1",
    now: NOW,
    ...over,
  };
}

function sheetRows(ws: XLSX.WorkSheet): (string | number | undefined)[][] {
  return XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: undefined }) as (string | number | undefined)[][];
}

function allCells(wb: XLSX.WorkBook): XLSX.CellObject[] {
  const cells: XLSX.CellObject[] = [];
  for (const name of wb.SheetNames) {
    const ws = wb.Sheets[name]!;
    for (const key of Object.keys(ws)) {
      if (key.startsWith("!")) continue;
      cells.push(ws[key] as XLSX.CellObject);
    }
  }
  return cells;
}

describe("buildShopAnalysisExportWorkbook", () => {
  it("sheet names, stable order, headers", () => {
    const { workbook } = buildShopAnalysisExportWorkbook(input());
    expect(workbook.SheetNames).toEqual([
      SHOP_CUSTOMERS_SHEET_NAME,
      OTHER_SHOPS_SHEET_NAME,
      CUSTOMER_OTHER_SHOPS_SHEET_NAME,
      SHOP_SUMMARY_SHEET_NAME,
    ]);
    expect(SHOP_CUSTOMERS_SHEET_NAME).toBe("Shop Customers");
    expect(OTHER_SHOPS_SHEET_NAME).toBe("Other Shops");
    expect(CUSTOMER_OTHER_SHOPS_SHEET_NAME).toBe("Customer Other Shops");
    expect(SHOP_SUMMARY_SHEET_NAME).toBe("Summary");
    expect([...SHOP_CUSTOMER_HEADERS]).toEqual(["Card Number", "Shop Frequency", "Total Card Frequency", "Number of Shops", "Other Shops"]);
    expect([...OTHER_SHOP_HEADERS]).toEqual(["Shop Name", "Customer Count", "Total Shop Frequency", "Share of Analyzed Customers"]);
    expect([...CUSTOMER_OTHER_SHOP_HEADERS]).toEqual(["Card Number", "Other Shop", "Shop Frequency"]);
    expect(sheetRows(workbook.Sheets[SHOP_CUSTOMERS_SHEET_NAME]!)[0]).toEqual([...SHOP_CUSTOMER_HEADERS]);
    expect(sheetRows(workbook.Sheets[OTHER_SHOPS_SHEET_NAME]!)[0]).toEqual([...OTHER_SHOP_HEADERS]);
    expect(sheetRows(workbook.Sheets[CUSTOMER_OTHER_SHOPS_SHEET_NAME]!)[0]).toEqual([...CUSTOMER_OTHER_SHOP_HEADERS]);
  });

  it("Shop Customers rows: values + displayed order preserved", () => {
    const customers = [
      entry({ cardNumber: "A", displayCardNumber: "A", shopFrequency: 5 }),
      entry({ cardNumber: "B", displayCardNumber: "B", shopFrequency: 1 }),
    ];
    const { workbook } = buildShopAnalysisExportWorkbook(input({ customers, analyzedCustomerCount: 2 }));
    const rows = sheetRows(workbook.Sheets[SHOP_CUSTOMERS_SHEET_NAME]!);
    expect(rows.slice(1).map((r) => r[0])).toEqual(["A", "B"]); // order not re-sorted
    expect(rows[1]).toEqual(["A", 5, 7, 4, 1]);
  });

  it("Other Shops rows + share; order preserved", () => {
    const otherShops = [summary({ shopName: "Z", customerCount: 1 }), summary({ shopName: "A", customerCount: 9, totalShopFrequency: 10, shareOfAnalyzedCustomers: 0.9 })];
    const { workbook } = buildShopAnalysisExportWorkbook(input({ otherShops }));
    const rows = sheetRows(workbook.Sheets[OTHER_SHOPS_SHEET_NAME]!);
    expect(rows.slice(1).map((r) => r[0])).toEqual(["Z", "A"]); // order not re-sorted
    expect(rows[1]).toEqual(["Z", 1, 3, 2 / 3]);
    expect(rows[2]).toEqual(["A", 9, 10, 0.9]);
  });

  it("Customer Other Shops flattened: customer order + inner order; customer with none omitted here", () => {
    const customers = [
      entry({ displayCardNumber: "C1", otherShops: [
        { shopKey: "Shop B", shopName: "Shop B", shopFrequency: 2 },
        { shopKey: "Shop C", shopName: "Shop C", shopFrequency: 1 },
      ], otherShopCount: 2 }),
      entry({ displayCardNumber: "C2", otherShops: [], otherShopCount: 0 }),
      entry({ displayCardNumber: "C3", otherShops: [{ shopKey: "Shop Z", shopName: "Shop Z", shopFrequency: 4 }], otherShopCount: 1 }),
    ];
    const { workbook, exportedRowCount } = buildShopAnalysisExportWorkbook(input({ customers, analyzedCustomerCount: 3 }));
    const rows = sheetRows(workbook.Sheets[CUSTOMER_OTHER_SHOPS_SHEET_NAME]!);
    expect(rows.slice(1)).toEqual([
      ["C1", "Shop B", 2],
      ["C1", "Shop C", 1],
      ["C3", "Shop Z", 4],
    ]);
    // C2 still present in Shop Customers
    expect(sheetRows(workbook.Sheets[SHOP_CUSTOMERS_SHEET_NAME]!).some((r) => r[0] === "C2")).toBe(true);
    // exportedRowCount = customers + otherShops + flattened
    expect(exportedRowCount).toBe(3 + 1 + 3);
  });

  it("Summary sheet values + injected timestamp", () => {
    const { workbook } = buildShopAnalysisExportWorkbook(input({
      shopName: "فروشگاه نان", shopKey: "فروشگاه نان", totalShopTransactions: 7, uniqueCustomers: 3,
      analyzedCustomerCount: 1, customersWithNoOtherShops: 1, metric: "totalCardFrequency", limit: "all",
    }));
    const kv = new Map(sheetRows(workbook.Sheets[SHOP_SUMMARY_SHEET_NAME]!).slice(1).map((r) => [r[0], r[1]]));
    expect(kv.get("Export type")).toBe(SHOP_EXPORT_TYPE);
    expect(kv.get("Selected shop")).toBe("فروشگاه نان");
    expect(kv.get("Selected shop key")).toBe("فروشگاه نان");
    expect(kv.get("Total transactions at shop")).toBe(7);
    expect(kv.get("Customers with valid card at shop")).toBe(3);
    expect(kv.get("Analyzed customer count")).toBe(1);
    expect(kv.get("Ranking metric")).toBe("Total transactions (all shops)");
    expect(kv.get("Top customers limit")).toBe("All");
    expect(kv.get("Customers with no other shops")).toBe(1);
    expect(kv.get("Exported customers")).toBe(1);
    expect(kv.get("Exported other shops")).toBe(1);
    expect(kv.get("Exported customer-other-shop rows")).toBe(1);
    expect(kv.get("Export date")).toBe(NOW.toISOString());
    expect(kv.get("Source file")).toBe("book.xlsx");
    expect(kv.get("Source worksheet")).toBe("Sheet1");
  });

  it("ranking metric + top-N limit labels", () => {
    const kv1 = new Map(sheetRows(buildShopAnalysisExportWorkbook(input({ metric: "shopFrequency", limit: 10 })).workbook.Sheets[SHOP_SUMMARY_SHEET_NAME]!).slice(1).map((r) => [r[0], r[1]]));
    expect(kv1.get("Ranking metric")).toBe("Frequency at selected shop");
    expect(kv1.get("Top customers limit")).toBe("10");
  });

  it("CARD IDS are verbatim text; preserved leading zeros, masked, hyphens, Persian digits", () => {
    const customers = [
      entry({ cardNumber: "00123", displayCardNumber: "00123" }),
      entry({ cardNumber: "6000-##-1234", displayCardNumber: "6000-##-1234" }),
      entry({ cardNumber: "123", displayCardNumber: "۱۲۳" }), // display original Persian digits
      entry({ cardNumber: "X", displayCardNumber: "=SUM(1,2)" }), // formula-leading card stays literal string
    ];
    const { workbook } = buildShopAnalysisExportWorkbook(input({ customers, analyzedCustomerCount: customers.length }));
    const ws = workbook.Sheets[SHOP_CUSTOMERS_SHEET_NAME]!;
    const vals = sheetRows(ws).slice(1).map((r) => r[0]);
    expect(vals).toEqual(["00123", "6000-##-1234", "۱۲۳", "=SUM(1,2)"]);
    // cell type string, no formula, text format
    for (const r of [1, 2, 3, 4]) {
      const cell = ws[XLSX.utils.encode_cell({ r, c: 0 })] as XLSX.CellObject;
      expect(cell.t).toBe("s");
      expect(cell.f).toBeUndefined();
      expect(cell.z).toBe("@");
    }
  });

  it("NO executable formulas anywhere; untrusted shop names guarded", () => {
    const evil = ["=1+1", "+1", "@cmd", "\t=x", "\n=x", " =x", "=HYPERLINK(\"http://x\",\"y\")"];
    const customers = evil.map((n, i) => entry({
      cardNumber: `C${i}`, displayCardNumber: `C${i}`,
      otherShops: [{ shopKey: `k${i}`, shopName: n, shopFrequency: 1 }], otherShopCount: 1,
    }));
    const otherShops = evil.map((n, i) => summary({ shopKey: `k${i}`, shopName: n, customerCount: 1, totalShopFrequency: 1, shareOfAnalyzedCustomers: 0.1 }));
    const { workbook } = buildShopAnalysisExportWorkbook(input({ shopName: "=evil", shopKey: "=evil", customers, otherShops, analyzedCustomerCount: customers.length, sourceFileName: "=evil.xlsx" }));
    const cells = allCells(workbook);
    expect(cells.length).toBeGreaterThan(0);
    for (const c of cells) expect(c.f).toBeUndefined(); // no <f>
    // string cells are t:"s"; numeric are t:"n"
    for (const c of cells) expect(["s", "n"]).toContain(c.t);
    // formula-leading text neutralized with leading apostrophe (shop names + summary strings)
    const shopCells = sheetRows(workbook.Sheets[OTHER_SHOPS_SHEET_NAME]!).slice(1).map((r) => String(r[0]));
    for (const v of shopCells) expect(v.startsWith("'") || !/^\s*[=+@\t\r\n]/.test(v)).toBe(true);
  });

  it("Persian shop names preserved", () => {
    const { workbook } = buildShopAnalysisExportWorkbook(input({
      shopName: "فروشگاه نان", shopKey: "فروشگاه نان",
      otherShops: [summary({ shopName: "فروشگاه شیر", shopKey: "فروشگاه شیر" })],
      customers: [entry({ otherShops: [{ shopKey: "فروشگاه شیر", shopName: "فروشگاه شیر", shopFrequency: 1 }], otherShopCount: 1 })],
    }));
    expect(sheetRows(workbook.Sheets[OTHER_SHOPS_SHEET_NAME]!)[1]![0]).toBe("فروشگاه شیر");
    expect(sheetRows(workbook.Sheets[CUSTOMER_OTHER_SHOPS_SHEET_NAME]!)[1]![1]).toBe("فروشگاه شیر");
  });

  it("does not mutate inputs", () => {
    const inp = input({ customers: [entry({ otherShops: [{ shopKey: "Shop B", shopName: "Shop B", shopFrequency: 2 }] })], otherShops: [summary()] });
    const before = JSON.stringify(inp);
    buildShopAnalysisExportWorkbook(inp);
    expect(JSON.stringify(inp)).toBe(before);
  });

  it("empty analysis -> header-only sheets + valid empty counts", () => {
    const { workbook, exportedRowCount } = buildShopAnalysisExportWorkbook(input({ customers: [], otherShops: [], analyzedCustomerCount: 0, customersWithNoOtherShops: 0 }));
    expect(exportedRowCount).toBe(0);
    expect(sheetRows(workbook.Sheets[SHOP_CUSTOMERS_SHEET_NAME]!).length).toBe(1);
    expect(sheetRows(workbook.Sheets[OTHER_SHOPS_SHEET_NAME]!).length).toBe(1);
    expect(sheetRows(workbook.Sheets[CUSTOMER_OTHER_SHOPS_SHEET_NAME]!).length).toBe(1);
    expect(workbook.Sheets[SHOP_SUMMARY_SHEET_NAME]).toBeDefined();
  });
});

describe("chunkRows (no silent truncation)", () => {
  it("chunks preserving order + count; empty -> one empty chunk", () => {
    const rows = Array.from({ length: 5 }, (_, i) => i);
    expect(chunkRows(rows, 2)).toEqual([[0, 1], [2, 3], [4]]);
    expect(chunkRows([], 2)).toEqual([[]]);
    expect(chunkRows(rows).flat()).toEqual(rows);
    expect(() => chunkRows(rows, 0)).toThrow();
    expect(chunkRows(rows, 2).flat().length).toBe(rows.length);
  });

  it("default per-sheet cap = XLSX_MAX_ROWS_PER_SHEET - 1", () => {
    const rows = Array.from({ length: XLSX_MAX_ROWS_PER_SHEET + 10 }, (_, i) => i);
    const chunks = chunkRows(rows);
    expect(chunks.length).toBe(2);
    expect(chunks[0]!.length).toBe(XLSX_MAX_ROWS_PER_SHEET - 1);
    expect(chunks.flat().length).toBe(rows.length); // nothing dropped
  });
});

describe("serialization", () => {
  it("buildShopAnalysisExportBytes -> readable XLSX; round-trip text ids", () => {
    const bytes = buildShopAnalysisExportBytes(input({ customers: [entry({ cardNumber: "00123", displayCardNumber: "00123" })] }));
    expect(bytes).toBeInstanceOf(Uint8Array);
    expect(bytes.length).toBeGreaterThan(0);
    const wb = XLSX.read(bytes, { type: "array" });
    expect(wb.SheetNames).toContain(SHOP_CUSTOMERS_SHEET_NAME);
    expect(sheetRows(wb.Sheets[SHOP_CUSTOMERS_SHEET_NAME]!)[1]![0]).toBe("00123");
  });

  it("buildShopAnalysisExport reports exact emitted count", () => {
    const r = buildShopAnalysisExport(input());
    expect(r.exportedRowCount).toBe(1 + 1 + 1); // customer + other shop + flattened
    expect(r.bytes).toBeInstanceOf(Uint8Array);
  });

  it("filename", () => {
    expect(shopAnalysisExportFileName(NOW)).toBe("shop-cross-shopping-2026-01-02.xlsx");
  });
});

describe("export worker schema (export-shop-analysis)", () => {
  const base = {
    type: "export-shop-analysis", requestId: "r1", shopKey: "Shop A", shopName: "Shop A",
    totalShopTransactions: 7, uniqueCustomers: 3, analyzedCustomerCount: 1, customersWithNoOtherShops: 0,
    metric: "shopFrequency", limit: 25,
    customers: [entry()], otherShops: [summary()], fileName: "x.xlsx",
  };

  it("accepts valid payload", () => {
    expect(ExportShopAnalysisRequestSchema.safeParse(base).success).toBe(true);
    expect(ExportRequestSchema.safeParse(base).success).toBe(true);
    expect(ExportRequestSchema.safeParse({ ...base, limit: "all" }).success).toBe(true);
  });

  it("rejects invalid", () => {
    expect(ExportShopAnalysisRequestSchema.safeParse({ ...base, metric: "nope" }).success).toBe(false);
    expect(ExportShopAnalysisRequestSchema.safeParse({ ...base, totalShopTransactions: -1 }).success).toBe(false);
    expect(ExportShopAnalysisRequestSchema.safeParse({ ...base, customers: [{ cardNumber: "x" }] }).success).toBe(false);
    expect(ExportShopAnalysisRequestSchema.safeParse({ ...base, otherShops: [{ shopKey: "k" }] }).success).toBe(false);
    expect(ExportShopAnalysisRequestSchema.safeParse({ ...base, customers: [{ ...entry(), shopFrequency: 1.5 }] }).success).toBe(false);
  });

  it("existing 'export' variant still valid", () => {
    const stats = { totalRows: 0, rowsWithValidCard: 0, rowsWithMissingCard: 0, rowsWithMissingShop: 0, uniqueCards: 0, uniqueShops: 0, uniquePairs: 0, customersWithMultipleTransactions: 0, customersAtMultipleShops: 0 };
    expect(ExportRequestSchema.safeParse({ type: "export", requestId: "r", pairs: [], stats, exportType: "all", fileName: "x.xlsx" }).success).toBe(true);
  });
});
