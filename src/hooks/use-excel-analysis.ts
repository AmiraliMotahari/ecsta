"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { AnalysisPhase, AnalysisResult, ColumnMapping, DetectionInfo, SheetInfo } from "@/lib/excel/types";
import type { WorkerResponse } from "@/schemas/worker-messages";
import { WorkerResponseSchema } from "@/schemas/worker-messages";
import { DEFAULT_MAX_FILE_SIZE_BYTES } from "@/lib/excel/limits";
import { isSupportedFileName } from "@/lib/excel/workbook-reader";

export type AnalysisStatus = "idle" | "processing" | "needs-mapping" | "ready" | "failed";

export interface ProgressState {
  phase: AnalysisPhase;
  message: string;
  processedRows?: number;
  totalRows?: number;
}

export interface AnalysisState {
  status: AnalysisStatus;
  progress: ProgressState;
  error: string | null;
  /** Stable error code (no data leaked). */
  errorCode: string | null;
  result: AnalysisResult | null;
  /** Worksheet names of the loaded workbook. */
  sheetNames: string[];
  sheets: SheetInfo[];
  detection: DetectionInfo | null;
  fileName: string | null;
  fileSizeBytes: number;
  /** Configurable file-size safeguard. */
  maxFileSizeBytes: number;
}

const IDLE_PROGRESS: ProgressState = { phase: "reading-file", message: "" };

const INITIAL: AnalysisState = {
  status: "idle",
  progress: IDLE_PROGRESS,
  error: null,
  errorCode: null,
  result: null,
  sheetNames: [],
  sheets: [],
  detection: null,
  fileName: null,
  fileSizeBytes: 0,
  maxFileSizeBytes: DEFAULT_MAX_FILE_SIZE_BYTES,
};

