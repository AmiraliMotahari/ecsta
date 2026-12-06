/**
 * Text normalization. Framework-independent; shared by parsing, matching,
 * aggregation, filtering, export, and tests.
 *
 * Card identifiers are ALWAYS strings. We never parse them as numbers,
 * never reconstruct masked/incomplete identifiers, and never fuzzy-match.
 */

/** Invisible Unicode formatting characters removed before any matching. */
const INVISIBLE_FORMATTING = new RegExp(
  `[${[
    "\u00AD", // soft hyphen
    "\u034F", // combining grapheme joiner
    "\u061C", // Arabic letter mark
    "\u180E", // Mongolian vowel separator
    "\u200B-\u200F", // ZWSP, ZWNJ, ZWJ, LRM (U+200E), RLM (U+200F)
    "\u202A-\u202E", // bidi embeddings/overrides
    "\u2060-\u2064", // word joiner, invisible operators
    "\u2066-\u206F", // bidi isolates + deprecated
    "\uFEFF", // BOM / zero-width no-break space
    "\uFFF9-\uFFFB", // interlinear annotation
  ].join("")}]`,
  "g",
);

/** Persian (U+06F0–U+06F9) and Arabic-Indic (U+0660–U+0669) digits → ASCII. */
const DIGIT_MAP: Record<string, string> = {};
for (let i = 0; i < 10; i++) {
  DIGIT_MAP[String.fromCharCode(0x06f0 + i)] = String(i); // Persian
  DIGIT_MAP[String.fromCharCode(0x0660 + i)] = String(i); // Arabic-Indic
}

/**
 * Explicit, centralized Persian/Arabic character-equivalence map applied to
 * normalized matching keys (never to display values). No fuzzy matching.
 */
export const PERSIAN_ARABIC_EQUIVALENCES: Readonly<Record<string, string>> = {
  "\u064A": "\u06CC", // ARABIC YEH -> FARSI YEH
  "\u0643": "\u06A9", // ARABIC KAF -> KEHEH
  "\u0629": "\u0647", // TEH MARBUTA -> HEH
  "\u06C0": "\u0647", // HEH WITH YEH ABOVE -> HEH
  "\u06C1": "\u0647", // HEH GOAL -> HEH
  "\u0623": "\u0627", // ALEF WITH HAMZA ABOVE -> ALEF
  "\u0625": "\u0627", // ALEF WITH HAMZA BELOW -> ALEF
  "\u0622": "\u0627", // ALEF WITH MADDA -> ALEF
  "\u0671": "\u0627", // ALEF WASLA -> ALEF
  "\u0649": "\u06CC", // ALEF MAKSURA -> FARSI YEH
  "\u0626": "\u06CC", // YEH WITH HAMZA -> FARSI YEH
  "\u0624": "\u0648", // WAW WITH HAMZA -> WAW
};

function applyEquivalences(s: string): string {
  let out = "";
  for (const ch of s) {
    out += PERSIAN_ARABIC_EQUIVALENCES[ch] ?? ch;
  }
  return out;
}

function normalizeDigits(s: string): string {
  let out = "";
  for (const ch of s) out += DIGIT_MAP[ch] ?? ch;
  return out;
}

export function stripInvisibleFormatting(s: string): string {
  return s.replace(INVISIBLE_FORMATTING, "");
}

/** Safe string extraction for untrusted cell values; never a number. */
export function rawCellToString(value: unknown): string {
  if (value == null) return "";
  if (typeof value === "string") return value;
  if (typeof value === "number") {
    if (!Number.isFinite(value)) return "";
    return numberToPlainString(value);
  }
  if (typeof value === "boolean") return value ? "TRUE" : "FALSE";
  if (value instanceof Date) return value.toISOString();
  return String(value);
}

/** Convert a number to a non-scientific plain string (no precision invented). */
export function numberToPlainString(value: number): string {
  if (!Number.isFinite(value)) return "";
  if (Object.is(value, -0)) return "0";
  const s = String(value);
  if (!/[eE]/.test(s)) return s;
  // Expand exponent notation without adding precision.
  const [mantissa, expStr] = s.split(/[eE]/);
  const exp = Number(expStr);
  const neg = mantissa.startsWith("-");
  const body = neg ? mantissa.slice(1) : mantissa;
  const [intPart, fracPart = ""] = body.split(".");
  const digits = intPart + fracPart;
  const pointPos = intPart.length + exp;
  let out: string;
  if (pointPos <= 0) out = "0." + "0".repeat(-pointPos) + digits;
  else if (pointPos >= digits.length) out = digits + "0".repeat(pointPos - digits.length);
  else out = digits.slice(0, pointPos) + "." + digits.slice(pointPos);
  return (neg ? "-" : "") + out;
}

/**
 * Canonical card identifier for comparison/aggregation.
 * strip invisibles -> NFKC -> Persian/Arabic digits to ASCII -> trim.
 * Preserves hyphens, masking (##), leading zeros, and all meaningful chars.
 */
export function normalizeCardNumber(raw: unknown): string {
  const s = rawCellToString(raw);
  const cleaned = stripInvisibleFormatting(s).normalize("NFKC");
  return normalizeDigits(cleaned).trim();
}

/** Human-readable card value from original cleaned input (no formatting). */
export function cleanDisplayCardNumber(raw: unknown): string {
  return stripInvisibleFormatting(rawCellToString(raw)).normalize("NFKC").trim();
}

/**
 * Canonical shop key. strip invisibles -> NFKC -> digit map -> trim ->
 * collapse whitespace -> explicit Persian/Arabic equivalence map.
 * Display value kept separately; no fuzzy matching.
 */
export function normalizeShopKey(raw: unknown): string {
  const s = stripInvisibleFormatting(rawCellToString(raw)).normalize("NFKC");
  const digits = normalizeDigits(s).replace(/\s+/gu, " ").trim();
  return applyEquivalences(digits);
}

/** Readable shop display value: cleaned original, whitespace collapsed. */
export function cleanShopDisplay(raw: unknown): string {
  return stripInvisibleFormatting(rawCellToString(raw))
    .normalize("NFKC")
    .replace(/\s+/gu, " ")
    .trim();
}

/** Deterministic label choice among variants: lexicographic minimum. */
export function pickDisplayLabel(a: string, b: string): string {
  return a <= b ? a : b;
}

/** Normalized header text for alias matching. */
export function normalizeHeaderText(raw: unknown): string {
  const s = stripInvisibleFormatting(rawCellToString(raw)).normalize("NFKC");
  return applyEquivalences(normalizeDigits(s)).replace(/\s+/gu, " ").trim().toLowerCase();
}

/** Normalize user-entered card search consistently with card normalization. */
export function normalizeCardSearchQuery(query: string): string {
  return normalizeCardNumber(query);
}

export function isValidCardNumber(normalized: string): boolean {
  return normalized.length > 0;
}

export function isValidShopKey(normalized: string): boolean {
  return normalized.length > 0;
}
