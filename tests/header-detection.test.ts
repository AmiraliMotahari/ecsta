import { describe, expect, it } from "vitest";
import { detectHeaderAndMapping, findHeaderCandidates } from "@/lib/excel/header-detection";

function grid(rows: string[][]): (r: number, c: number) => string {
  return (r, c) => rows[r]?.[c] ?? "";
}

describe("automatic header detection", () => {
  it("detects standard Persian supplied structure", () => {
    const rows = [
      ["بانک", "فروشگاه", "نوع فروشگاه", "پذیرنده", "شماره کارت", "شماره سریال تراکنش", "شماره پیگیری", "شماره ترمینال", "مبلغ", "حساب بانکی", "تاریخ", "توضیحات"],
      ["x", "Shop A", "t", "a", "0600", "s", "p", "t", "1", "b", "d", "n"],
    ];
    const info = detectHeaderAndMapping(grid(rows), rows.length, 12, "حداکثر 1000000 رکورد", ["حداکثر 1000000 رکورد"]);
    expect(info.confidence).toBe("high");
    expect(info.mapping).toEqual({ cardColumn: 4, shopColumn: 1 });
    expect(info.headerRow).toBe(0);
  });

  it("does not hardcode sheet name / column positions; different arrangement", () => {
    const rows = [
      ["Shop Name", "Bank", "Card Number"],
      ["Shop A", "b", "0600"],
    ];
    const info = detectHeaderAndMapping(grid(rows), rows.length, 3, "Whatever Sheet", ["Whatever Sheet"]);
    expect(info.mapping).toEqual({ cardColumn: 2, shopColumn: 0 });
  });

  it("finds header row when there are title rows above", () => {
    const rows = [
      ["Report generated", ""],
      ["", ""],
      ["شماره کارت", "فروشگاه"],
      ["0600", "Shop A"],
    ];
    const info = detectHeaderAndMapping(grid(rows), rows.length, 2, "S", ["S"]);
    expect(info.headerRow).toBe(2);
    expect(info.mapping).toEqual({ cardColumn: 0, shopColumn: 1 });
  });

  it("handles invisible Unicode in headers (U+200E/U+200F)", () => {
    const rows = [["\u200Eشماره کارت\u200F", "\u200Eفروشگاه\u200F"], ["0600", "Shop A"]];
    const info = detectHeaderAndMapping(grid(rows), 2, 2, "S", ["S"]);
    expect(info.confidence).toBe("high");
    expect(info.mapping).toEqual({ cardColumn: 0, shopColumn: 1 });
  });

  it("missing required column -> not confident, reasons reported", () => {
    const rows = [["شماره کارت", "تاریخ"], ["0600", "d"]];
    const info = detectHeaderAndMapping(grid(rows), 2, 2, "S", ["S"]);
    expect(info.confidence).not.toBe("high");
    expect(info.mapping).toBeNull();
    expect(info.reasons.length).toBeGreaterThan(0);
  });

  it("ambiguous/duplicate headers -> low confidence, ask user", () => {
    const rows = [
      ["شماره کارت", "فروشگاه", "فروشگاه"],
      ["0600", "A", "B"],
    ];
    const info = detectHeaderAndMapping(grid(rows), 2, 3, "S", ["S"]);
    expect(info.duplicateHeaders).toContain("فروشگاه");
    expect(info.confidence).toBe("low");
  });

  it("duplicate card headers -> not confidently mapped", () => {
    const rows = [
      ["شماره کارت", "فروشگاه", "شماره کارت"],
      ["0600", "A", "0601"],
    ];
    const info = detectHeaderAndMapping(grid(rows), 2, 3, "S", ["S"]);
    expect(info.confidence).not.toBe("high");
  });

  it("empty worksheet -> no mapping", () => {
    const info = detectHeaderAndMapping(() => "", 0, 0, "S", ["S"]);
    expect(info.mapping).toBeNull();
    expect(info.confidence).toBe("none");
  });

  it("provides availableColumns for manual mapping + samples", () => {
    const rows = [["Foo", "Bar"], ["1", "2"], ["3", "4"]];
    const info = detectHeaderAndMapping(grid(rows), 3, 2, "S", ["S"]);
    expect(info.availableColumns.length).toBe(2);
    expect(info.availableColumns[0]!.header).toBe("Foo");
    expect(info.availableColumns[0]!.samples).toEqual(["1", "3"]);
    expect(info.confidence).toBe("none"); // unknown headers
  });
});

describe("findHeaderCandidates", () => {
  it("ranks rows containing both required headers highest", () => {
    const rows = [
      ["title", "", ""],
      ["شماره کارت", "فروشگاه", "تاریخ"],
      ["0600", "A", "d"],
    ];
    const cands = findHeaderCandidates(grid(rows), rows.length, 3);
    expect(cands[0]!.headerRow).toBe(1);
    expect(cands[0]!.score).toBeGreaterThan(3);
  });
});
