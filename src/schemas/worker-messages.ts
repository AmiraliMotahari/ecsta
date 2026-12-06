import { z } from "zod";
import { ColumnMappingSchema } from "./mapping.schema";
import {
  AnalysisResultSchema,
  AnalysisStatsSchema,
  CustomerShopRecordSchema,
  DetectionInfoSchema,
  SheetInfoSchema,
} from "./workbook.schema";

export const AnalysisPhaseSchema = z.enum([
  "reading-file",
  "validating-workbook",
  "parsing-worksheet",
  "normalizing-records",
  "aggregating-transactions",
  "preparing-results",
  "exporting-excel",
  "completed",
  "failed",
]);

export const WorkerErrorSchema = z.object({
  code: z.string(),
  message: z.string(),
});

// ---- Requests (main -> worker) ----

export const WorkerRequestSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("load"),
    requestId: z.string(),
    buffer: z.instanceof(ArrayBuffer),
    fileName: z.string(),
    fileSizeBytes: z.number().int().nonnegative(),
    maxFileSizeBytes: z.number().int().positive().optional(),
  }),
  z.object({
    type: z.literal("detect"),
    requestId: z.string(),
    sheetName: z.string(),
    headerRow: z.number().int().nonnegative().optional(),
  }),
  z.object({
    type: z.literal("analyze"),
    requestId: z.string(),
    sheetName: z.string(),
    headerRow: z.number().int().nonnegative(),
    mapping: ColumnMappingSchema,
  }),
  z.object({ type: z.literal("cancel"), requestId: z.string() }),
  z.object({ type: z.literal("teardown") }),
]);

export type WorkerRequest = z.infer<typeof WorkerRequestSchema>;

// ---- Responses (worker -> main) ----

export const WorkerResponseSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("progress"),
    requestId: z.string(),
    phase: AnalysisPhaseSchema,
    processedRows: z.number().int().nonnegative().optional(),
    totalRows: z.number().int().nonnegative().optional(),
    message: z.string(),
  }),
  z.object({
    type: z.literal("workbook-loaded"),
    requestId: z.string(),
    sheets: z.array(SheetInfoSchema),
    sheetNames: z.array(z.string()),
    suggestedSheet: z.string().nullable(),
    fileName: z.string(),
    fileSizeBytes: z.number().int().nonnegative(),
  }),
  z.object({
    type: z.literal("detection"),
    requestId: z.string(),
    detection: DetectionInfoSchema,
  }),
  z.object({
    type: z.literal("result"),
    requestId: z.string(),
    result: AnalysisResultSchema,
  }),
  z.object({
    type: z.literal("error"),
    requestId: z.string().nullable(),
    error: WorkerErrorSchema,
  }),
  z.object({
    type: z.literal("cancelled"),
    requestId: z.string(),
  }),
]);

export type WorkerResponse = z.infer<typeof WorkerResponseSchema>;
export type WorkerError = z.infer<typeof WorkerErrorSchema>;

// ---- Export worker protocol ----

const ActiveFiltersSchema = z.object({
  shopKeys: z.array(z.string()),
  shopNames: z.array(z.string()),
  cardQuery: z.string(),
  normalizedCardQuery: z.string(),
  minTransactions: z.number().int().positive().optional(),
});

const ExportPairsRequestSchema = z.object({
  type: z.literal("export"),
  requestId: z.string(),
  pairs: z.array(CustomerShopRecordSchema),
  stats: AnalysisStatsSchema,
  exportType: z.enum(["filtered", "all"]),
  activeFilters: ActiveFiltersSchema.optional(),
  sourceFileName: z.string().optional(),
  sourceSheetName: z.string().optional(),
  fileName: z.string(),
});

const nonNegativeInt = z.number().int().nonnegative();

const OtherShopSchema = z.object({
  shopKey: z.string(),
  shopName: z.string(),
  shopFrequency: nonNegativeInt,
});

const ShopCustomerEntrySchema = z.object({
  cardNumber: z.string(),
  displayCardNumber: z.string(),
  shopFrequency: nonNegativeInt,
  totalCardFrequency: nonNegativeInt,
  numberOfShops: nonNegativeInt,
  otherShops: z.array(OtherShopSchema),
  otherShopCount: nonNegativeInt,
});

const OtherShopSummarySchema = z.object({
  shopKey: z.string(),
  shopName: z.string(),
  customerCount: nonNegativeInt,
  totalShopFrequency: nonNegativeInt,
  shareOfAnalyzedCustomers: z.number().nonnegative(),
});

export const ExportShopAnalysisRequestSchema = z.object({
  type: z.literal("export-shop-analysis"),
  requestId: z.string(),
  shopKey: z.string(),
  shopName: z.string(),
  totalShopTransactions: nonNegativeInt,
  uniqueCustomers: nonNegativeInt,
  analyzedCustomerCount: nonNegativeInt,
  customersWithNoOtherShops: nonNegativeInt,
  metric: z.enum(["shopFrequency", "totalCardFrequency"]),
  limit: z.union([nonNegativeInt, z.literal("all")]),
  customers: z.array(ShopCustomerEntrySchema),
  otherShops: z.array(OtherShopSummarySchema),
  sourceFileName: z.string().optional(),
  sourceSheetName: z.string().optional(),
  fileName: z.string(),
});

export const ExportRequestSchema = z.discriminatedUnion("type", [
  ExportPairsRequestSchema,
  ExportShopAnalysisRequestSchema,
]);

export type ExportRequest = z.infer<typeof ExportRequestSchema>;
export type ExportPairsRequest = z.infer<typeof ExportPairsRequestSchema>;
export type ExportShopAnalysisRequest = z.infer<typeof ExportShopAnalysisRequestSchema>;

export const ExportResponseSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("progress"),
    requestId: z.string(),
    phase: z.enum(["exporting-excel", "completed"]),
    processedRows: z.number().int().nonnegative().optional(),
    totalRows: z.number().int().nonnegative().optional(),
    message: z.string(),
  }),
  z.object({
    type: z.literal("result"),
    requestId: z.string(),
    bytes: z.instanceof(Uint8Array),
    fileName: z.string(),
    exportedPairCount: z.number().int().nonnegative(),
  }),
  z.object({
    type: z.literal("error"),
    requestId: z.string(),
    error: WorkerErrorSchema,
  }),
]);

export type ExportResponse = z.infer<typeof ExportResponseSchema>;
