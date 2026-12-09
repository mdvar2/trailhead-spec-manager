// The one function that reads and checks the edit form, before any mutation. The browser is not the boss: everything
// arrives as text, from anyone. No Shopify in here, so it's unit tested. README, App decisions, question 4.

import { isWeightUnit } from "./specs";
import type { Specs, Weight } from "./specs";

export const MAX_MATERIALS = 20;

// What the definitions in Shopify say, read from there by the caller.
export interface SpecRules {
  ratingChoices: string[];
  materialMaxLength: number | null;
}

// A message for each refused field, shown under it. "form" is for a problem with no field of its own.
export type SpecErrors = Partial<Record<keyof Specs | "form", string>>;

export type CheckedForm =
  | { ok: true; specs: Specs }
  | { ok: false; errors: SpecErrors };

export function checkSpecForm(form: FormData, rules: SpecRules): CheckedForm {
  const errors: SpecErrors = {};
  const specs: Specs = {
    weight: checkWeight(form, errors),
    rating: checkRating(form, rules, errors),
    materials: checkMaterials(form, rules, errors),
  };
  return Object.keys(errors).length === 0
    ? { ok: true, specs }
    : { ok: false, errors };
}

function checkWeight(form: FormData, errors: SpecErrors): Weight | null {
  const text = readOne(form, "weight");
  const unit = readOne(form, "weightUnit");
  if (text === null || unit === null) {
    errors.weight = "Enter one weight and one unit.";
    return null;
  }
  if (text === "") return null;

  // Number() alone would also take "1e3", "0x10" and "Infinity".
  const value = /^-?\d+(\.\d+)?$/.test(text) ? Number(text) : NaN;
  if (!Number.isFinite(value)) {
    errors.weight = "Enter the weight as a number, such as 1.6.";
  } else if (value <= 0) {
    errors.weight = "Weight must be more than 0.";
  } else if (!isWeightUnit(unit)) {
    errors.weight = "Choose a unit from the list.";
  } else {
    return { value, unit };
  }
  return null;
}

function checkRating(
  form: FormData,
  rules: SpecRules,
  errors: SpecErrors,
): string {
  const rating = readOne(form, "rating");
  if (rating === "") return "";
  if (rating === null || !rules.ratingChoices.includes(rating)) {
    errors.rating = "Choose a rating from the list.";
    return "";
  }
  return rating;
}

function checkMaterials(
  form: FormData,
  rules: SpecRules,
  errors: SpecErrors,
): string[] {
  const materials = new Map<string, string>(); // by lower case, so "Nylon" and "nylon" are one
  for (const entry of form.getAll("materials")) {
    if (typeof entry !== "string") {
      errors.materials = "Enter each material as text.";
      return [];
    }
    const material = entry.trim().replace(/\s+/g, " ");
    const key = material.toLowerCase();
    if (material && !materials.has(key)) materials.set(key, material);
  }

  const list = [...materials.values()];
  const max = rules.materialMaxLength;
  if (list.length > MAX_MATERIALS) {
    errors.materials = `Enter at most ${MAX_MATERIALS} materials.`;
  } else if (max !== null && list.some((item) => [...item].length > max)) {
    errors.materials = `Each material can be at most ${max} characters.`;
  }
  return list;
}

// The field's text, or null when it was sent twice, as a file or not at all. Not sent isn't the same as emptied: a
// request with nothing in it must not remove a product's specs.
function readOne(form: FormData, name: string): string | null {
  const values = form.getAll(name);
  const [value] = values;
  return values.length === 1 && typeof value === "string" ? value.trim() : null;
}
