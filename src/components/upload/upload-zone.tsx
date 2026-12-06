"use client";

import { useCallback, useRef, useState } from "react";
import { UploadCloudIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";

export interface UploadZoneProps {
  onFile: (file: File) => void;
  disabled?: boolean;
  fileName?: string | null;
  fileSizeBytes?: number;
  processing?: boolean;
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return "—";
  if (bytes < 1024) return `${bytes} B`;
  const units = ["KiB", "MiB", "GiB"];
  let v = bytes;
  let i = -1;
  do {
    v /= 1024;
    i++;
  } while (v >= 1024 && i < units.length - 1);
  return `${v.toFixed(1)} ${units[i]}`;
}

export function UploadZone({ onFile, disabled, fileName, fileSizeBytes, processing }: UploadZoneProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragOver, setDragOver] = useState(false);

  const pick = useCallback(
    (files: FileList | null) => {
      if (!files || files.length === 0) return;
      const file = files[0];
      if (file) onFile(file);
    },
    [onFile],
  );

  return (
    <div className="flex flex-col gap-3">
      <div
        role="button"
        tabIndex={0}
        aria-label="Upload Excel workbook"
        aria-disabled={disabled || undefined}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            inputRef.current?.click();
          }
        }}
        onClick={() => !disabled && inputRef.current?.click()}
        onDragOver={(e) => {
          e.preventDefault();
          if (!disabled) setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragOver(false);
          if (!disabled) pick(e.dataTransfer.files);
        }}
        className={`flex flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed p-8 text-center transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50 ${
          dragOver ? "border-primary bg-accent" : "border-border"
        } ${disabled ? "opacity-60" : "cursor-pointer hover:bg-accent/50"}`}
      >
        {processing ? <Spinner className="size-6" /> : <UploadCloudIcon className="size-8 text-muted-foreground" aria-hidden />}
        <div className="text-sm font-medium">Drop an Excel workbook here, or click to browse</div>
        <div className="text-xs text-muted-foreground">.xlsx (and .xls where supported) · up to 1,000,000 transaction rows · processed entirely in your browser</div>
        {fileName && (
          <div className="text-xs text-muted-foreground" dir="auto">
            {fileName}
            {fileSizeBytes !== undefined ? ` · ${formatBytes(fileSizeBytes)}` : ""}
          </div>
        )}
        <input
          ref={inputRef}
          type="file"
          accept=".xlsx,.xls,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel"
          className="sr-only"
          disabled={disabled}
          onChange={(e) => {
            pick(e.target.files);
            e.target.value = ""; // allow re-selecting same file / replacement
          }}
        />
      </div>
      <div>
        <Button variant="outline" size="sm" disabled={disabled} onClick={() => inputRef.current?.click()}>
          Replace workbook
        </Button>
      </div>
    </div>
  );
}
