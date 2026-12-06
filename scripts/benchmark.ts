/**
 * Synthetic benchmark dataset generator + benchmark.
 * NOT committed with data; generates in memory. No real customer data.
 * Run: bun run bench   (sizes via BENCH_SIZES=10000,100000,...)
 */
import { performance } from "node:perf_hooks";
import * as XLSX from "xlsx";
import { readWorkbook, type Worksheet } from "../src/lib/excel/workbook-reader";
import { TransactionAggregator } from "../src/lib/excel/aggregation";
import { filterPairs } from "../src/lib/excel/filtering";
import { buildExportBytes } from "../src/lib/excel/export";

const SIZES = (process.env.BENCH_SIZES ?? "10000,100000,500000,1000000")
  .split(",")
  .map((s) => Number(s.trim()))
  .filter((n) => Number.isFinite(n) && n > 0);

// SheetJS CE workbook generation is itself slow; cap the xlsx-roundtrip parse
// benchmark at sizes that generate reliably. Aggregation is benchmarked at all sizes.
const PARSE_MAX_N = Number(process.env.BENCH_PARSE_MAX ?? 100_000);

const SHOPS = [
  "فروشگاه یک", "فروشگاه دو", "Shop C", "فروشگاه چهار", "Store Five",
  "فروشگاه شش", "Shop G", "فروشگاه هشت", "Store Nine", "فروشگاه ده",
];

const HEADERS = ["بانک", "فروشگاه", "نوع فروشگاه", "پذیرنده", "شماره کارت", "شماره سریال تراکنش", "شماره پیگیری", "شماره ترمینال", "مبلغ", "حساب بانکی", "تاریخ", "توضیحات"];

let seed = 123456789;
function rnd(): number {
  seed = (seed * 1103515245 + 12345) % 2 ** 31;
  return seed / 2 ** 31;
}

/** Synthetic ids only. Realistic variations: missing, repeated, masked, Persian digits, invisible. */
export function syntheticCard(i: number, r: number): string {
  if (r < 0.05) return "";
  if (r < 0.08) return "   ";
  const base = 1000000000 + Math.floor(rnd() * Math.max(1, Math.floor(i * 0.15)) + (i < 100 ? i : 0));
  const id = String(base).padStart(10, "0");
  const variant = rnd();
  if (variant < 0.1) return `\u200E${id}\u200F`;
  if (variant < 0.2) return `${id.slice(0, 4)}-##-${id.slice(4)}`;
  if (variant < 0.3) return id.replace(/\d/g, (d) => "۰۱۲۳۴۵۶۷۸۹"[Number(d)]!);
  return id;
}

export function generateRows(n: number): (string | number)[][] {
  const rows: (string | number)[][] = [HEADERS];
  for (let i = 0; i < n; i++) {
    const shop = rnd() < 0.04 ? "" : SHOPS[Math.floor(rnd() * SHOPS.length)]!;
    rows.push(["bank", shop, "type", "acquirer", syntheticCard(i, rnd()), `S${i}`, `T${i}`, `Term${i % 100}`, Math.floor(rnd() * 1e6), `acct${i % 1000}`, "2026-01-01", "note"]);
  }
  return rows;
}

export function generateWorkbookBuffer(n: number): ArrayBuffer {
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet(generateRows(n));
  XLSX.utils.book_append_sheet(wb, ws, "حداکثر 1000000 رکورد");
  return XLSX.write(wb, { type: "array", bookType: "xlsx", compression: true }) as ArrayBuffer;
}

function ms(t0: number): number {
  return Math.round((performance.now() - t0) * 100) / 100;
}
function rss(): number {
  return Math.round(process.memoryUsage().rss / 1048576);
}

function aggregateSheet(sheet: Worksheet) {
  const agg = new TransactionAggregator();
  for (let r = 1; r < sheet.rowCount; r++) {
    if (sheet.rowIsEmpty(r)) continue;
    agg.add(sheet.cellText(r, 4), sheet.cellText(r, 1));
  }
  return agg.finish();
}

function main() {
  console.log(`runtime node-compat ${process.version} · platform ${process.platform} ${process.arch}`);
  console.log(`memory at start: rss=${rss()} MiB`);
  console.log("Note: measured in Node (not a browser). Verify in Chrome/Edge for the documented desktop target; no universal-support claim.");

  for (const n of SIZES) {
    seed = 123456789;
    const memBefore = process.memoryUsage().rss;

    // ---------- aggregation on synthetic in-memory rows ----------
    const rows = generateRows(n);
    const agg = new TransactionAggregator();
    let t = performance.now();
    for (let i = 1; i < rows.length; i++) {
      const row = rows[i]!;
      agg.add(String(row[4] ?? ""), String(row[1] ?? ""));
    }
    const out = agg.finish();
    const aggMs = ms(t);

    t = performance.now();
    const filtered = filterPairs(out.pairs, { shopKeys: [], cardQuery: "0000000" });
    const filterMs = ms(t);

    t = performance.now();
    const bytes = buildExportBytes({ pairs: out.pairs, stats: out.stats, exportType: "all" });
    const exportMs = ms(t);

    let parseMs: number | null = null;
    // ---------- xlsx round-trip parsing (SheetJS) where generation is reliable ----------
    if (n <= PARSE_MAX_N) {
      const buf = generateWorkbookBuffer(n);
      t = performance.now();
      const wb = readWorkbook(buf, "bench.xlsx");
      const sheet = wb.sheet(wb.sheetNames[0]!)!;
      const out2 = aggregateSheet(sheet);
      parseMs = ms(t);
      void out2;
    }

    const memPeak = Math.max(memBefore, process.memoryUsage().rss);
    console.log(
      `n=${n} pairs=${out.pairs.length} ` +
        `aggregate=${aggMs}ms filter=${filterMs}ms(f=${filtered.length}) export=${exportMs}ms ` +
        `${parseMs !== null ? `xlsx-parse+aggregate=${parseMs}ms ` : ""}` +
        `out=${Math.round(bytes.byteLength / 1024)}KiB rss≈${Math.round(memPeak / 1048576)}MiB`,
    );
  }
}

main();
