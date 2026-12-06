/** Validate a user-confirmed mapping against the actual sheet dimensions. */
import { ColumnMappingSchema } from "@/schemas/mapping.schema";
import type { ColumnMapping } from "./types";

export function parseColumnMapping(input: unknown): ColumnMapping {
  return ColumnMappingSchema.parse(input);
}

export function validateMappingForSheet(
  mapping: ColumnMapping,
  colCount: number,
): { ok: true; mapping: ColumnMapping } | { ok: false; reasons: string[] } {
  const reasons: string[] = [];
  const parsed = ColumnMappingSchema.safeParse(mapping);
  if (!parsed.success) {
    return { ok: false, reasons: ["Card and shop columns must be two different columns."] };
  }
  if (mapping.cardColumn >= colCount) reasons.push("Card column is outside the worksheet.");
  if (mapping.shopColumn >= colCount) reasons.push("Shop column is outside the worksheet.");
  if (reasons.length > 0) return { ok: false, reasons };
  return { ok: true, mapping };
}
