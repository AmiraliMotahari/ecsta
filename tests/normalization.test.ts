import { describe, expect, it } from "vitest";
import {
  normalizeCardNumber,
  normalizeShopKey,
  cleanShopDisplay,
  cleanDisplayCardNumber,
  normalizeHeaderText,
  normalizeCardSearchQuery,
  stripInvisibleFormatting,
  numberToPlainString,
  isValidCardNumber,
} from "@/lib/excel/normalization";

describe("card identifier normalization", () => {
  it("always returns a string, never a number", () => {
    expect(typeof normalizeCardNumber(123456)).toBe("string");
    expect(normalizeCardNumber(123456)).toBe("123456");
    expect(normalizeCardNumber(null)).toBe("");
    expect(normalizeCardNumber(undefined)).toBe("");
    expect(normalizeCardNumber("")).toBe("");
  });

  it("removes invisible Unicode formatting chars incl U+200E/U+200F", () => {
    expect(normalizeCardNumber("‎0123‏")).toBe("0123");
    expect(normalizeCardNumber("\u200B0\u200C1\u200D2\uFEFF3")).toBe("0123");
    expect(normalizeCardNumber("\u20660123\u2069")).toBe("0123");
    expect(stripInvisibleFormatting("a­b")).toBe("ab"); // soft hyphen
    expect(normalizeCardNumber("0‎123‏-‎45")).toBe("0123-45");
  });

  it("applies NFKC Unicode normalization", () => {
    expect(normalizeCardNumber("０１２３")).toBe("0123"); // fullwidth digits
    expect(normalizeCardNumber("①②③")).toBe("123"); // circled -> NFKC
  });

  it("converts Persian and Arabic-Indic digits to ASCII for comparison", () => {
    expect(normalizeCardNumber("۰۱۲۳۴۵۶۷۸۹")).toBe("0123456789"); // Persian
    expect(normalizeCardNumber("٠١٢٣٤٥٦٧٨٩")).toBe("0123456789"); // Arabic-Indic
    expect(normalizeCardNumber("۱۲۳۴-##-۵۶۷۸")).toBe("1234-##-5678");
  });

  it("trims leading/trailing whitespace", () => {
    expect(normalizeCardNumber("  0123  ")).toBe("0123");
    expect(normalizeCardNumber("\t0123\n")).toBe("0123");
  });

  it("preserves leading zeros, hyphens, masking, meaningful chars", () => {
    expect(normalizeCardNumber("0123456789012345")).toBe("0123456789012345");
    expect(normalizeCardNumber("0001234")).toBe("0001234");
    expect(normalizeCardNumber("1234-##-5678")).toBe("1234-##-5678");
    expect(normalizeCardNumber("1234-56-78")).toBe("1234-56-78");
    expect(normalizeCardNumber("####-1234")).toBe("####-1234");
    expect(normalizeCardNumber("ABC123")).toBe("ABC123");
    expect(normalizeCardNumber("-1234")).toBe("-1234");
  });

  it("does not reconstruct masked or incomplete identifiers", () => {
    expect(normalizeCardNumber("1234-##-5678")).not.toBe("12345678");
    expect(normalizeCardNumber("####")).toBe("####");
    expect(normalizeCardNumber("****-1234")).toBe("****-1234");
  });

  it("no fuzzy matching: distinct ids stay distinct", () => {
    expect(normalizeCardNumber("0123")).not.toBe(normalizeCardNumber("123"));
    expect(normalizeCardNumber("1234-##-5678")).not.toBe(normalizeCardNumber("1234-5678"));
  });

  it("missing identifier = empty after normalization; never merged", () => {
    expect(normalizeCardNumber("   ")).toBe("");
    expect(normalizeCardNumber("\u200E\u200F")).toBe("");
    expect(isValidCardNumber(normalizeCardNumber(""))).toBe(false);
    expect(isValidCardNumber(normalizeCardNumber("\u200B"))).toBe(false);
  });

  it("keeps display card readable (cleaned original, not digit-folded)", () => {
    expect(cleanDisplayCardNumber(" ۰۱۲۳ ")).toBe("۰۱۲۳");
    expect(cleanDisplayCardNumber("‎0123‏")).toBe("0123");
  });

  it("card search normalization is consistent with card normalization", () => {
    expect(normalizeCardSearchQuery(" ۱۲۳ ")).toBe("123");
    expect(normalizeCardSearchQuery("‎123‏")).toBe("123");
  });

  it("numberToPlainString avoids exponent notation and invents no precision", () => {
    expect(numberToPlainString(1234)).toBe("1234");
    expect(numberToPlainString(1e21)).toBe("1000000000000000000000");
    expect(numberToPlainString(0.000001)).toBe("0.000001");
    expect(numberToPlainString(-0)).toBe("0");
    expect(numberToPlainString(NaN)).toBe("");
  });
});

describe("shop normalization", () => {
  it("strips invisible chars, applies Unicode normalization, trims + collapses whitespace", () => {
    expect(normalizeShopKey("  فروشگاه   یک  ")).toBe("فروشگاه یک");
    expect(normalizeShopKey("فروشگاه\u200Cیک")).toBe("فروشگاهیک");
    expect(normalizeShopKey("a   b\t\tc")).toBe("a b c");
    expect(normalizeShopKey("‎فروشگاه‏")).toBe("فروشگاه");
  });

  it("applies explicit Persian/Arabic equivalences (Arabic vs Persian forms)", () => {
    expect(normalizeShopKey("كرمان")).toBe(normalizeShopKey("کرمان")); // ك vs ک
    expect(normalizeShopKey("يزد")).toBe(normalizeShopKey("یزد")); // ي vs ی
    expect(normalizeShopKey("الله")).toBe(normalizeShopKey("الله"));
    expect(normalizeShopKey("فروشگاه آراد")).toBe(normalizeShopKey("فروشگاه اراد")); // آ vs ا
  });

  it("normalizes Persian/Arabic digits in shop keys", () => {
    expect(normalizeShopKey("شعبه ۱۲")).toBe(normalizeShopKey("شعبه 12"));
  });

  it("no fuzzy matching of shops", () => {
    expect(normalizeShopKey("فروشگاه یک")).not.toBe(normalizeShopKey("فروشگاه یکی"));
    expect(normalizeShopKey("فروشگاه")).not.toBe(normalizeShopKey("فروشگاها"));
  });

  it("preserves original readable display (not translated)", () => {
    expect(cleanShopDisplay("  فروشگاه   پارس  ")).toBe("فروشگاه پارس");
    expect(cleanShopDisplay("Shop A")).toBe("Shop A");
  });
});

describe("header normalization", () => {
  it("normalizes invisibles, Unicode, whitespace, case", () => {
    expect(normalizeHeaderText("  شماره کارت ")).toBe("شماره کارت");
    expect(normalizeHeaderText("شماره‌کارت")).toBe("شمارهکارت"); // ZWNJ removed
    expect(normalizeHeaderText("فروشگاه")).toBe("فروشگاه");
    expect(normalizeHeaderText("Card Number")).toBe("card number");
    expect(normalizeHeaderText("فروشگاه\u200E")).toBe("فروشگاه");
  });
});
