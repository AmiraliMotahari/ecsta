import type {
  ColumnHeaderInfo,
  ColumnMapping,
  DetectionInfo,
  MappingConfidence,
} from "./types";
import { HEADER_SCAN_ROWS } from "./limits";
import { normalizeHeaderText } from "./normalization";

/** Header aliases. Matching uses normalized header text; nothing is hardcoded
 * to a sheet name, header row, or column position. */
const CARD_HEADER_ALIASES = [
  "شماره کارت",
  "شماره‌کارت",
  "شماره کارت مشتری",
  "شماره کارت خریدار",
  "کارت",
  "کارت مشتری",
  "شماره کارت بانکی",
  "شماره کارت عضویت",
  "کارت بانکی",
  "card number",
  "card no",
  "cardno",
  "card id",
  "cardid",
  "customer id",
  "customer number",
  "customer identifier",
  "customer card",
  "customer card number",
  "card",
  "pan",
  "member id",
  "client id",
].map(normalizeHeaderText);

const SHOP_HEADER_ALIASES = [
  "فروشگاه",
  "نام فروشگاه",
  "فروشگاه مشتری",
  "شعبه فروشگاه",
  "شعبه",
  "نام شعبه",
  "shop",
  "shop name",
  "store",
  "store name",
  "merchant",
  "merchant name",
  "vendor",
  "outlet",
  "branch",
].map(normalizeHeaderText);

/** Minimum score to accept automatic mapping without user confirmation. */
const CONFIDENCE_HIGH_SCORE = 3;

function matches(alias: string, normalizedHeader: string): boolean {
  if (!normalizedHeader) return false;
  if (normalizedHeader === alias) return true;
  // Header containing an alias as a whole phrase (e.g. "شماره کارت مشتری").
  const padded = ` ${normalizedHeader} `;
  const aliasPadded = ` ${alias} `;
  return padded.includes(aliasPadded);
}

function scoreHeader(normalizedHeader: string, aliases: string[]): number {
  let best = 0;
  for (const alias of aliases) {
    if (normalizedHeader === alias) return 3;
    if (matches(alias, normalizedHeader)) best = Math.max(best, 2);
  }
  return best;
}

export interface HeaderCandidate {
  headerRow: number;
  cardColumn: number | null;
  shopColumn: number | null;
  cardScore: number;
  shopScore: number;
  duplicateHeaders: string[];
  score: number;
}

export function findHeaderCandidates(
  getCell: (row: number, col: number) => string,
  rowCount: number,
  colCount: number,
  scanRows = HEADER_SCAN_ROWS,
): HeaderCandidate[] {
  const candidates: HeaderCandidate[] = [];
  const limit = Math.min(rowCount, scanRows);
  for (let r = 0; r < limit; r++) {
    const headers: string[] = [];
    for (let c = 0; c < colCount; c++) headers.push(normalizeHeaderText(getCell(r, c)));
    const nonEmpty = headers.filter((h) => h.length > 0);
    if (nonEmpty.length === 0) continue;

    const seen = new Map<string, number>();
    const duplicates = new Set<string>();
    for (const h of nonEmpty) {
      seen.set(h, (seen.get(h) ?? 0) + 1);
      if ((seen.get(h) ?? 0) > 1) duplicates.add(h);
    }

    const cardHits: { column: number; score: number; header: string }[] = [];
    const shopHits: { column: number; score: number; header: string }[] = [];
    headers.forEach((h, c) => {
      const cs = scoreHeader(h, CARD_HEADER_ALIASES);
      if (cs > 0) cardHits.push({ column: c, score: cs, header: h });
      const ss = scoreHeader(h, SHOP_HEADER_ALIASES);
      if (ss > 0) shopHits.push({ column: c, score: ss, header: h });
    });

    const pickBest = (hits: { column: number; score: number; header: string }[]) => {
      if (hits.length === 0) return { column: null as number | null, score: 0, dup: false };
      const maxScore = Math.max(...hits.map((h) => h.score));
      const atMax = hits.filter((h) => h.score === maxScore);
      // Same header text repeated, or two columns tied at top score -> ambiguous.
      const dup =
        atMax.length > 1 ||
        atMax.some((h) => (seen.get(h.header) ?? 0) > 1);
      return { column: atMax[0]!.column, score: maxScore, dup };
    };

    const cardPick = pickBest(cardHits);
    const shopPick = pickBest(shopHits);
    const cardColumn = cardPick.column;
    const shopColumn = shopPick.column;
    const cardScore = cardPick.dup ? Math.min(cardPick.score, 1) : cardPick.score;
    const shopScore = shopPick.dup ? Math.min(shopPick.score, 1) : shopPick.score;

    candidates.push({
      headerRow: r,
      cardColumn,
      shopColumn,
      cardScore,
      shopScore,
      duplicateHeaders: [...duplicates],
      score: cardScore + shopScore,
    });
  }
  return candidates.sort((a, b) => b.score - a.score || a.headerRow - b.headerRow);
}

