"use client";

import { DownloadIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import type { ExportState } from "@/hooks/use-export";

export function ExportButtons(props: {
  onExportFiltered: () => void;
  onExportAll: () => void;
  disabled: boolean;
  exportState: ExportState;
  filteredCount: number;
  totalCount: number;
}) {
  const busy = props.exportState.exporting;
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="outline" disabled={props.disabled || busy} onClick={props.onExportFiltered}>
          <DownloadIcon data-icon="inline-start" />
          Export filtered results ({props.filteredCount})
        </Button>
        <Button variant="outline" disabled={props.disabled || busy} onClick={props.onExportAll}>
          <DownloadIcon data-icon="inline-start" />
          Export all results ({props.totalCount})
        </Button>
      </div>
      {busy && (
        <div className="flex items-center gap-2 text-sm text-muted-foreground" role="status">
          <Progress className="h-2 w-40" value={null} />
          {props.exportState.message || "Exporting Excel…"}
        </div>
      )}
      {props.exportState.phase === "failed" && props.exportState.error && (
        <p className="text-sm text-destructive">{props.exportState.error}</p>
      )}
      {props.exportState.phase === "completed" && !busy && (
        <p className="text-sm text-muted-foreground">{props.exportState.message}</p>
      )}
    </div>
  );
}
