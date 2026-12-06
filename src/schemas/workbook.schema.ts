import { z } from "zod";
import { ColumnMappingSchema } from "./mapping.schema";

export const AnalysisStatsSchema = z.object({
  totalRows: z.number().int().nonnegative(),
  rowsWithValidCard: z.number().int().nonnegative(),
  rowsWithMissingCard: z.number().int().nonnegative(),
  rowsWithMissingShop: z.number().int().nonnegative(),
  uniqueCards: z.number().int().nonnegative(),
  uniqueShops: z.number().int().nonnegative(),
  uniquePairs: z.number().int().nonnegative(),
  customersWithMultipleTransactions: z.number().int().nonnegative(),
  customersAtMultipleShops: z.number().int().nonnegative(),
});

export const CustomerShopRecordSchema = z.object({
  cardNumber: z.string(),
  displayCardNumber: z.string(),
  shopKey: z.string(),
  shopName: z.string(),
  shopFrequency: z.number().int().nonnegative(),
  totalCardFrequency: z.number().int().nonnegative(),
  numberOfShops: z.number().int().nonnegative(),
});

export const ShopInfoSchema = z.object({
  key: z.string(),
  name: z.string(),
  transactionCount: z.number().int().nonnegative(),
});

export const AnalysisResultSchema = z.object({
  stats: AnalysisStatsSchema,
  pairs: z.array(CustomerShopRecordSchema),
  shops: z.array(ShopInfoSchema),
  fileName: z.string(),
  sheetName: z.string(),
  headerRow: z.number().int().nonnegative(),
  mapping: ColumnMappingSchema,
  fileSizeBytes: z.number().int().nonnegative(),
});

export const SheetInfoSchema = z.object({
  name: z.string(),
  rowCount: z.number().int().nonnegative(),
  colCount: z.number().int().nonnegative(),
  hasData: z.boolean(),
});

export const ColumnHeaderInfoSchema = z.object({
  index: z.number().int().nonnegative(),
  header: z.string(),
  normalizedHeader: z.string(),
  samples: z.array(z.string()),
});

export const DetectionInfoSchema = z.object({
  sheetName: z.string(),
  headerRow: z.number().int().nonnegative(),
  mapping: ColumnMappingSchema.nullable(),
  confidence: z.enum(["high", "low", "none"]),
  duplicateHeaders: z.array(z.string()),
  availableColumns: z.array(ColumnHeaderInfoSchema),
  sheetNames: z.array(z.string()),
  reasons: z.array(z.string()),
});
