/**
 * Limits and safeguards. Processing is browser-side; these caps prevent
 * silent resource exhaustion. They are safeguards, not silent truncation:
 * exceeding them produces an explicit, retryable error.
 */

/** Maximum supported transaction rows per workbook. */
export const MAX_TRANSACTION_ROWS = 1_000_000;

/**
 * Explicit configurable file-size safeguard (bytes).
 * Chosen conservatively below typical browser memory limits; a safeguard,
 * not a measured hard limit. Overridable per call.
 */
export const DEFAULT_MAX_FILE_SIZE_BYTES = 256 * 1024 * 1024; // 256 MiB

/** Rows scanned when auto-detecting the header row. */
export const HEADER_SCAN_ROWS = 25;

/** XLSX worksheet row limit including the header row. */
export const XLSX_MAX_ROWS_PER_SHEET = 1_048_576;
