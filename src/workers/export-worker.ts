/// <reference lib="webworker" />
/**
 * Export Web Worker. Builds the XLSX workbook off the main thread and returns
 * raw bytes; the main thread triggers the download (browser APIs are not
 * callable from workers). Nothing is persisted or sent anywhere.
 */
import { buildExportBytes, exportFileName } from "@/lib/excel/export";
import { buildShopAnalysisExport, shopAnalysisExportFileName } from "@/lib/excel/shop-analysis-export";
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
    const totalRows =
      msg.type === "export"
        ? msg.pairs.length
        : msg.customers.length + msg.otherShops.length;

    scope.postMessage({
      type: "progress",
      requestId,
      phase: "exporting-excel",
      message: "Exporting Excel…",
      processedRows: 0,
      totalRows,
    });

    let bytes: Uint8Array;
    let exportedPairCount: number;
    let fileName: string;

    if (msg.type === "export") {
      bytes = buildExportBytes({
        pairs: msg.pairs,
        stats: msg.stats,
        exportType: msg.exportType,
        ...(msg.activeFilters ? { activeFilters: msg.activeFilters } : {}),
        ...(msg.sourceFileName ? { sourceFileName: msg.sourceFileName } : {}),
        ...(msg.sourceSheetName ? { sourceSheetName: msg.sourceSheetName } : {}),
      });
      exportedPairCount = msg.pairs.length;
      fileName = msg.fileName || exportFileName(msg.exportType);
    } else {
      const result = buildShopAnalysisExport({
        shopKey: msg.shopKey,
        shopName: msg.shopName,
        totalShopTransactions: msg.totalShopTransactions,
        uniqueCustomers: msg.uniqueCustomers,
        analyzedCustomerCount: msg.analyzedCustomerCount,
        customersWithNoOtherShops: msg.customersWithNoOtherShops,
        metric: msg.metric,
        limit: msg.limit,
        customers: msg.customers,
        otherShops: msg.otherShops,
        ...(msg.sourceFileName ? { sourceFileName: msg.sourceFileName } : {}),
        ...(msg.sourceSheetName ? { sourceSheetName: msg.sourceSheetName } : {}),
      });
      bytes = result.bytes;
      exportedPairCount = result.exportedRowCount;
      fileName = msg.fileName || shopAnalysisExportFileName();
    }
    // Copy into a fresh ArrayBuffer for transfer; safe to transfer out.
    const transfer = new ArrayBuffer(bytes.byteLength);
    new Uint8Array(transfer).set(bytes);

    scope.postMessage(
      {
        type: "result",
        requestId,
        bytes: new Uint8Array(transfer),
        fileName,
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
