"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { ActiveFilters, AnalysisStats, CustomerShopRecord, ExportType } from "@/lib/excel/types";
import type { ExportResponse } from "@/schemas/worker-messages";
import { ExportResponseSchema } from "@/schemas/worker-messages";

export interface ExportState {
  exporting: boolean;
  phase: "idle" | "exporting-excel" | "completed" | "failed";
  message: string;
  error: string | null;
}

export interface ExportParams {
  pairs: CustomerShopRecord[];
  stats: AnalysisStats;
  exportType: ExportType;
  activeFilters?: ActiveFilters;
  sourceFileName?: string;
  sourceSheetName?: string;
  fileName: string;
}

/** Main thread download; object URL always revoked. */
function triggerDownload(bytes: Uint8Array, fileName: string): void {
  const blob = new Blob([bytes as BlobPart], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
  const url = URL.createObjectURL(blob);
  try {
    const a = document.createElement("a");
    a.href = url;
    a.download = fileName;
    a.rel = "noopener";
    document.body.appendChild(a);
    a.click();
    a.remove();
  } finally {
    // release object URL (deferred so the click can start)
    setTimeout(() => URL.revokeObjectURL(url), 0);
  }
}

export function useExport() {
  const [state, setState] = useState<ExportState>({ exporting: false, phase: "idle", message: "", error: null });
  const workerRef = useRef<Worker | null>(null);
  const activeRef = useRef<string | null>(null);
  const counter = useRef(0);

  useEffect(
    () => () => {
      workerRef.current?.terminate();
      workerRef.current = null;
    },
    [],
  );

  const runExport = useCallback((params: ExportParams) => {
    // terminate any obsolete export worker
    workerRef.current?.terminate();
    workerRef.current = null;

    const worker = new Worker(new URL("../workers/export-worker.ts", import.meta.url), { type: "module" });
    workerRef.current = worker;
    counter.current += 1;
    const requestId = `export-${counter.current}`;
    activeRef.current = requestId;

    setState({ exporting: true, phase: "exporting-excel", message: "Exporting Excel…", error: null });

    worker.onmessage = (event: MessageEvent) => {
      const parsed = ExportResponseSchema.safeParse(event.data);
      if (!parsed.success) return;
      const msg: ExportResponse = parsed.data;
      if (msg.requestId !== activeRef.current) return; // stale

      if (msg.type === "progress") {
        if (msg.phase === "completed") return; // wait for bytes
        setState({ exporting: true, phase: "exporting-excel", message: msg.message, error: null });
      } else if (msg.type === "result") {
        triggerDownload(msg.bytes, msg.fileName);
        setState({ exporting: false, phase: "completed", message: `Exported ${msg.exportedPairCount} rows.`, error: null });
        worker.terminate();
        if (workerRef.current === worker) workerRef.current = null;
      } else {
        setState({ exporting: false, phase: "failed", message: msg.error.message, error: msg.error.message });
        worker.terminate();
        if (workerRef.current === worker) workerRef.current = null;
      }
    };

    worker.onerror = () => {
      setState({ exporting: false, phase: "failed", message: "Export failed. Please try again.", error: "Export failed. Please try again." });
      worker.terminate();
      if (workerRef.current === worker) workerRef.current = null;
    };

    worker.postMessage({
      type: "export",
      requestId,
      pairs: params.pairs, // cloned; main-thread copy retained
      stats: params.stats,
      exportType: params.exportType,
      ...(params.activeFilters ? { activeFilters: params.activeFilters } : {}),
      ...(params.sourceFileName ? { sourceFileName: params.sourceFileName } : {}),
      ...(params.sourceSheetName ? { sourceSheetName: params.sourceSheetName } : {}),
      fileName: params.fileName,
    });
  }, []);

  return { exportState: state, runExport };
}
