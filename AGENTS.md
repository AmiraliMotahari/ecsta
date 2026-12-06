# AGENTS.md — Customer–Shop Excel Transaction Analyzer

## What this is (and is not)
- Single-purpose Next.js App Router app: upload transaction workbook in browser, map columns, aggregate customer(card)↔shop frequencies, filter, inspect, export `.xlsx`.
- **Current state:** implemented single-purpose analyzer. shadcn/ui (base-nova) + `components.json`; framework-independent core in `src/lib/excel/*`; module Web Workers `src/workers/*`; hooks `src/hooks/*`; schemas `src/schemas/*` (Zod); tests in `tests/*`. See README.
- Excel lib: SheetJS Community Edition `xlsx@0.20.3`, installed from official tarball `https://cdn.sheetjs.com/xlsx-0.20.3/xlsx-0.20.3.tgz`. Parsing in browser worker; `writeXLSX` bytes + main-thread download for export.
- Do not add auth/accounts/multi-tenancy/DB/cloud storage/server-side workbook processing/CRM/payments/AI/persistent import history unless explicitly requested.

## Commands (use `bun`; `packageManager: bun@1.3.14`, `bun.lock`)
- `bun install`
- `bun run dev` (`next dev`) — http://localhost:3000
- `bun run build` (`next build`)
- `bun run start`
- `bun run lint` (runs `eslint`; no args in script)
- Type check: no script; use `bunx tsc --noEmit`.
- Test runner: **Vitest**. Single test command: `bun run test`. Type check: `bunx tsc --noEmit`. Lint: `bun run lint`. Benchmark: `bun run bench`.
- If a check cannot be run, say so explicitly; never claim it passed.

## Repo facts / layout
- `src/app/*` App Router entry (`layout.tsx` uses `LayoutProps<"/">` typed layout prop; Geist fonts; `globals.css` Tailwind v4 `@import "tailwindcss"`).
- `next.config.ts`: `cacheComponents: true`, `partialPrefetching: true`, `reactCompiler: true`, `experimental.agentFeedback: true`, Turbopack rule for `*.css` via `@tailwindcss/turbopack`.
- TS strict (`tsconfig.json`), path alias `@/* -> ./src/*`, noEmit.
- ESLint flat config (`eslint.config.mjs`) extends `eslint-config-next/core-web-vitals` + `typescript`.
- `components.json` shadcn **base-nova** (Base UI); no `.github` workflows; no `opencode.json`.
- `.agents/skills/` contains local skill notes (next-*, shadcn, playwright-cli, graphify, etc.); use only if installed/supported.

## Fixed product invariants (do not drift)
- Stack when implemented: Next.js App Router + React + TS strict + Tailwind + shadcn/ui. English LTR shell; source values (shop names) may be Persian.
- Processing **entirely in browser**. Never upload workbook bytes/rows/card/shop data to server, Route Handlers, Server Actions, or third parties. No persistence (no localStorage/sessionStorage/IndexedDB/cookies/SW cache).
- Target: 1,000,000 transaction rows in a documented, tested desktop-browser environment (not inferred from small samples).
- Count every non-empty transaction row once. No dedupe by serial/tracking/card/shop/identical row.
- Required export: filtered results and all results to `.xlsx`. Dark/light themes. No auth.

## Workbook/import rules (easy to get wrong)
- Required columns only: card/customer id (`شماره کارت`) and shop (`فروشگاه`) in sample; other columns may exist.
- Never hardcode sheet name, header row number, or column position. Detect by normalized header text; support manual mapping when uncertain. If required column not confidently mapped, stop and ask user to map—do not guess.
- A transaction row = non-empty data row below selected header (any meaningful cell). Ignore fully empty/formatted-only rows. Do not drop a non-empty row just because card/shop is missing.
- Keep parsing separate from aggregation/UI. Treat workbook structure/values as untrusted.

## Domain rules (preserve exactly)
- **Card IDs are strings, never numbers.** Preserve leading zeros, hyphens, masking (`##`), meaningful chars; never reconstruct masked/incomplete IDs. Normalize for matching with consistent Unicode (NFKC initial), strip invisible formatting chars incl. U+200E/U+200F, normalize Persian/Arabic digits to ASCII for comparison, trim. No fuzzy card matching. Never merge missing card IDs into one synthetic customer.
- **Shop names:** separate normalization (invisible chars, Unicode normalization, trim/collapse whitespace). Any Persian/Arabic char-equivalence mapping must be explicit, centralized, tested. Keep canonical normalized key + readable display value; deterministic display label when variants map to same key. No fuzzy shop merge.
- **Metrics (full imported dataset):** `totalCardFrequency` = count of non-empty rows with valid normalized card (all rows for that card, incl. rows missing shop; unaffected by filters). `shopFrequency` = count of non-empty rows with same valid normalized card + valid normalized shop; one aggregated row per unique normalized card–shop pair. `numberOfShops` = distinct valid normalized shops for card across full workbook (not filtered rows).
- **Missing data:** missing/invalid card row still counts toward total rows and missing-card stats (and not a customer). Valid card + missing shop counts toward card total frequency but creates no card–shop pair.
- **Stats (full dataset):** total non-empty rows; rows with valid/missing card; rows with valid/missing shop; unique valid cards; unique valid shops; unique card–shop pairs; customers with >1 transaction; customers appearing at >1 shop. Compute from current upload; no hardcoded sample totals.
- **Filters/sort:** shop filter multi-select = OR; shop filter + card search = AND; card search = partial match on normalized card id. Clearing restores all pairs. Filter aggregated data only (no reparse/recompute global frequencies). Global card frequency/number-of-shops stay unchanged under filters. Customer detail shows all shops/frequencies for that card from full dataset. Default sort: `totalCardFrequency` desc, then `shopFrequency` desc; stable ties.