export function useExcelAnalysis() {
  const [state, setState] = useState<AnalysisState>(INITIAL);
  const workerRef = useRef<Worker | null>(null);
  const requestCounter = useRef(0);
  const activeRequestRef = useRef<string | null>(null);
  const processingRef = useRef(false);

  const teardownWorker = useCallback(() => {
    const w = workerRef.current;
    if (w) {
      try {
        w.postMessage({ type: "teardown" });
      } catch {
        /* ignore */
      }
      w.terminate(); // terminate obsolete workers; drop references
      workerRef.current = null;
    }
  }, []);

  useEffect(() => () => teardownWorker(), [teardownWorker]);

  const nextRequestId = useCallback(() => {
    requestCounter.current += 1;
    const id = `req-${requestCounter.current}`;
    activeRequestRef.current = id;
    return id;
  }, []);

  const requestDetect = useCallback(
    (sheetName: string, headerRow?: number) => {
      const worker = workerRef.current;
      if (!worker || !sheetName) return;
      const requestId = nextRequestId();
      setState((s) => ({ ...s, progress: { phase: "parsing-worksheet", message: "Parsing worksheet…" } }));
      worker.postMessage({ type: "detect", requestId, sheetName, ...(headerRow !== undefined ? { headerRow } : {}) });
    },
    [nextRequestId],
  );

  const requestAnalyze = useCallback(
    (sheetName: string, headerRow: number, mapping: ColumnMapping) => {
      const worker = workerRef.current;
      if (!worker) return;
      const requestId = nextRequestId();
      setState((s) => ({ ...s, status: "processing", error: null, errorCode: null, progress: { phase: "normalizing-records", message: "Normalizing records…" } }));
      worker.postMessage({ type: "analyze", requestId, sheetName, headerRow, mapping });
    },
    [nextRequestId],
  );

  const getWorker = useCallback((): Worker => {
    if (workerRef.current) return workerRef.current;
    // module worker; Next.js bundles it; no server processing
    const worker = new Worker(new URL("../workers/excel-worker.ts", import.meta.url), { type: "module" });
    workerRef.current = worker;

    worker.onmessage = (event: MessageEvent) => {
      const parsed = WorkerResponseSchema.safeParse(event.data);
      if (!parsed.success) return; // validated boundary
      const msg: WorkerResponse = parsed.data;
      if (msg.type === "error") {
        if (msg.requestId !== null && msg.requestId !== activeRequestRef.current) return; // stale
        processingRef.current = false;
        setState((s) => ({
          ...s,
          status: msg.error.code === "invalid-column-mapping" ? "needs-mapping" : "failed",
          error: msg.error.message,
          errorCode: msg.error.code,
          progress: { phase: "failed", message: msg.error.message },
        }));
        return;
      }
      if (msg.requestId !== activeRequestRef.current) return; // ignore stale responses

      switch (msg.type) {
        case "progress":
          setState((s) => ({
            ...s,
            progress: {
              phase: msg.phase,
              message: msg.message,
              ...(msg.processedRows !== undefined ? { processedRows: msg.processedRows } : {}),
              ...(msg.totalRows !== undefined ? { totalRows: msg.totalRows } : {}),
            },
          }));
          break;
        case "workbook-loaded":
          setState((s) => ({ ...s, sheets: msg.sheets, sheetNames: msg.sheetNames, fileSizeBytes: msg.fileSizeBytes }));
          requestDetect(msg.suggestedSheet ?? msg.sheetNames[0] ?? "");
          break;
        case "detection": {
          const detection = msg.detection;
          setState((s) => ({ ...s, detection }));
          if (detection.confidence === "high" && detection.mapping) {
            requestAnalyze(detection.sheetName, detection.headerRow, detection.mapping);
          } else {
            processingRef.current = false;
            setState((s) => ({ ...s, status: "needs-mapping" }));
          }
          break;
        }
        case "result":
          processingRef.current = false;
          setState((s) => ({
            ...s,
            status: "ready",
            result: msg.result,
            error: null,
            errorCode: null,
            progress: { phase: "completed", message: "Completed." },
          }));
          break;
        case "cancelled":
          processingRef.current = false;
          setState((s) => ({ ...s, status: s.result ? "ready" : "idle", progress: IDLE_PROGRESS }));
          break;
      }
    };

    worker.onerror = () => {
      processingRef.current = false;
      setState((s) => ({
        ...s,
        status: "failed",
        error: "The processing worker crashed. Please try again.",
        errorCode: "worker-crash",
        progress: { phase: "failed", message: "Worker crashed." },
      }));
    };

    return worker;
  }, [requestAnalyze, requestDetect]);

  const startFile = useCallback(
    async (file: File) => {
      // reject concurrent processing; terminate any obsolete worker
      if (processingRef.current) teardownWorker();
      teardownWorker();

      setState((s) => ({ ...s, status: "processing", error: null, errorCode: null, result: null, detection: null, progress: { phase: "reading-file", message: "Reading file…" }, fileName: file.name, fileSizeBytes: file.size }));

      if (!isSupportedFileName(file.name)) {
        setState((s) => ({ ...s, status: "failed", error: "Unsupported file type. Provide a .xlsx or .xls file.", errorCode: "invalid-file-type", progress: { phase: "failed", message: "Failed." } }));
        return;
      }
      if (file.size === 0) {
        setState((s) => ({ ...s, status: "failed", error: "The file is empty.", errorCode: "invalid-workbook", progress: { phase: "failed", message: "Failed." } }));
        return;
      }
      if (file.size > state.maxFileSizeBytes) {
        setState((s) => ({ ...s, status: "failed", error: `File exceeds the ${Math.round(s.maxFileSizeBytes / (1024 * 1024))} MiB size safeguard.`, errorCode: "file-too-large", progress: { phase: "failed", message: "Failed." } }));
        return;
      }

      let buffer: ArrayBuffer;
      try {
        buffer = await file.arrayBuffer();
      } catch {
        setState((s) => ({ ...s, status: "failed", error: "Could not read the file.", errorCode: "reading-failed", progress: { phase: "failed", message: "Failed." } }));
        return;
      }

      processingRef.current = true;
      const worker = getWorker();
      const requestId = nextRequestId();
      try {
        worker.postMessage(
          { type: "load", requestId, buffer, fileName: file.name, fileSizeBytes: file.size, maxFileSizeBytes: state.maxFileSizeBytes },
          [buffer], // transferable; no copy
        );
      } catch {
        processingRef.current = false;
        setState((s) => ({ ...s, status: "failed", error: "Worker initialization failed.", errorCode: "worker-init", progress: { phase: "failed", message: "Failed." } }));
      }
    },
    [getWorker, nextRequestId, state.maxFileSizeBytes, teardownWorker],
  );

  const confirmMapping = useCallback(
    (sheetName: string, headerRow: number, mapping: ColumnMapping) => {
      requestAnalyze(sheetName, headerRow, mapping);
    },
    [requestAnalyze],
  );

  const selectSheet = useCallback(
    (sheetName: string, headerRow?: number) => requestDetect(sheetName, headerRow),
    [requestDetect],
  );

  const cancel = useCallback(() => {
    const worker = workerRef.current;
    const id = activeRequestRef.current;
    if (worker && id) {
      try {
        worker.postMessage({ type: "cancel", requestId: id });
      } catch {
        /* ignore */
      }
    }
    teardownWorker(); // safe termination
    processingRef.current = false;
    setState((s) => ({ ...s, status: s.result ? "ready" : "idle", progress: IDLE_PROGRESS, error: null, errorCode: null }));
  }, [teardownWorker]);

  const reset = useCallback(() => {
    teardownWorker(); // drop sensitive refs, terminate worker
    processingRef.current = false;
    activeRequestRef.current = null;
    setState((s) => ({ ...INITIAL, maxFileSizeBytes: s.maxFileSizeBytes }));
  }, [teardownWorker]);

  const setMaxFileSizeBytes = useCallback((bytes: number) => {
    setState((s) => ({ ...s, maxFileSizeBytes: bytes }));
  }, []);

  const api = useMemo(
    () => ({ state, startFile, confirmMapping, selectSheet, cancel, reset, setMaxFileSizeBytes }),
    [state, startFile, confirmMapping, selectSheet, cancel, reset, setMaxFileSizeBytes],
  );
  return api;
}
