import { describe, expect, it } from "vitest";
import { formatWeight, missingSpecs, readSpecs } from "./specs";

const weight = { value: 1.6, unit: "KILOGRAMS" };

describe("missingSpecs, the theme's rule for hiding a spec", () => {
  it("is nothing when all three are there", () => {
    expect(missingSpecs(readSpecs(weight, "Water-resistant", ["Nylon"]))).toEqual([]);
  });

  it("is all three when there are no metafields", () => {
    expect(missingSpecs(readSpecs(null, null, undefined))).toEqual(["weight", "rating", "materials"]);
  });

  it("is any one that's empty", () => {
    expect(missingSpecs(readSpecs(null, "Water-resistant", ["Nylon"]))).toEqual(["weight"]);
    expect(missingSpecs(readSpecs(weight, null, ["Nylon"]))).toEqual(["rating"]);
    expect(missingSpecs(readSpecs(weight, "Water-resistant", []))).toEqual(["materials"]);
  });

  it("counts blanks as empty, as the theme does", () => {
    expect(missingSpecs(readSpecs(weight, "  ", ["", " "]))).toEqual(["rating", "materials"]);
  });

  it("counts one real material among blanks as there", () => {
    expect(missingSpecs(readSpecs(weight, "Water-resistant", ["", "Nylon"]))).toEqual([]);
  });

  it("treats a value it can't read as empty", () => {
    expect(readSpecs("1.6 kg", 4, "Nylon")).toEqual({ weight: null, rating: "", materials: [] });
    expect(readSpecs({ value: 1, unit: "STONES" }, "", []).weight).toBeNull();
  });
});

describe("formatWeight, as the theme reads it", () => {
  it.each([
    [420, "GRAMS", "420 g"],
    [0.42, "KILOGRAMS", "420 g"],
    [1600, "GRAMS", "1.6 kg"],
    [2, "KILOGRAMS", "2 kg"],
    [999.6, "GRAMS", "1 kg"],
    [1, "POUNDS", "454 g"],
    [16, "OUNCES", "454 g"],
  ] as const)("%d %s is %s", (value, unit, text) => {
    expect(formatWeight({ value, unit })).toBe(text);
  });
});
