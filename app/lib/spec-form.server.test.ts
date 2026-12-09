import { describe, expect, it } from "vitest";
import { checkSpecForm, MAX_MATERIALS } from "./spec-form.server";
import type { SpecRules } from "./spec-form.server";

// Made-up choices, not the store's: the function only knows what it's given.
const rules: SpecRules = {
  ratingChoices: ["Splashproof", "Submarine"],
  materialMaxLength: 60,
};

type Fields = [string, string | Blob][];

function check(changes: Record<string, string> = {}, extra: Fields = [], with_ = rules) {
  const form = new FormData();
  const fields = { weight: "1.6", weightUnit: "KILOGRAMS", rating: "Submarine", ...changes };
  for (const [name, value] of Object.entries(fields)) form.append(name, value);
  for (const [name, value] of extra) form.append(name, value);
  return checkSpecForm(form, with_);
}

const materials = (...items: string[]): Fields => items.map((item) => ["materials", item]);

describe("good values", () => {
  it("are kept", () => {
    expect(check({}, materials("Nylon", "Aluminium"))).toEqual({
      ok: true,
      specs: {
        weight: { value: 1.6, unit: "KILOGRAMS" },
        rating: "Submarine",
        materials: ["Nylon", "Aluminium"],
      },
    });
  });

  it.each(["GRAMS", "KILOGRAMS", "OUNCES", "POUNDS"])("take a weight in %s", (weightUnit) => {
    expect(check({ weightUnit })).toMatchObject({ ok: true, specs: { weight: { unit: weightUnit } } });
  });

  it("can all be empty, which removes them", () => {
    const empty = { ok: true, specs: { weight: null, rating: "", materials: [] } };
    expect(check({ weight: " ", rating: "" }, materials("", "  "))).toEqual(empty);
  });
});

describe("weight", () => {
  it("of -60 g is refused", () => {
    expect(check({ weight: "-60", weightUnit: "GRAMS" })).toEqual({
      ok: false,
      errors: { weight: "Weight must be more than 0." },
    });
  });

  it.each(["0", "0.0", "-0"])("of %s is refused", (weight) => {
    expect(check({ weight })).toMatchObject({ ok: false, errors: { weight: expect.any(String) } });
  });

  it.each(["abc", "1.6kg", "1,6", "1e3", "0x10", "Infinity", "NaN", ".", "9".repeat(400)])(
    "that isn't a plain number is refused: %s",
    (weight) => {
      expect(check({ weight })).toMatchObject({ ok: false, errors: { weight: expect.any(String) } });
    },
  );

  it.each(["", "STONES", "grams", "toString"])("in an unknown unit is refused: %s", (weightUnit) => {
    expect(check({ weightUnit })).toEqual({ ok: false, errors: { weight: "Choose a unit from the list." } });
  });
});

describe("rating", () => {
  it.each(["Waterproof 30 000 mm", "submarine", "Submarine, Splashproof"])(
    "that isn't a choice is refused: %s",
    (rating) => {
      expect(check({ rating })).toEqual({ ok: false, errors: { rating: "Choose a rating from the list." } });
    },
  );

  it("follows the choices it's given", () => {
    const renamed = { ...rules, ratingChoices: ["Splashproof", "Deep-sea submarine"] };
    expect(check({ rating: "Deep-sea submarine" }, [], renamed).ok).toBe(true);
    expect(check({ rating: "Submarine" }, [], renamed).ok).toBe(false);
  });

  it("is refused when the definition has no choices", () => {
    expect(check({}, [], { ...rules, ratingChoices: [] }).ok).toBe(false);
  });
});

describe("materials", () => {
  it("are trimmed, with blanks and repeats dropped", () => {
    expect(check({}, materials(" Nylon ", "", "nylon", "Ripstop   nylon", "  "))).toMatchObject({
      specs: { materials: ["Nylon", "Ripstop nylon"] },
    });
  });

  it(`can be ${MAX_MATERIALS}, not one more`, () => {
    const items = Array.from({ length: MAX_MATERIALS + 1 }, (_, i) => `Material ${i}`);
    expect(check({}, materials(...items.slice(1))).ok).toBe(true);
    expect(check({}, materials(...items))).toEqual({
      ok: false,
      errors: { materials: "Enter at most 20 materials." },
    });
  });

  it("are limited to the definition's length, if it has one", () => {
    expect(check({}, materials("a".repeat(60))).ok).toBe(true);
    expect(check({}, materials("a".repeat(61)))).toMatchObject({ errors: { materials: expect.any(String) } });
    expect(check({}, materials("a".repeat(61)), { ...rules, materialMaxLength: null }).ok).toBe(true);
  });
});

describe("a form that sends what it shouldn't", () => {
  it("has its unexpected fields ignored", () => {
    const result = check({}, [["namespace", "evil"], ["ownerId", "gid://shopify/Product/1"], ["price", "0"]]);
    expect(result).toEqual({
      ok: true,
      specs: { weight: { value: 1.6, unit: "KILOGRAMS" }, rating: "Submarine", materials: [] },
    });
  });

  it.each([
    ["weight", "weight"],
    ["weightUnit", "weight"],
    ["rating", "rating"],
  ])("is refused when %s is sent twice", (name, field) => {
    expect(check({}, [[name, "1"]])).toMatchObject({ ok: false, errors: { [field]: expect.any(String) } });
  });

  it("is refused when a field is a file", () => {
    const form = new FormData();
    form.append("weight", new Blob(["1.6"]));
    form.append("rating", new Blob(["Submarine"]));
    form.append("materials", new Blob(["Nylon"]));
    expect(checkSpecForm(form, rules)).toMatchObject({
      ok: false,
      errors: { weight: expect.any(String), rating: expect.any(String), materials: expect.any(String) },
    });
  });

  it("is refused when nothing is sent, rather than removing every spec", () => {
    expect(checkSpecForm(new FormData(), rules)).toMatchObject({
      ok: false,
      errors: { weight: expect.any(String), rating: expect.any(String) },
    });
  });

  it("has every bad field reported at once", () => {
    const result = check({ weight: "-60", rating: "Nope" }, materials("a".repeat(61)));
    expect(result).toMatchObject({ ok: false });
    expect(Object.keys((result as { errors: object }).errors)).toEqual(["weight", "rating", "materials"]);
  });
});
