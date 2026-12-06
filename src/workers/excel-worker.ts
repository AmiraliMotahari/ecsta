/// <reference lib="webworker" />
/**
 * Analysis Web Worker (module). Parses + normalizes + aggregates off the main
 * thread. Returns ONLY compact aggregated results; raw transaction data never
 * leaves this worker. Typed, Zod-validated discriminated-union messages.
 */
import { detectHeaderAndMapping, pickBestSheet } from "@/lib/excel/header-detection";
import { validateMappingForSheet } from "@/lib/excel/column-mapping";
import { readWorkbook, WorkbookError, type Workbook, type Worksheet } from "@/lib/excel/workbook-reader";
import { TransactionAggregator } from "@/lib/excel/aggregation";
import { MAX_TRANSACTION_ROWS, DEFAULT_MAX_FILE_SIZE_BYTES } from "@/lib/excel/limits";
import type { SheetInfo } from "@/lib/excel/types";
import {
  WorkerRequestSchema,
  type WorkerRequest,
  type WorkerResponse,
} from "@/schemas/worker-messages";

interface WorkerScope {
  postMessage(message: WorkerResponse, transfer?: Transferable[]): void;
  onmessage: ((event: MessageEvent) => void) | null;
}

const scope = self as unknown as WorkerScope;

let workbook: Workbook | null = null;
let fileName = "";
let fileSizeBytes = 0;
const cancelled = new Set<string>();

function post(message: WorkerResponse, transfer?: Transferable[]): void {
  scope.postMessage(message, transfer);
}

function progress(
  requestId: string,
  phase: Extract<WorkerResponse, { type: "progress" }>["phase"],
  message: string,
  processedRows?: number,
  totalRows?: number,
): void {
  post({
    type: "progress",
    requestId,
    phase,
    message,
    ...(processedRows !== undefined ? { processedRows } : {}),
    ...(totalRows !== undefined ? { totalRows } : {}),
  });
}

function error(requestId: string | null, code: string, message: string): void {
  // Never include raw cell/card/shop data in error messages.
  post({ type: "error", requestId, error: { code, message } });
}

function sheetInfo(sheet: Worksheet, headerRow: number): SheetInfo {
  return {
    name: sheet.name,
    rowCount: sheet.rowCount,
    colCount: sheet.colCount,
    hasData: sheet.rowCount > headerRow + 1,
  };
}

function requireSheet(name: string): Worksheet {
  const wb = workbook;
  if (!wb) throw new WorkbookError("invalid-workbook", "No workbook is loaded.");
  const sheet = wb.sheet(name);
  if (!sheet) throw new WorkbookError("empty-worksheet", `Worksheet "${name}" was not found.`);
  return sheet;
}

function handleLoad(msg: Extract<WorkerRequest, { type: "load" }>): void {
  const { requestId } = msg;
  cancelled.delete(requestId);
  progress(requestId, "reading-file", "Reading file…");

  const maxBytes = msg.maxFileSizeBytes ?? DEFAULT_MAX_FILE_SIZE_BYTES;
  if (msg.fileSizeBytes > maxBytes || msg.buffer.byteLength > maxBytes) {
    error(requestId, "file-too-large", `File exceeds the ${Math.round(maxBytes / (1024 * 1024))} MiB size safeguard.`);
    return;
  }
  if (msg.buffer.byteLength === 0) {
    error(requestId, "invalid-workbook", "The file is empty.");
    return;
  }

  progress(requestId, "validating-workbook", "Validating workbook…");
  let wb: Workbook;
  try {
    wb = readWorkbook(msg.buffer, msg.fileName);
  } catch (err) {
    if (err instanceof WorkbookError) error(requestId, err.code, err.message);
    else error(requestId, "invalid-workbook", "The workbook could not be read.");
    return;
  }

  workbook = wb;
  fileName = msg.fileName;
  fileSizeBytes = msg.fileSizeBytes;

  progress(requestId, "parsing-worksheet", "Parsing worksheet…");
  const sheets = wb.sheetNames
    .map((name) => wb.sheet(name))
    .filter((s): s is Worksheet => s !== null)
    .map((s) => sheetInfo(s, 0));

  const suggestedSheet = pickBestSheet(
    sheets.map((s) => ({ name: s.name, rowCount: s.rowCount, colCount: s.colCount })),
    (sheetName, r, c) => wb.sheet(sheetName)?.cellText(r, c) ?? "",
  );

  // Release source bytes promptly; workbook cells remain in worker memory only.
  post({
    type: "workbook-loaded",
    requestId,
    sheets,
    sheetNames: wb.sheetNames,
    suggestedSheet,
    fileName,
    fileSizeBytes,
  });
}

