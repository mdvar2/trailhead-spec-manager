// The owner's numbers, as on the live discount.
export const CONFIG = {
  mainGearTypes: ["Jacket", "Tent", "Boots", "Pack"],
  kitTiers: [
    { kinds: 2, percentage: 5 },
    { kinds: 3, percentage: 10 },
  ],
  freeShipping: { minimumSubtotal: 2500, maximumWeightKg: 10 },
};

export const NOTHING = { operations: [] };

// Every wrong configuration in the README's question 6. `undefined` is a discount without the metafield.
const tiers = (...kitTiers) => ({ ...CONFIG, kitTiers });
const shipping = (change) => ({
  ...CONFIG,
  freeShipping: { ...CONFIG.freeShipping, ...change },
});

export const BAD_CONFIGS = {
  missing: undefined,
  null: null,
  "not JSON": "{ kitTiers: oops",
  "a JSON object inside a string": JSON.stringify(CONFIG),
  "a number": 10,
  "a list": [CONFIG],
  empty: {},

  "a percentage of 150": tiers({ kinds: 2, percentage: 150 }),
  "a percentage of 51": tiers({ kinds: 2, percentage: 51 }),
  "a percentage of 0": tiers({ kinds: 2, percentage: 0 }),
  "a negative percentage": tiers({ kinds: 2, percentage: -5 }),
  "a percentage as text": tiers({ kinds: 2, percentage: "5" }),
  "a percentage that isn't a number": tiers({ kinds: 2, percentage: NaN }),
  "no percentage": tiers({ kinds: 2 }),
  "one bad tier of two": tiers({ kinds: 2, percentage: 5 }, { kinds: 3, percentage: 150 }),
  "no tiers": { ...CONFIG, kitTiers: [] },
  "tiers that aren't a list": { ...CONFIG, kitTiers: { kinds: 2, percentage: 5 } },
  "a tier that is null": tiers(null),
  "a tier of one kind": tiers({ kinds: 1, percentage: 5 }),
  "a tier of two and a half kinds": tiers({ kinds: 2.5, percentage: 5 }),
  "the same kinds twice": tiers({ kinds: 2, percentage: 5 }, { kinds: 2, percentage: 10 }),
  "more kinds for less": tiers({ kinds: 2, percentage: 10 }, { kinds: 3, percentage: 5 }),

  "a minimum of 0": shipping({ minimumSubtotal: 0 }),
  "a negative minimum": shipping({ minimumSubtotal: -2500 }),
  "a minimum as text": shipping({ minimumSubtotal: "2500" }),
  "an endless minimum": shipping({ minimumSubtotal: Infinity }),
  "a negative weight": shipping({ maximumWeightKg: -10 }),
  "a weight of 0": shipping({ maximumWeightKg: 0 }),
  'a weight of "ten"': shipping({ maximumWeightKg: "ten" }),
  "a weight in grams": shipping({ maximumWeightKg: 10000 }),
  "no free shipping": { ...CONFIG, freeShipping: undefined },
  "free shipping that's just true": { ...CONFIG, freeShipping: true },

  "an empty type list": { ...CONFIG, mainGearTypes: [] },
  "a blank type": { ...CONFIG, mainGearTypes: ["Jacket", " "] },
  "a type that isn't text": { ...CONFIG, mainGearTypes: ["Jacket", 4] },
  "types as one text": { ...CONFIG, mainGearTypes: "Jacket" },
  "a misspelt field": { ...CONFIG, mainGearTypes: undefined, mainGearType: ["Jacket"] },
};

export function discount(config, classes = ["PRODUCT", "SHIPPING"]) {
  return {
    discountClasses: classes,
    metafield: config === undefined ? null : { jsonValue: config },
  };
}

// A cart as Shopify sends it: plain JSON, with no undefined in it.
export const json = (value) => JSON.parse(JSON.stringify(value));
