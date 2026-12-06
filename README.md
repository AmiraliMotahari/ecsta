# Customer–Shop Excel Transaction Analyzer

Single-purpose, privacy-first web app. Upload a transaction workbook (`.xlsx`, `.xls` where supported), map columns, aggregate **customer card ↔ shop** frequencies, filter, inspect customers, and export `.xlsx`. **Everything runs in your browser** — no server upload, no persistence, no accounts, no database.

Next.js App Router · React · TypeScript strict · Tailwind v4 · shadcn/ui (base-nova) · SheetJS CE `xlsx@0.20.3` · Zod · Web Workers · Vitest.

## What it does

- **Auto-detects** worksheet + required columns (`شماره کارت` card / `فروشگاه` shop; many aliases; Persian/Arabic-insensitive matching; invisible Unicode stripped). Nothing hardcodes sheet name, header row, or column position. **Never guesses** a required column — if not confidently mapped it stops and offers **manual mapping**: worksheet picker, header-row picker, card/shop column pickers, shows duplicate/ambiguous headers + samples.
- **Counts every non-empty transaction row once.** No deduplication (serial/tracking/card/shop/identical rows all count). Only fully empty / formatting-only rows are excluded.
- **Card IDs are strings.** Preserves leading zeros, hyphens, masking (`##`), meaningful chars. Normalization for matching: NFKC + strip invisible formatting (incl. U+200E/U+200F/ZWSP/ZWNJ/ZWJ/BOM…) + Persian/Arabic-Indic digits → ASCII + trim. No fuzzy matching. `normalizedCardNumber` + `displayCardNumber`. Missing card → not a customer, still counts in totals + missing-card stats; never merged. Valid card + missing shop → counts toward card total, no pair.
- **Shop normalization** (separate): strip invisibles + Unicode + trim/collapse whitespace + explicit centralized Persian/Arabic equivalence map; canonical key + readable display; deterministic label; no fuzzy merge. `dir="auto"`, Persian preserved.
- **Metrics:** `totalCardFrequency`, `shopFrequency`, `numberOfShops` (all full-dataset; unaffected by filters). Stats: total rows, valid/missing card, missing shop, unique cards, unique shops, unique pairs, customers with >1 transaction, customers at >1 shop.
- **Filters:** searchable multi-select shops (OR) + partial card search on normalized id (AND); clear-all; filtered info (matching combinations, matching unique customers, active shop filters, card-search active); global totals unchanged.
- **Table:** one row per unique card–shop; sort every numeric column; default totalCardFrequency desc + shopFrequency desc + stable; pagination; loading/empty; frequency highlighting; hover; responsive.
- **Customer detail:** card, total, unique shops, all shops + frequencies from full dataset regardless of filters.
- **Shop cross-shopping:** pick ONE shop; rank its most frequent customers (by frequency at the shop or total transactions; top 10/25/50/100/all); see what OTHER shops those customers buy from — aggregated table (customers count, total transactions, share) + per-customer breakdown (opens customer detail); customers with no other shops included and marked; full dataset, unaffected by active filters. **Column sorting** on numeric columns of both tables (click: desc → asc → default; stable ties; presentational only — top-N membership unaffected; sort resets on shop/ranking/top-N change); **exported `.xlsx` follows current on-screen order**. **Export cross-shopping** `.xlsx`: sheets `Shop Customers`, `Other Shops`, `Customer Other Shops` (flattened per-customer), `Summary`; current on-screen order; card IDs text; Persian preserved; no executable formulas; no silent truncation (continuation sheets); generated in export worker; bytes transferred; main-thread download; object URLs revoked.
- **Export `.xlsx`:** *Export filtered* + *Export all*; sheets `Customer-Shop Results` (Card Number, Shop Name, Shop Frequency, Total Card Frequency, Number of Shops) + `Summary` (full-dataset stats, exported count, timestamp, export type, active filters); card IDs text; leading zeros; Persian preserved; readable widths; stable order; **no executable formulas** (explicit string cells + formula-leading guard); no silent truncation (XLSX 1,048,576-row/sheet limit → continuation sheets); output row counts validated; progress; graceful errors; sensible filenames; object URLs revoked. Export generated in a separate worker; **bytes transferred back; download triggered on main thread.**
- **Dark/light theme**, responsive, accessible. In-memory only; no localStorage/sessionStorage/IndexedDB/cookies. Reset (with confirmation) clears workbook + derived data + terminates workers.

## Architecture (correctness first)