function handleDetect(msg: Extract<WorkerRequest, { type: "detect" }>): void {
  const { requestId } = msg;
  try {
    const sheet = requireSheet(msg.sheetName);
    const sheetNames = workbook?.sheetNames ?? [];
    const getCell = (r: number, c: number) => sheet.cellText(r, c);

    let detection;
    if (msg.headerRow === undefined) {
      detection = detectHeaderAndMapping(getCell, sheet.rowCount, sheet.colCount, sheet.name, sheetNames);
    } else {
      const headerRow = msg.headerRow;
      const shifted = (r: number, c: number) => sheet.cellText(r + headerRow, c);
      const info = detectHeaderAndMapping(
        shifted,
        Math.max(0, sheet.rowCount - headerRow),
        sheet.colCount,
        sheet.name,
        sheetNames,
        1,
      );
      info.headerRow = headerRow;
      info.reasons = info.reasons.filter((r) => r !== "No data rows found below the header row.");
      if (sheet.rowCount <= headerRow + 1) info.reasons.push("No data rows found below the header row.");
      detection = info;
    }

    post({ type: "detection", requestId, detection });
  } catch (err) {
    if (err instanceof WorkbookError) error(requestId, err.code, err.message);
    else error(requestId, "invalid-workbook", "Failed to inspect worksheet.");
  }
}

function handleAnalyze(msg: Extract<WorkerRequest, { type: "analyze" }>): void {
  const { requestId } = msg;
  cancelled.delete(requestId);
  try {
    const sheet = requireSheet(msg.sheetName);

    const validated = validateMappingForSheet(msg.mapping, sheet.colCount);
    if (!validated.ok) {
      error(requestId, "invalid-column-mapping", validated.reasons.join(" "));
      return;
    }
    const { cardColumn, shopColumn } = validated.mapping;
    const headerRow = msg.headerRow;

    if (headerRow >= sheet.rowCount) {
      error(requestId, "invalid-column-mapping", "Header row is beyond the end of the worksheet.");
      return;
    }

    progress(requestId, "normalizing-records", "Normalizing records…");
    const agg = new TransactionAggregator();
    const totalScanRows = Math.max(0, sheet.rowCount - headerRow - 1);
    const progressEvery = totalScanRows >= 100_000 ? 20_000 : 5_000;
    let scanned = 0;
    let nonEmpty = 0;

    for (let r = headerRow + 1; r < sheet.rowCount; r++) {
      if (cancelled.has(requestId)) {
        cancelled.delete(requestId);
        post({ type: "cancelled", requestId });
        return;
      }
      scanned++;
      if (!sheet.rowIsEmpty(r)) {
        nonEmpty++;
        if (nonEmpty > MAX_TRANSACTION_ROWS) {
          error(
            requestId,
            "row-limit",
            `Workbook exceeds the ${MAX_TRANSACTION_ROWS.toLocaleString()} transaction-row limit.`,
          );
          return;
        }
        agg.add(sheet.cellText(r, cardColumn), sheet.cellText(r, shopColumn));
        if (nonEmpty % progressEvery === 0) {
          progress(requestId, "aggregating-transactions", "Aggregating transactions…", scanned, totalScanRows);
        }
      } else if (scanned % progressEvery === 0) {
        progress(requestId, "aggregating-transactions", "Aggregating transactions…", scanned, totalScanRows);
      }
    }

    progress(requestId, "aggregating-transactions", "Aggregating transactions…", scanned, totalScanRows);
    progress(requestId, "preparing-results", "Preparing results…");

    const out = agg.finish();
    if (cancelled.has(requestId)) {
      cancelled.delete(requestId);
      post({ type: "cancelled", requestId });
      return;
    }

    post({
      type: "result",
      requestId,
      result: {
        stats: out.stats,
        pairs: out.pairs,
        shops: out.shops,
        fileName,
        sheetName: sheet.name,
        headerRow,
        mapping: validated.mapping,
        fileSizeBytes,
      },
    });
    progress(requestId, "completed", "Completed.");
  } catch (err) {
    if (err instanceof WorkbookError) error(requestId, err.code, err.message);
    else error(requestId, "processing-failure", "Processing failed. The workbook may be too large for this browser.");
  }
}

scope.onmessage = (event: MessageEvent) => {
  const parsed = WorkerRequestSchema.safeParse(event.data);
  if (!parsed.success) {
    error(null, "invalid-message", "Invalid worker message.");
    return;
  }
  const msg: WorkerRequest = parsed.data;

  switch (msg.type) {
    case "load":
      handleLoad(msg);
      break;
    case "detect":
      handleDetect(msg);
      break;
    case "analyze":
      handleAnalyze(msg);
      break;
    case "cancel":
      cancelled.add(msg.requestId);
      break;
    case "teardown":
      workbook = null;
      cancelled.clear();
      break;
  }
};
export {};