export function detectHeaderAndMapping(
  getCell: (row: number, col: number) => string,
  rowCount: number,
  colCount: number,
  sheetName: string,
  sheetNames: string[],
  scanRows = HEADER_SCAN_ROWS,
): DetectionInfo {
  const candidates = findHeaderCandidates(getCell, rowCount, colCount, scanRows);
  const best = candidates[0];
  const reasons: string[] = [];

  const headerRow = best?.headerRow ?? 0;
  const headerCells: string[] = [];
  for (let c = 0; c < colCount; c++) headerCells.push(getCell(headerRow, c));

  const availableColumns: ColumnHeaderInfo[] = [];
  for (let c = 0; c < colCount; c++) {
    const header = headerCells[c]?.trim() ?? "";
    const samples: string[] = [];
    for (let r = headerRow + 1; r < Math.min(rowCount, headerRow + 4) && samples.length < 3; r++) {
      const v = getCell(r, c).trim();
      if (v) samples.push(v);
    }
    availableColumns.push({
      index: c,
      header: header || `(unnamed column ${c + 1})`,
      normalizedHeader: normalizeHeaderText(header),
      samples,
    });
  }

  let mapping: ColumnMapping | null = null;
  let confidence: MappingConfidence = "none";

  if (best && best.cardColumn !== null && best.shopColumn !== null) {
    mapping = { cardColumn: best.cardColumn, shopColumn: best.shopColumn };
    if (best.cardScore >= CONFIDENCE_HIGH_SCORE && best.shopScore >= CONFIDENCE_HIGH_SCORE) {
      confidence = "high";
    } else {
      confidence = "low";
      reasons.push("Detected columns do not match known header names exactly; please confirm mapping.");
    }
    if (best.duplicateHeaders.length > 0) {
      confidence = "low";
      reasons.push(`Duplicate header names detected: ${best.duplicateHeaders.join(", ")}.`);
    }
    if (best.cardColumn === best.shopColumn) {
      mapping = null;
      confidence = "none";
      reasons.push("Card and shop resolve to the same column.");
    }
  } else {
    if (!best || best.cardColumn === null) reasons.push("Could not confidently find a card-number column.");
    if (!best || best.shopColumn === null) reasons.push("Could not confidently find a shop-name column.");
  }

  if (rowCount <= headerRow + 1) reasons.push("No data rows found below the header row.");

  return {
    sheetName,
    headerRow,
    mapping,
    confidence,
    duplicateHeaders: best?.duplicateHeaders ?? [],
    availableColumns,
    sheetNames,
    reasons,
  };
}

/** Pick the sheet most likely to hold transactions (best header score). */
export function pickBestSheet(
  sheets: { name: string; rowCount: number; colCount: number }[],
  getCellForSheet: (sheetName: string, row: number, col: number) => string,
): string | null {
  if (sheets.length === 0) return null;
  let bestName = sheets[0]!.name;
  let bestScore = -1;
  for (const s of sheets) {
    const cands = findHeaderCandidates(
      (r, c) => getCellForSheet(s.name, r, c),
      s.rowCount,
      s.colCount,
    );
    const score = cands[0]?.score ?? 0;
    const hasData = s.rowCount > (cands[0]?.headerRow ?? 0) + 1 ? 1 : 0;
    const total = score * 10 + hasData + Math.min(s.rowCount, 1000) / 100000;
    if (total > bestScore) {
      bestScore = total;
      bestName = s.name;
    }
  }
  return bestName;
}
