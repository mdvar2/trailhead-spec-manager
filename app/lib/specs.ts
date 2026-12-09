// What a spec is, with no Shopify and no browser in it. README, App decisions, question 3.

// The units Shopify's weight type takes, each with its label and its grams.
export const WEIGHT_UNITS = {
  GRAMS: { label: "g", grams: 1 },
  KILOGRAMS: { label: "kg", grams: 1000 },
  OUNCES: { label: "oz", grams: 28.349523125 },
  POUNDS: { label: "lb", grams: 453.59237 },
} as const;

export type WeightUnit = keyof typeof WEIGHT_UNITS;

export interface Weight {
  value: number;
  unit: WeightUnit;
}

export interface Specs {
  weight: Weight | null;
  rating: string;
  materials: string[];
}

export type SpecField = keyof Specs;

export function isWeightUnit(unit: unknown): unit is WeightUnit {
  return typeof unit === "string" && Object.hasOwn(WEIGHT_UNITS, unit);
}

// Reads the three metafields' JSON values. Anything missing or unreadable is an empty spec.
export function readSpecs(
  weight: unknown,
  rating: unknown,
  materials: unknown,
): Specs {
  return {
    weight: readWeight(weight),
    rating: typeof rating === "string" ? rating.trim() : "",
    materials: Array.isArray(materials)
      ? materials.filter(
          (item): item is string =>
            typeof item === "string" && item.trim() !== "",
        )
      : [],
  };
}

function readWeight(weight: unknown): Weight | null {
  if (typeof weight !== "object" || weight === null) return null;
  const { value, unit } = weight as Record<string, unknown>;
  const amount = Number(value);
  return isWeightUnit(unit) && Number.isFinite(amount)
    ? { value: amount, unit }
    : null;
}

// The specs the theme's product page leaves out, by the same rule as its snippets/product-specs.liquid.
export function missingSpecs(specs: Specs): SpecField[] {
  const missing: SpecField[] = [];
  if (!specs.weight) missing.push("weight");
  if (!specs.rating) missing.push("rating");
  if (specs.materials.length === 0) missing.push("materials");
  return missing;
}

// "420 g" under a kilogram, "1.6 kg" from a kilogram up, as the theme's snippets/weight.liquid has it.
// It rounds before choosing, so 999.6 g is "1 kg".
export function formatWeight({ value, unit }: Weight): string {
  const grams = Math.round(value * WEIGHT_UNITS[unit].grams);
  return grams < 1000 ? `${grams} g` : `${Math.round(grams / 100) / 10} kg`;
}
