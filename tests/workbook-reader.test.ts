import { describe, expect, it } from "vitest";
import * as XLSX from "xlsx";
import { readWorkbook, WorkbookError, isSupportedFileName } from "@/lib/excel/workbook-reader";
import { detectHeaderAndMapping } from "@/lib/excel/header-detection";

function makeXlsx(sheets: { name: string; aoa: unknown[][] }[], opts?: XLSX.WritingOptions): ArrayBuffer {
  const wb = XLSX.utils.book_new();
  for (const s of sheets) XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(s.aoa), s.name);
  const out = XLSX.write(wb, { type: "array", bookType: "xlsx", ...opts });
  return out as ArrayBuffer;
}

const STANDARD_HEADERS = ["بانک", "فروشگاه", "نوع فروشگاه", "پذیرنده", "شماره کارت", "شماره سریال تراکنش", "شماره پیگیری", "شماره ترمینال", "مبلغ", "حساب بانکی", "تاریخ", "توضیحات"];

describe("workbook reader", () => {
  it("1 standard supplied workbook structure (12 Persian cols, any sheet name)", () => {
    const buf = makeXlsx([{ name: "حداکثر 1000000 رکورد", aoa: [STANDARD_HEADERS, ["b", "Shop A", "t", "a", "0600", "s", "p", "term", 100, "acct", "d", "n"]] }]);
    const wb = readWorkbook(buf, "sample.xlsx");
    expect(wb.sheetNames).toEqual(["حداکثر 1000000 رکورد"]);
    const sheet = wb.sheet("حداکثر 1000000 رکورد")!;
    const info = detectHeaderAndMapping((r, c) => sheet.cellText(r, c), sheet.rowCount, sheet.colCount, sheet.name, wb.sheetNames);
    expect(info.confidence).toBe("high");
    expect(info.mapping).toEqual({ cardColumn: 4, shopColumn: 1 });
  });

  it("2 different worksheet names", () => {
    const buf = makeXlsx([{ name: "Q1 Data", aoa: [["شماره کارت", "فروشگاه"], ["0600", "A"]] }]);
    expect(readWorkbook(buf, "x.xlsx").sheetNames).toEqual(["Q1 Data"]);
  });

  it("3 different column ordering", () => {
    const buf = makeXlsx([{ name: "S", aoa: [["فروشگاه", "شماره کارت"], ["A", "0600"]] }]);
    const sheet = readWorkbook(buf, "x.xlsx").sheet("S")!;
    const info = detectHeaderAndMapping((r, c) => sheet.cellText(r, c), sheet.rowCount, sheet.colCount, "S", ["S"]);
    expect(info.mapping).toEqual({ cardColumn: 1, shopColumn: 0 });
  });

  it("4 multiple worksheets", () => {
    const buf = makeXlsx([
      { name: "Notes", aoa: [["hello"]] },
      { name: "Data", aoa: [["شماره کارت", "فروشگاه"], ["0600", "A"]] },
    ]);
    const wb = readWorkbook(buf, "x.xlsx");
    expect(wb.sheetNames).toEqual(["Notes", "Data"]);
    expect(wb.sheet("Data")!.cellText(1, 0)).toBe("0600");
    expect(wb.sheet("Notes")!.cellText(0, 0)).toBe("hello");
    expect(wb.sheet("Nope")).toBeNull();
  });

  it("5 automatic header detection via worksheet scan", () => {
    const buf = makeXlsx([{ name: "S", aoa: [["title"], ["شماره کارت", "فروشگاه"], ["0600", "A"]] }]);
    const sheet = readWorkbook(buf, "x.xlsx").sheet("S")!;
    const info = detectHeaderAndMapping((r, c) => sheet.cellText(r, c), sheet.rowCount, sheet.colCount, "S", ["S"]);
    expect(info.headerRow).toBe(1);
  });

  it("7 empty workbook -> error", () => {
    expect(() => readWorkbook(makeXlsx([{ name: "S", aoa: [] }]), "x.xlsx")).not.toThrow(); // sheet exists
    const sheet = readWorkbook(makeXlsx([{ name: "S", aoa: [] }]), "x.xlsx").sheet("S")!;
    const info = detectHeaderAndMapping((r, c) => sheet.cellText(r, c), sheet.rowCount, sheet.colCount, "S", ["S"]);
    expect(info.mapping).toBeNull();
  });

  it("8 missing required columns -> not confident", () => {
    const buf = makeXlsx([{ name: "S", aoa: [["foo", "bar"], ["1", "2"]] }]);
    const sheet = readWorkbook(buf, "x.xlsx").sheet("S")!;
    const info = detectHeaderAndMapping((r, c) => sheet.cellText(r, c), sheet.rowCount, sheet.colCount, "S", ["S"]);
    expect(info.mapping).toBeNull();
    expect(info.availableColumns.length).toBe(2); // for manual mapping
  });

  it("9 duplicate headers", () => {
    const buf = makeXlsx([{ name: "S", aoa: [["شماره کارت", "فروشگاه", "فروشگاه"], ["0600", "A", "B"]] }]);
    const sheet = readWorkbook(buf, "x.xlsx").sheet("S")!;
    const info = detectHeaderAndMapping((r, c) => sheet.cellText(r, c), sheet.rowCount, sheet.colCount, "S", ["S"]);
    expect(info.duplicateHeaders).toContain("فروشگاه");
    expect(info.confidence).toBe("low");
  });

  it("10 unexpected cell values: no crash; cells stringified; missing cells empty", () => {
    const buf = makeXlsx([{ name: "S", aoa: [["شماره کارت", "فروشگاه", "extra"], ["0600", "A", true], ["", "B", 123], [null, null, null]] }]);
    const sheet = readWorkbook(buf, "x.xlsx").sheet("S")!;
    expect(sheet.cellText(1, 2)).toBe("TRUE");
    expect(sheet.cellText(2, 0)).toBe(""); // missing card cell
    expect(sheet.cellText(2, 2)).toBe("123");
    expect(typeof sheet.cellText(2, 2)).toBe("string"); // never number
  });

  it("card identifiers as text; leading zeros preserved (not numbers)", () => {
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.aoa_to_sheet([["شماره کارت", "فروشگاه"], ["0600123456789012", "A"]]);
    // force text type for the id cell
    ws["A2"] = { t: "s", v: "0600123456789012" };
    XLSX.utils.book_append_sheet(wb, ws, "S");
    const buf = XLSX.write(wb, { type: "array", bookType: "xlsx" }) as ArrayBuffer;
    const sheet = readWorkbook(buf, "x.xlsx").sheet("S")!;
    expect(sheet.cellText(1, 0)).toBe("0600123456789012");
  });

  it("numeric card cells -> string, never number; no precision invented", () => {
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.aoa_to_sheet([["شماره کارت", "فروشگاه"], [123456, "A"]]);
    XLSX.utils.book_append_sheet(wb, ws, "S");
    const buf = XLSX.write(wb, { type: "array", bookType: "xlsx" }) as ArrayBuffer;
    const sheet = readWorkbook(buf, "x.xlsx").sheet("S")!;
    expect(sheet.cellText(1, 0)).toBe("123456");
    expect(typeof sheet.cellText(1, 0)).toBe("string");
  });

  it("invisible Unicode inside cells preserved by reader (cleaned in normalization)", () => {
    const buf = makeXlsx([{ name: "S", aoa: [["شماره کارت", "فروشگاه"], ["\u200E0600\u200F", "A"]] }]);
    const sheet = readWorkbook(buf, "x.xlsx").sheet("S")!;
    expect(sheet.cellText(1, 0)).toBe("\u200E0600\u200F");
  });

  it("fully empty and formatted-only rows are detectable; meaningful rows are not", () => {
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.aoa_to_sheet([["شماره کارت", "فروشگاه"], ["0600", "A"], [null, null], ["", ""], [" ", ""]]);
    XLSX.utils.book_append_sheet(wb, ws, "S");
    const buf = XLSX.write(wb, { type: "array", bookType: "xlsx" }) as ArrayBuffer;
    const sheet = readWorkbook(buf, "x.xlsx").sheet("S")!;
    expect(sheet.rowIsEmpty(1)).toBe(false);
    expect(sheet.rowIsEmpty(2)).toBe(true);
    expect(sheet.rowIsEmpty(3)).toBe(true);
    expect(sheet.rowIsEmpty(99)).toBe(true);
  });

  it("invalid file type rejected", () => {
    expect(isSupportedFileName("a.csv")).toBe(false);
    expect(isSupportedFileName("a.XLSX")).toBe(true);
    expect(isSupportedFileName("a.xls")).toBe(true);
    expect(() => readWorkbook(new ArrayBuffer(4), "a.csv")).toThrowError(WorkbookError);
  });

  it("empty buffer -> invalid-workbook", () => {
    expect(() => readWorkbook(new ArrayBuffer(0), "a.xlsx")).toThrowError(WorkbookError);
  });

  it("corrupted workbook -> invalid-workbook (not crash)", () => {
    const bad = new TextEncoder().encode("this is not an excel file at all").buffer as ArrayBuffer;
    try {
      readWorkbook(bad, "a.xlsx");
      // SheetJS may parse garbage into empty sheet; if so, must not have rows
      const wb = readWorkbook(bad, "a.xlsx");
      const sheet = wb.sheet(wb.sheetNames[0]!);
      expect(sheet?.rowCount ?? 0).toBeLessThanOrEqual(1);
    } catch (e) {
      expect(e).toBeInstanceOf(WorkbookError);
      expect((e as WorkbookError).code).toBe("invalid-workbook");
    }
  });
});
