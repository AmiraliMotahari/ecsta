import { z } from "zod";

/** Column mapping: 0-based column indices. */
export const ColumnMappingSchema = z
  .object({
    cardColumn: z.number().int().nonnegative(),
    shopColumn: z.number().int().nonnegative(),
  })
  .refine((m) => m.cardColumn !== m.shopColumn, {
    message: "Card and shop columns must be different",
  });

export type ColumnMappingInput = z.infer<typeof ColumnMappingSchema>;
