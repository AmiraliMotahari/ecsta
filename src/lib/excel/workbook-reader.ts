import * as XLSX from "xlsx";
import { stripInvisibleFormatting, numberToPlainString } from "./normalization";

export type WorkbookErrorCode =
  | "invalid-file-type"
  | "invalid-workbook"
  | "password-protected"
  | "empty-workbook"
  | "empty-worksheet"
  | "file-too-large"
  | "unsupported-browser";

export class WorkbookError extends Error {
  readonly code: WorkbookErrorCode;
  constructor(code: WorkbookErrorCode, message: string) {
    super(message);
    this.name = "WorkbookError";
    this.code = code;
  }
}

export interface Worksheet {
  name: string;
  /** Rows reported by worksheet range (includes possibly-empty trailing rows). */
  rowCount: number;
  colCount: number;
  /** Raw text of a cell; "" when empty. Never a number. */
  cellText(row: number, col: number): string;
  /** True when no cell in the row has meaningful content (formatting-only counts as empty). */
  rowIsEmpty(row: number): boolean;
}

export interface Workbook {
  sheetNames: string[];
  sheet(name: string): Worksheet | null;
}

const SUPPORTED_EXTENSIONS = [".xlsx", ".xls"];

export function isSupportedFileName(fileName: string): boolean {
  const lower = fileName.toLowerCase();
  return SUPPORTED_EXTENSIONS.some((ext) => lower.endsWith(ext));
}

export function fileExtension(fileName: string): string {
  const i = fileName.lastIndexOf(".");
  return i >= 0 ? fileName.slice(i).toLowerCase() : "";
}

/** Choose display string for a numeric cell; never invents precision. */
function numericCellToString(v: number, w: string | undefined): string {
  if (!Number.isFinite(v)) return "";
  if (typeof w === "string" && w.length > 0) {
    const compact = w.replace(/\s/g, "");
    if (/^-?\d+$/.test(compact) && Number(compact) === v) return compact; // keeps leading zeros
    if (/^-?\d+\.\d+$/.test(compact) && Number(compact) === v) return compact;
  }
  return numberToPlainString(v);
}

function cellTextFrom(ws: XLSX.WorkSheet, row: number, col: number): string {
  const addr = XLSX.utils.encode_cell({ r: row, c: col });
  const cell = ws[addr] as XLSX.CellObject | undefined;
  if (!cell) return "";
  return cellToText(cell);
}

export function cellToText(cell: XLSX.CellObject): string {
  switch (cell.t) {
    case "s":
      return typeof cell.v === "string" ? cell.v : String(cell.v ?? "");
    case "n": {
      const v = typeof cell.v === "number" ? cell.v : Number(cell.v);
      return numericCellToString(v, cell.w);
    }
    case "b":
      return cell.v ? "TRUE" : "FALSE";
    case "d": {
      const v = cell.v;
      if (v instanceof Date) return v.toISOString();
      if (typeof cell.w === "string" && cell.w) return cell.w;
      return v == null ? "" : String(v);
    }
    case "e":
      return typeof cell.w === "string" && cell.w ? cell.w : String(cell.w ?? cell.v ?? "");
    case "z":
      return "";
    default:
      return cell.v == null ? "" : String(cell.v);
  }
}

function isMeaningfulText(text: string): boolean {
  return stripInvisibleFormatting(text).trim().length > 0;
}

function wrapSheet(ws: XLSX.WorkSheet, name: string): Worksheet {
  const ref = typeof ws["!ref"] === "string" ? ws["!ref"] : "A1";
  const range = XLSX.utils.decode_range(ref);
  const rowCount = Math.max(0, range.e.r + 1);
  const colCount = Math.max(0, range.e.c + 1);

  return {
    name,
    rowCount,
    colCount,
    cellText(row: number, col: number): string {
      if (row < 0 || col < 0 || row >= rowCount || col >= colCount) return "";
      return cellTextFrom(ws, row, col);
    },
    rowIsEmpty(row: number): boolean {
      if (row < 0 || row >= rowCount) return true;
      // Scan every column in the row; any meaningful cell => non-empty transaction.
      for (let c = 0; c < colCount; c++) {
        const addr = XLSX.utils.encode_cell({ r: row, c });
        const cell = ws[addr] as XLSX.CellObject | undefined;
        if (!cell) continue;
        if (cell.t === "z") continue; // stub
        if (cell.t === "n") {
          if (typeof cell.v === "number" && Number.isFinite(cell.v)) return false;
          continue;
        }
        if (cell.t === "b") return false;
        if (cell.t === "d") return false;
        if (cell.t === "e") {
          // an error cell still means the row has content
          if (cell.w || cell.v != null) return false;
          continue;
        }
        if (isMeaningfulText(cellToText(cell))) return false;
      }
      return true;
    },
  };
}

/** Parse workbook bytes. `data` is never mutated; SheetJS copies what it needs. */
export function readWorkbook(data: ArrayBuffer, fileName: string): Workbook {
  if (!isSupportedFileName(fileName)) {
    throw new WorkbookError("invalid-file-type", `Unsupported file type. Provide a .xlsx or .xls file.`);
  }
  if (data.byteLength === 0) {
    throw new WorkbookError("invalid-workbook", "The file is empty.");
  }

  let wb: XLSX.WorkBook;
  try {
    wb = XLSX.read(data, {
      type: "array",
      cellDates: false,
      cellNF: false,
      cellStyles: false,
      raw: true,
      dense: false,
      sheetStubs: false,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (/password|encrypt/i.test(msg)) {
      throw new WorkbookError("password-protected", "The workbook is password-protected. Remove protection and try again.");
    }
    throw new WorkbookError("invalid-workbook", `The workbook could not be read. It may be corrupted. (${msg})`);
  }

  if (!wb || !wb.SheetNames || wb.SheetNames.length === 0) {
    throw new WorkbookError("empty-workbook", "The workbook contains no worksheets.");
  }

  const sheets = new Map<string, Worksheet>();
  for (const sheetName of wb.SheetNames) {
    const ws = wb.Sheets[sheetName];
    if (ws) sheets.set(sheetName, wrapSheet(ws, sheetName));
  }

  return {
    sheetNames: [...wb.SheetNames],
    sheet(name: string): Worksheet | null {
      return sheets.get(name) ?? null;
    },
  };
}

export { XLSX };
