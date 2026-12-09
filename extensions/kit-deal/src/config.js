// The one function that reads and checks the deal's numbers. It has no Shopify in it and never throws: it returns
// valid settings, or null, and null means the deal is off. README, Discount decisions, questions 5 and 6.

// Not the owner's numbers: limits past which a number is a slip of the keyboard, not a deal.
const MOST_PERCENTAGE = 50;
const MOST_WEIGHT_KG = 100;

/**
 * @typedef {object} Settings
 * @property {Set<string>} mainGearTypes in lower case, as kindOf has them
 * @property {{kinds: number, percentage: number}[]} kitTiers the most kinds first
 * @property {{minimumSubtotal: number, maximumWeightKg: number}} freeShipping
 */

/**
 * @param {unknown} config the metafield's JSON value, whatever it is
 * @returns {Settings | null}
 */
export function readConfig(config) {
  if (!isObject(config)) return null;

  const mainGearTypes = readTypes(config.mainGearTypes);
  const kitTiers = readTiers(config.kitTiers);
  const freeShipping = readFreeShipping(config.freeShipping);
  return mainGearTypes && kitTiers && freeShipping
    ? { mainGearTypes, kitTiers, freeShipping }
    : null;
}

/**
 * A product type as a kind of gear. Someone typed it, so "jacket " and "Jacket" are the same kind.
 * @param {string} productType
 */
export function kindOf(productType) {
  return productType.trim().toLowerCase();
}

/** @param {unknown} types */
function readTypes(types) {
  if (!Array.isArray(types) || types.length === 0) return null;
  if (!types.every((type) => typeof type === "string" && type.trim())) {
    return null;
  }
  return new Set(types.map(kindOf));
}

/** @param {unknown} tiers */
function readTiers(tiers) {
  if (!Array.isArray(tiers) || tiers.length === 0) return null;
  for (const tier of tiers) {
    if (!isObject(tier)) return null;
    // One kind isn't a kit.
    if (!Number.isInteger(tier.kinds) || tier.kinds < 2) return null;
    if (!isBetween(tier.percentage, 0, MOST_PERCENTAGE)) return null;
  }

  const sorted = tiers
    .map(({ kinds, percentage }) => ({ kinds, percentage }))
    .sort((a, b) => b.kinds - a.kinds);
  // Never the same number of kinds twice, or more kinds for less.
  const sensible = sorted.every(
    ({ kinds, percentage }, i) =>
      i === 0 ||
      (kinds < sorted[i - 1].kinds && percentage <= sorted[i - 1].percentage),
  );
  return sensible ? sorted : null;
}

/** @param {unknown} freeShipping */
function readFreeShipping(freeShipping) {
  if (!isObject(freeShipping)) return null;
  const { minimumSubtotal, maximumWeightKg } = freeShipping;
  return isBetween(minimumSubtotal, 0, Number.MAX_SAFE_INTEGER) &&
    isBetween(maximumWeightKg, 0, MOST_WEIGHT_KG)
    ? { minimumSubtotal, maximumWeightKg }
    : null;
}

/** A number, not text, above `low` and at most `high`. NaN is neither. */
function isBetween(value, low, high) {
  return typeof value === "number" && value > low && value <= high;
}

function isObject(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
