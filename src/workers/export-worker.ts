/// <reference lib="webworker" />
/**
 * Export Web Worker. Builds the XLSX workbook off the main thread and returns
 * raw bytes; the main thread triggers the download (browser APIs are not
 * callable from workers). Nothing is persisted or sent anywhere.
 */
import { buildExportBytes, exportFileName } from "@/lib/excel/export";
import { ExportRequestSchema, type ExportResponse } from "@/schemas/worker-messages";

interface WorkerScope {
  postMessage(message: ExportResponse, transfer?: Transferable[]): void;
  onmessage: ((event: MessageEvent) => void) | null;
}

const scope = self as unknown as WorkerScope;

scope.onmessage = (event: MessageEvent) => {
  const parsed = ExportRequestSchema.safeParse(event.data);
  if (!parsed.success) {
    scope.postMessage({
      type: "error",
      requestId: typeof (event.data as { requestId?: unknown })?.requestId === "string"
        ? (event.data as { requestId: string }).requestId
        : "unknown",
      error: { code: "invalid-message", message: "Invalid export request." },
    });
    return;
  }

  const msg = parsed.data;
  const { requestId } = msg;

  try {
    scope.postMessage({
      type: "progress",
      requestId,
      phase: "exporting-excel",
      message: "Exporting Excel…",
      processedRows: 0,
      totalRows: msg.pairs.length,
    });

    const bytes = buildExportBytes({
      pairs: msg.pairs,
      stats: msg.stats,
      exportType: msg.exportType,
      ...(msg.activeFilters ? { activeFilters: msg.activeFilters } : {}),
      ...(msg.sourceFileName ? { sourceFileName: msg.sourceFileName } : {}),
      ...(msg.sourceSheetName ? { sourceSheetName: msg.sourceSheetName } : {}),
    });

    const exportedPairCount = msg.pairs.length;
    // Copy into a fresh ArrayBuffer for transfer; safe to transfer out.
    const transfer = new ArrayBuffer(bytes.byteLength);
    new Uint8Array(transfer).set(bytes);

    scope.postMessage(
      {
        type: "result",
        requestId,
        bytes: new Uint8Array(transfer),
        fileName: msg.fileName || exportFileName(msg.exportType),
        exportedPairCount,
      },
      [transfer],
    );
    scope.postMessage({ type: "progress", requestId, phase: "completed", message: "Completed." });
  } catch {
    scope.postMessage({
      type: "error",
      requestId,
      error: { code: "export-failure", message: "Export failed. Please try again." },
    });
  }
};

export {};
