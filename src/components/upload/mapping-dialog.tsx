"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { ColumnMapping, DetectionInfo } from "@/lib/excel/types";

export interface MappingDialogProps {
  open: boolean;
  detection: DetectionInfo | null;
  sheetNames: string[];
  errorMessage?: string | null;
  onConfirm: (sheetName: string, headerRow: number, mapping: ColumnMapping) => void;
  onSelectSheet: (sheetName: string, headerRow?: number) => void;
  onCancel?: () => void;
}

export function MappingDialog(props: MappingDialogProps) {
  const { open, detection } = props;
  // remount form whenever detection changes; keyed state instead of syncing in an effect
  const formKey = detection
    ? `${detection.sheetName}|${detection.headerRow}|${detection.mapping?.cardColumn ?? -1}|${detection.mapping?.shopColumn ?? -1}`
    : "none";
  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) props.onCancel?.(); }}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Confirm column mapping</DialogTitle>
          <DialogDescription>
            We couldn&apos;t confidently detect the required columns. Choose the worksheet, header row, card-number column, and shop column.
          </DialogDescription>
        </DialogHeader>
        <MappingForm key={formKey} {...props} />
      </DialogContent>
    </Dialog>
  );
}

function MappingForm(props: MappingDialogProps) {
  const { detection, sheetNames, errorMessage, onConfirm, onSelectSheet } = props;
  const [sheetName, setSheetName] = useState(detection?.sheetName ?? "");
  const [headerRow, setHeaderRow] = useState(detection?.headerRow ?? 0);
  const [cardColumn, setCardColumn] = useState(detection?.mapping?.cardColumn ?? -1);
  const [shopColumn, setShopColumn] = useState(detection?.mapping?.shopColumn ?? -1);

  const columns = detection?.availableColumns ?? [];
  const canConfirm = cardColumn >= 0 && shopColumn >= 0 && cardColumn !== shopColumn;

  return (
    <>

        {errorMessage && <p className="text-sm text-destructive">{errorMessage}</p>}

        <FieldGroup>
          <Field>
            <FieldLabel htmlFor="sheet-select">Worksheet</FieldLabel>
            <Select
              value={sheetName}
              onValueChange={(v) => {
                const name = String(v);
                setSheetName(name);
                onSelectSheet(name, headerRow);
              }}
            >
              <SelectTrigger id="sheet-select" className="w-full">
                <SelectValue placeholder="Select worksheet" />
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  {sheetNames.map((name) => (
                    <SelectItem key={name} value={name}>
                      <span dir="auto">{name}</span>
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
          </Field>

          <Field>
            <FieldLabel htmlFor="header-row">Header row (1-based)</FieldLabel>
            <Input
              id="header-row"
              type="number"
              min={1}
              value={headerRow + 1}
              onChange={(e) => {
                const n = Math.max(1, Math.floor(Number(e.target.value) || 1));
                setHeaderRow(n - 1);
              }}
              onBlur={() => onSelectSheet(sheetName, headerRow)}
            />
          </Field>

          <Field>
            <FieldLabel htmlFor="card-column">Card number column</FieldLabel>
            <Select value={cardColumn >= 0 ? String(cardColumn) : ""} onValueChange={(v) => setCardColumn(Number(v))}>
              <SelectTrigger id="card-column" className="w-full">
                <SelectValue placeholder="Select card column" />
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  {columns.map((col) => (
                    <SelectItem key={col.index} value={String(col.index)}>
                      <span dir="auto">{col.header}</span>
                      {col.samples[0] ? <span className="text-muted-foreground" dir="auto"> · {col.samples[0]}</span> : null}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
          </Field>

          <Field>
            <FieldLabel htmlFor="shop-column">Shop name column</FieldLabel>
            <Select value={shopColumn >= 0 ? String(shopColumn) : ""} onValueChange={(v) => setShopColumn(Number(v))}>
              <SelectTrigger id="shop-column" className="w-full">
                <SelectValue placeholder="Select shop column" />
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  {columns.map((col) => (
                    <SelectItem key={col.index} value={String(col.index)}>
                      <span dir="auto">{col.header}</span>
                      {col.samples[0] ? <span className="text-muted-foreground" dir="auto"> · {col.samples[0]}</span> : null}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
          </Field>
        </FieldGroup>

        {detection?.reasons && detection.reasons.length > 0 && (
          <ul className="list-disc pl-5 text-xs text-muted-foreground">
            {detection.reasons.map((r, i) => <li key={i}>{r}</li>)}
          </ul>
        )}
        {detection?.duplicateHeaders && detection.duplicateHeaders.length > 0 && (
          <p className="text-xs text-muted-foreground">
            Duplicate headers detected: {detection.duplicateHeaders.join(", ")}. Pick the correct column explicitly.
          </p>
        )}

        <DialogFooter>
          <Button
            disabled={!canConfirm}
            onClick={() => onConfirm(sheetName, headerRow, { cardColumn, shopColumn })}
          >
            Confirm mapping
          </Button>
        </DialogFooter>
    </>
  );
}
