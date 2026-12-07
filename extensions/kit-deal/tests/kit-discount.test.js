// README, Discount decisions, question 4: the kit discount's carts, by their numbers.

import { describe, expect, test, vi } from "vitest";
import { cartLinesDiscountsGenerateRun } from "../src/cart_lines_discounts_generate_run";
import { BAD_CONFIGS, CONFIG, NOTHING, discount, json } from "./helpers";

vi.spyOn(console, "error").mockImplementation(() => {});

const id = (n) => `gid://shopify/CartLine/${n}`;

// One line per type. A quantity isn't asked for, so there is nowhere to put one, but Shopify could send it.
const cart = (...types) => ({
  lines: types.map((type, n) => {
    const [productType, quantity = 1] = [type].flat();
    return { id: id(n), quantity, merchandise: { product: { productType } } };
  }),
});

const run = (lines, deal = discount(CONFIG)) =>
  cartLinesDiscountsGenerateRun(json({ cart: lines, discount: deal }));

const kit = (kinds, percentage, ...lines) => ({
  operations: [
    {
      productDiscountsAdd: {
        candidates: [
          {
            message: `Kit deal: ${kinds} kinds of gear, ${percentage}% off`,
            targets: lines.map((n) => ({ cartLine: { id: id(n) } })),
            value: { percentage: { value: percentage } },
          },
        ],
        selectionStrategy: "FIRST",
      },
    },
  ],
});

const notAProduct = { lines: [...cart("Jacket").lines, { id: id(1), merchandise: {} }, ...cart("").lines] };

const CARTS = [
  ["1. empty", cart(), NOTHING],
  ["2. 1 jacket (L)", cart("Jacket"), NOTHING],
  ["3. 3 of the same jacket", cart(["Jacket", 3]), NOTHING],
  ["4. 2 different jackets", cart("Jacket", "Jacket"), NOTHING],
  ["5. 4 accessories", cart("Accessory", "Accessory", "Accessory", "Accessory"), NOTHING],
  ["6. jacket, accessory", cart("Jacket", "Accessory"), NOTHING],
  ["7. jacket, tent", cart("Jacket", "Tent"), kit(2, 5, 0, 1)],
  ["8. 2 jackets, 5 tents (K)", cart(["Jacket", 2], ["Tent", 5]), kit(2, 5, 0, 1)],
  ["9. jacket, tent, boots", cart("Jacket", "Tent", "Boots"), kit(3, 10, 0, 1, 2)],
  ["10. jacket, tent, boots, pack", cart("Jacket", "Tent", "Boots", "Pack"), kit(4, 10, 0, 1, 2, 3)],
  ["11. jacket, tent, accessory, boots", cart("Jacket", "Tent", "Accessory", "Boots"), kit(3, 10, 0, 1, 3)],
  ['12. "jacket ", "TENT" (J)', cart("jacket ", "TENT"), kit(2, 5, 0, 1)],
  ["13. a line that isn't a product, and one with no type (N)", notAProduct, NOTHING],
];

describe("the kit discount", () => {
  test.each(CARTS)("%s", (_, lines, expected) => {
    expect(run(lines)).toEqual(expected);
  });

  test("14. a discount without the product class", () => {
    expect(run(cart("Jacket", "Tent"), discount(CONFIG, ["SHIPPING"]))).toEqual(NOTHING);
  });
});

describe("the kit discount's numbers are the configuration's", () => {
  test("15% for three kinds", () => {
    const config = { ...CONFIG, kitTiers: [{ kinds: 2, percentage: 5 }, { kinds: 3, percentage: 15 }] };
    expect(run(cart("Jacket", "Tent", "Boots"), discount(config))).toEqual(kit(3, 15, 0, 1, 2));
  });

  test("a fourth tier", () => {
    const config = { ...CONFIG, kitTiers: [...CONFIG.kitTiers, { kinds: 4, percentage: 12.5 }] };
    const all = cart("Jacket", "Tent", "Boots", "Pack");
    expect(run(all, discount(config))).toEqual(kit(4, 12.5, 0, 1, 2, 3));
  });

  test("another type", () => {
    const config = { ...CONFIG, mainGearTypes: ["Jacket", "Kayak"] };
    expect(run(cart("Jacket", "Kayak", "Tent"), discount(config))).toEqual(kit(2, 5, 0, 1));
  });
});

describe.each(Object.entries(BAD_CONFIGS))("with a bad configuration, %s", (_, config) => {
  test("every cart gets nothing", () => {
    for (const [, lines] of CARTS) expect(run(lines, discount(config))).toEqual(NOTHING);
  });
});