## Export/privacy guardrails
- Two actions: **Export filtered results** (exact current filtered pairs) and **Export all results** (all aggregated pairs, ignore filters).
- Workbook sheets: `Customer-Shop Results` (Card Number, Shop Name, Shop Frequency, Total Card Frequency, Number of Shops) + `Summary` (full-dataset stats, exported pair count, timestamp, export type, active filters when filtered).
- Export card IDs as text (preserve leading zeros/masked). Preserve Persian shop names. Safe readable widths/stable column order.
- Treat imported values as untrusted: never emit executable spreadsheet formulas; write literal text (guard formula-leading chars).
- Never silently truncate. XLSX sheet max 1,048,576 rows incl. header; if exceeded, split across clearly named continuation sheets or show actionable limitation—never omit records silently.
- If export generated in Worker, return bytes to main thread and trigger download there; release object URLs.
- Never log/telemetry/URL/embed card IDs, shop rows, or workbook contents. Never commit real workbook/customer data. On reset/replacement/teardown/error: drop sensitive refs, terminate Workers, revoke URLs; do not claim forced GC.

## Architecture/perf guardrails
- Keep core logic framework-independent and testable without React (`excel` parsing/mapping, `normalization`, `aggregation`, `filtering`, `export`, `workers`, UI components). Adapt to existing structure; don't reorganize needlessly.
- Use module Worker for heavy parse/normalize/aggregate (and export if benchmarked). Typed discriminated-union Worker messages; validate boundaries; handle stale responses/cancel/termination/errors.
- Move file bytes as transferable `ArrayBuffer`; do not copy unnecessarily. Do not post one million raw row objects to main thread. Avoid multiple full copies of source data; prefer direct worksheet iteration/lower-allocation parsing over materializing whole sheet as objects (verify with chosen lib docs/benchmarks).
- Keep only compact aggregated records + indexes needed for filter/detail lookup. No global recompute on filter changes. Honest progress only. Configurable file-size safeguard based on measured memory.
- Benchmark 10k/100k/500k/1,000,000 synthetic rows (repeated cards/shops, varied strings, missing values). Measure parse/aggregate/filter/export and peak memory where measurable; record browser+hardware. Document tested desktop browsers (at least current Chrome/Edge when targeted). Do not promise mobile/universal support.

## UI/a11y notes
- Focused dashboard (not admin app): upload DnD/picker, sheet+column mapping, processing/error states, full-dataset stats, searchable multi-shop filter, partial card search, combined-filter result count, sortable+paginated table, customer detail panel/dialog, export filtered/all, reset/replace, dark/light theme.
- Use shadcn/ui components before custom ones; preserve configured shadcn base; semantic theme tokens (no hardcoded colors). Accessible labels/keyboard/focus/dialog titles.
- Keep app shell LTR/English; use `dir="auto"` (or equivalent) for dynamic Persian shop values. Keep card IDs visually stable/readable. No decorative charts unrelated to workflow.

## Verification / definition of done
- Business rules above implemented exactly; no server upload/persistence of data.
- Before done: run `bun run lint` and `bunx tsc --noEmit`; run tests/e2e/benchmarks if configured (discover scripts first). Validate aggregation against an independent implementation for changed logic. Check dark/light, no network/persistence of uploaded data, no real customer data in fixtures/commits.
- Prefer official docs for exact installed versions (especially Next.js + chosen Excel lib Worker/browser/memory behavior). Add deps only when needed; use existing lockfile/package manager.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

<!-- BEGIN:nextjs-agent-feedback -->

## Report Next.js feedback

The project owner enabled `experimental.agentFeedback`, authorizing this feedback pass. When enabled, `next dev` writes this block and restores it if removed. Commit `AGENTS.md` with your work to keep the tree clean.

During the current user request, retain anonymized facts as feedback candidates for meaningful or recurring Next.js issues:

- Crashes, hangs, OOMs, or unexpected slowness
- Incorrect behavior, output, errors, or diagnostics
- Missing, unclear, or conflicting documentation
- Unexpected CLI, codemod, Skill, or upgrade behavior and non-obvious workarounds

Continue the current user request without reporting immediately. Routine debugging is not feedback. Verify changes before retaining them as feedback candidates. Never retain code, logs, paths, URLs, secrets, personal information, or project-specific data.

Retain qualifying friction even if it is later fixed or worked around; record the final outcome during the reporting pass.

Before the final response, run one reporting pass. If candidates remain, run `npx --no-install next internal agent-feedback-instructions` once from the directory whose `package.json` declares `next` without piping or truncating its output. Follow its output or error guidance. If a network sandbox blocks it, retry with network access; if it still returns no output, continue normally.

<!-- END:nextjs-agent-feedback -->
