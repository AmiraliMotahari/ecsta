"use client";

import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import type { ProgressState } from "@/hooks/use-excel-analysis";

const PHASE_LABELS: Record<string, string> = {
  "reading-file": "Reading file",
  "validating-workbook": "Validating workbook",
  "parsing-worksheet": "Parsing worksheet",
  "normalizing-records": "Normalizing records",
  "aggregating-transactions": "Aggregating transactions",
  "preparing-results": "Preparing results",
  "exporting-excel": "Exporting Excel",
  completed: "Completed",
  failed: "Failed",
};

export function ProcessingStatus({ progress, onCancel }: { progress: ProgressState; onCancel?: () => void }) {
  const pct =
    progress.processedRows !== undefined && progress.totalRows
      ? Math.min(100, Math.round((progress.processedRows / progress.totalRows) * 100))
      : null;
  return (
    <div className="flex flex-col gap-2 rounded-lg border p-3" role="status" aria-live="polite">
      <div className="flex items-center justify-between gap-3 text-sm">
        <span className="font-medium">{PHASE_LABELS[progress.phase] ?? progress.message}</span>
        {onCancel && (
          <Button variant="ghost" size="sm" onClick={onCancel}>Cancel</Button>
        )}
      </div>
      <Progress value={pct} className="h-2" />
      <div className="text-xs text-muted-foreground">
        {progress.message}
        {pct !== null ? ` · ${pct}% (${progress.processedRows?.toLocaleString()} / ${progress.totalRows?.toLocaleString()})` : ""}
      </div>
    </div>
  );
}
