import { describe, expect, test } from "vitest";
import { readConfig } from "../src/config";
import { BAD_CONFIGS, CONFIG } from "./helpers";

const SETTINGS = {
  mainGearTypes: new Set(["jacket", "tent", "boots", "pack"]),
  kitTiers: [
    { kinds: 3, percentage: 10 },
    { kinds: 2, percentage: 5 },
  ],
  freeShipping: { minimumSubtotal: 2500, maximumWeightKg: 10 },
};

describe("a good configuration", () => {
  test("is read", () => {
    expect(readConfig(CONFIG)).toEqual(SETTINGS);
  });

  test("can have its tiers in any order", () => {
    expect(readConfig({ ...CONFIG, kitTiers: [...CONFIG.kitTiers].reverse() })).toEqual(SETTINGS);
  });

  test("can have a field the function doesn't know, which is ignored", () => {
    const config = {
      ...CONFIG,
      endsAt: "2026-12-31",
      kitTiers: CONFIG.kitTiers.map((tier) => ({ ...tier, note: "December" })),
      freeShipping: { ...CONFIG.freeShipping, everything: true },
    };
    expect(readConfig(config)).toEqual(SETTINGS);
  });

  test("can have 50%, the most allowed", () => {
    expect(readConfig({ ...CONFIG, kitTiers: [{ kinds: 2, percentage: 50 }] })).not.toBeNull();
  });
});

describe("a bad configuration is nothing, and never throws", () => {
  test.each(Object.entries(BAD_CONFIGS))("%s", (_, config) => {
    expect(readConfig(config)).toBeNull();
  });
});
