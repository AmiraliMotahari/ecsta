import { describe, expect, it } from "vitest";
import { sortPairs, sortStableNumeric, toggleSortState, type ColumnSort } from "@/lib/excel/sorting";

interface Row { id: string; n: number }

const rows: Row[] = [
  { id: "a", n: 3 },
  { id: "b", n: 1 },
  { id: "c", n: 2 },
  { id: "d", n: 1 },
];

describe("sortStableNumeric", () => {
  it("asc / desc numeric", () => {
    expect(sortStableNumeric(rows, "n", "asc").map((r) => r.id)).toEqual(["b", "d", "c", "a"]);
    expect(sortStableNumeric(rows, "n", "desc").map((r) => r.id)).toEqual(["a", "c", "b", "d"]);
  });

  it("stable ties preserve original order", () => {
    const r = sortStableNumeric(rows, "n", "desc");
    expect(r.slice(2).map((x) => x.id)).toEqual(["b", "d"]); // both n=1, input order b before d
    expect(sortStableNumeric(rows, "n", "asc").slice(0, 2).map((x) => x.id)).toEqual(["b", "d"]);
  });

  it("does not mutate input; unknown/non-numeric -> 0", () => {
    const before = JSON.stringify(rows);
    sortStableNumeric(rows, "n", "desc");
    expect(JSON.stringify(rows)).toBe(before);
    const weird = [{ id: "x", n: Number.NaN }, { id: "y", n: 1 }, { id: "z", n: 0 }];
    expect(sortStableNumeric(weird, "n", "asc").map((r) => r.id)).toEqual(["x", "z", "y"]); // NaN->0 stable vs z=0
    expect(sortStableNumeric(rows, "missing", "asc").map((r) => r.id)).toEqual(rows.map((r) => r.id)); // all 0 stable
  });

  it("empty list", () => {
    expect(sortStableNumeric([], "n", "asc")).toEqual([]);
  });
});

describe("toggleSortState", () => {
  it("null -> desc; desc -> asc; asc -> null; key switch -> desc", () => {
    expect(toggleSortState(null, "k")).toEqual({ key: "k", direction: "desc" });
    expect(toggleSortState({ key: "k", direction: "desc" }, "k")).toEqual({ key: "k", direction: "asc" });
    expect(toggleSortState({ key: "k", direction: "asc" }, "k")).toBeNull();
    const cur: ColumnSort = { key: "other", direction: "asc" };
    expect(toggleSortState(cur, "k")).toEqual({ key: "k", direction: "desc" });
  });
});

describe("sortPairs regression (existing API untouched)", () => {
  it("null sort returns copy preserving order", () => {
    const pairs = [
      { cardNumber: "a", displayCardNumber: "a", shopKey: "s", shopName: "s", shopFrequency: 1, totalCardFrequency: 1, numberOfShops: 1 },
    ];
    const out = sortPairs(pairs, null);
    expect(out).toEqual(pairs);
    expect(out).not.toBe(pairs);
  });
});
