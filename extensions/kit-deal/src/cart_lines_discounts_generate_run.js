import { kindOf, readConfig } from "./config";
import { logConfig } from "./log";

/**
 * @typedef {import("../generated/api").CartInput} RunInput
 * @typedef {import("../generated/api").CartLinesDiscountsGenerateRunResult} RunResult
 */

/**
 * The kit discount: the more kinds of main gear in the cart, the more off that gear.
 * @param {RunInput} input
 * @returns {RunResult}
 */
export function cartLinesDiscountsGenerateRun({ cart, discount }) {
  const nothing = { operations: [] };
  if (!discount.discountClasses.includes("PRODUCT")) return nothing;

  const config = discount.metafield?.jsonValue;
  const settings = readConfig(config);
  logConfig(config, settings);
  if (!settings) return nothing;

  const kinds = new Set();
  const targets = [];
  for (const { id, merchandise } of cart.lines) {
    // A line that isn't a product variant has no product.
    const kind = kindOf(merchandise.product?.productType ?? "");
    if (!settings.mainGearTypes.has(kind)) continue;
    kinds.add(kind);
    targets.push({ cartLine: { id } });
  }

  // The tiers are in order, the most kinds first.
  const tier = settings.kitTiers.find((each) => kinds.size >= each.kinds);
  if (!tier) return nothing;

  return {
    operations: [
      {
        productDiscountsAdd: {
          candidates: [
            {
              message: `Kit deal: ${kinds.size} kinds of gear, ${tier.percentage}% off`,
              targets,
              value: { percentage: { value: tier.percentage } },
            },
          ],
          selectionStrategy: "FIRST",
        },
      },
    ],
  };
}