```
src/lib/excel/   framework-independent: normalization, header-detection, column-mapping,
                 workbook-reader (SheetJS), aggregation, filtering, sorting, customers, shop-analysis, shop-analysis-export, export, limits, types
src/workers/     excel-worker.ts (module worker: parse+normalize+aggregate off main thread),
                 export-worker.ts (workbook bytes off main thread)
src/schemas/     Zod: mapping.schema, workbook.schema, worker-messages (typed, validated worker protocol)
src/hooks/       use-excel-analysis, use-analysis-filters, use-export, use-theme
src/components/  upload / statistics / filters / results / customer-details / shop-analysis / export / dashboard / theme
src/app/         App Router shell (server component) + client Dashboard
```

**Worker model:** `new Worker(new URL(..., import.meta.url), {type:'module'})`; transferable `ArrayBuffer` for file bytes; no raw 1M-row arrays to main; only compact aggregated records + stats; honest progress (real row counts; no invented percentages); cancel; stale-response ids; terminate obsolete workers on reset/replace/new file; worker crash + init failure handling. Parsing separate from aggregation.

**Memory:** workbook + aggregation only inside worker memory; compact pairs + indexes retained; no global recompute on filter change; `sheet_to_json` duplication avoided (direct worksheet cell iteration); source released; **configurable file-size safeguard** (`maxFileSizeBytes`, default 256 MiB); `MAX_TRANSACTION_ROWS` = 1,000,000 (explicit error, never silently lower); SheetJS CE loads workbook in memory (documented; Web Worker keeps main thread responsive but doesn't remove memory need).

## Privacy

No server processing; no uploads; no persistence; no telemetry; card IDs/shop data never logged or put in errors; no real workbooks in the repo. Nothing leaves the browser.

## Commands

```bash
bun install
bun run dev          # http://localhost:3000
bun run build
bun run lint         # eslint
bunx tsc --noEmit    # typecheck
bun run test         # vitest run (80 tests)
bun run bench        # synthetic 10k/100k/500k/1M benchmark (BENCH_SIZES, BENCH_PARSE_MAX)
```

Package manager **bun** (`bun.lock`). Excel lib installed from official tarball: `bun add xlsx@https://cdn.sheetjs.com/xlsx-0.20.3/xlsx-0.20.3.tgz` (not the stale public-npm `xlsx@0.18.5`).

## Testing

Unit + integration (Vitest), framework-independent core; independent reference cross-check for aggregation. Covers: all 18 required aggregation cases; invisible Unicode; Persian/Arabic digit + shop equivalence; leading zeros; masked ids; missing card/shop; duplicate rows; combined/partial filters; global-unchanged-under-filter; customer detail; **Excel import** (standard structure, different sheet names, column order, multiple sheets, header detection, manual mapping, empty, missing required, duplicate headers, unexpected cells, text ids); **Excel export** (filtered/full, summary, text ids, Persian, frequencies, chunking/no truncation, **no formulas from untrusted input**, row-count validation, filenames); worker message schemas. Synthetic ids only. End-to-end workflow verified in-browser (upload → stats → filter → search → customer → export → reset → re-upload).

## Performance

Target **1,000,000 transaction rows** in documented **desktop Chrome/Edge** (tested build; not mobile/universal). Synthetic benchmark `bun run bench` (no real data). Reference run on a slow Windows x64 box (Node-compat runtime, not browser; verify in Chrome/Edge): 1M-row synthetic (12-col Persian structure, ~5% missing, repeated + masked + Persian-digit + invisible variants) → **aggregate ~9s, filter ~0.13s, export ~15s**, ~600k pairs; xlsx-parse stage is the slowest + memory-heaviest (SheetJS CE; ~4 GiB RSS observed at 500k on this box); nothing silently truncated. Correctness over performance.

### Excel library decision

SheetJS Community Edition `xlsx@0.20.3` (official CDN tarball; reads `.xlsx`+`.xls`; `writeXLSX`; browser + Web Worker; `type:'array'` bytes for main-thread download). CE loads workbook in memory; known registry `0.18.5` is stale → official source. A maintained streaming/incremental ZIP-XML parser remains the documented escape hatch if 1M-row memory proves insufficient on target hardware; **workbook data is never moved to a server**.

## Fixed invariants

English LTR shell; Persian source values `dir="auto"`, untranslated; no auth/accounts/DB/cloud/CRM/payments/AI/persistence; processing entirely in browser; count every non-empty row; no silent truncation; no formulas from untrusted input. See `AGENTS.md`.
