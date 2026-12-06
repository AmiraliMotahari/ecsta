/** Core data model shared by parsing, aggregation, filtering, export, and UI. */

export type AnalysisPhase =
  | "reading-file"
  | "validating-workbook"
  | "parsing-worksheet"
  | "normalizing-records"
  | "aggregating-transactions"
  | "preparing-results"
  | "exporting-excel"
  | "completed"
  | "failed";

export interface ColumnMapping {
  /** 0-based column index holding the customer card identifier. */
  cardColumn: number;
  /** 0-based column index holding the shop name. */
  shopColumn: number;
}

export type MappingConfidence = "high" | "low" | "none";

export interface ColumnHeaderInfo {
  index: number;
  /** Raw header text (cleaned for display). */
  header: string;
  /** Normalized header text used for matching. */
  normalizedHeader: string;
  /** Up to 3 sample data values from this column. */
  samples: string[];
}

export interface SheetInfo {
  name: string;
  rowCount: number;
  colCount: number;
  /** Whether any data row exists below the detected header. */
  hasData: boolean;
}

export interface DetectionInfo {
  sheetName: string;
  /** 0-based header row index. */
  headerRow: number;
  mapping: ColumnMapping | null;
  confidence: MappingConfidence;
  /** Normalized header names that appear more than once. */
  duplicateHeaders: string[];
  /** All columns on the header row for manual mapping. */
  availableColumns: ColumnHeaderInfo[];
  /** All worksheet names in the workbook. */
  sheetNames: string[];
  /** Human-readable reasons a mapping could not be confirmed. */
  reasons: string[];
}

/** One aggregated unique customer–shop pair. */
export interface CustomerShopRecord {
  /** Canonical normalized card identifier. */
  cardNumber: string;
  /** Human-readable identifier from original cleaned input (deterministic). */
  displayCardNumber: string;
  /** Canonical normalized shop key. */
  shopKey: string;
  /** Deterministic readable shop label (original, not translated). */
  shopName: string;
  /** Transactions for this card at this shop. */
  shopFrequency: number;
  /** Transactions for this card across the entire dataset. */
  totalCardFrequency: number;
  /** Distinct valid shops for this card across the entire dataset. */
  numberOfShops: number;
}

export interface ShopInfo {
  key: string;
  name: string;
  /** Non-empty transaction rows at this shop (valid or missing card). */
  transactionCount: number;
}

export interface AnalysisStats {
  /** Total non-empty transaction rows. */
  totalRows: number;
  /** Rows with a valid normalized card identifier. */
  rowsWithValidCard: number;
  /** Rows without a usable card identifier (still counted in totalRows). */
  rowsWithMissingCard: number;
  /** Rows with no shop name after normalization. */
  rowsWithMissingShop: number;
  /** Distinct valid normalized card identifiers. */
  uniqueCards: number;
  /** Distinct normalized shops (rows with missing shop excluded). */
  uniqueShops: number;
  /** Distinct card–shop pairs. */
  uniquePairs: number;
  /** Customers with more than one transaction. */
  customersWithMultipleTransactions: number;
  /** Customers appearing at more than one shop. */
  customersAtMultipleShops: number;
}

export interface AnalysisResult {
  stats: AnalysisStats;
  pairs: CustomerShopRecord[];
  shops: ShopInfo[];
  fileName: string;
  sheetName: string;
  headerRow: number;
  mapping: ColumnMapping;
  /** Source file size in bytes (for display only). */
  fileSizeBytes: number;
}

export type ExportType = "filtered" | "all";

export interface ActiveFilters {
  /** Normalized shop keys selected. */
  shopKeys: string[];
  /** Readable shop labels for the selected keys (for Summary). */
  shopNames: string[];
  /** Card search string as entered. */
  cardQuery: string;
  /** Normalized card search string actually applied. */
  normalizedCardQuery: string;
  /** Minimum total transactions per customer applied; default 1. */
  minTransactions?: number;
}

export interface CustomerDetail {
  cardNumber: string;
  displayCardNumber: string;
  totalCardFrequency: number;
  numberOfShops: number;
  shops: { shopKey: string; shopName: string; shopFrequency: number }[];
}
