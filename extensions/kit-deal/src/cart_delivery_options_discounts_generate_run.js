import { readConfig } from "./config";
import { logConfig } from "./log";

/**
 * @typedef {import("../generated/api").DeliveryInput} RunInput
 * @typedef {import("../generated/api").CartDeliveryOptionsDiscountsGenerateRunResult} RunResult
 */

const GRAMS = {
  GRAMS: 1,
  KILOGRAMS: 1000,
  OUNCES: 28.349523125,
  POUNDS: 453.59237,
};

/**
 * Free shipping for a big enough order, unless it's too heavy.
 * @param {RunInput} input
 * @returns {RunResult}
 */
export function cartDeliveryOptionsDiscountsGenerateRun({
  cart,
  discount,
  presentmentCurrencyRate,
}) {
  const nothing = { operations: [] };
  if (!discount.discountClasses.includes("SHIPPING")) return nothing;

  const config = discount.metafield?.jsonValue;
  const settings = readConfig(config);
  logConfig(config, settings);
  if (!settings) return nothing;

  const { minimumSubtotal, maximumWeightKg } = settings.freeShipping;
  // Each is "is it enough?", so that a number that can't be read (NaN) is never enough.
  const minimum = minimumSubtotal * Number(presentmentCurrencyRate);
  if (!(subtotal(cart.lines) >= cents(minimum))) return nothing;
  if (!(weightMg(cart.lines) <= maximumWeightKg * 1_000_000)) return nothing;

  const targets = cart.deliveryGroups
    .flatMap(({ deliveryOptions }) => deliveryOptions)
    .filter(({ deliveryMethodType }) => deliveryMethodType === "SHIPPING")
    .map(({ handle }) => ({ deliveryOption: { handle } }));
  if (targets.length === 0) return nothing;

  return {
    operations: [
      {
        deliveryDiscountsAdd: {
          candidates: [
            {
              message: "Free shipping",
              targets,
              value: { percentage: { value: 100 } },
            },
          ],
          selectionStrategy: "ALL",
        },
      },
    ],
  };
}

/** The order's value before any discount, in cents. Amounts arrive as text. */
function subtotal(lines) {
  return lines.reduce(
    (total, { cost }) => total + cents(Number(cost.subtotalAmount.amount)),
    0,
  );
}

/** Whole cents, so that sums of them are exact. */
function cents(amount) {
  return Math.round(amount * 100);
}

/** What the order weighs, in whole milligrams. Only what's sent weighs anything. An unknown unit is NaN. */
function weightMg(lines) {
  const grams = lines.reduce((total, { quantity, merchandise }) => {
    if (!merchandise.requiresShipping) return total;
    const { weight, weightUnit } = merchandise;
    return total + (weight ?? 0) * quantity * GRAMS[weightUnit];
  }, 0);
  return Math.round(grams * 1000);
}
