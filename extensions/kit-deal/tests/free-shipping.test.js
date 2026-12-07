// README, Discount decisions, question 4: free shipping's carts, by their numbers.

import { describe, expect, test, vi } from "vitest";
import { cartDeliveryOptionsDiscountsGenerateRun } from "../src/cart_delivery_options_discounts_generate_run";
import { BAD_CONFIGS, CONFIG, NOTHING, discount, json } from "./helpers";

vi.spyOn(console, "error").mockImplementation(() => {});

// A line: what it costs altogether, as text, and what one of it weighs.
const line = (amount, weight, weightUnit = "KILOGRAMS", { quantity = 1, requiresShipping = true } = {}) => ({
  quantity,
  cost: { subtotalAmount: { amount: String(amount) } },
  merchandise: { requiresShipping, weight, weightUnit },
});
const notAProduct = { ...line("3000.0"), merchandise: {} };

const SHIP = [{ handle: "standard", deliveryMethodType: "SHIPPING" }];
const SHIP_2 = [{ handle: "second-parcel", deliveryMethodType: "SHIPPING" }];
const EXPRESS = [{ handle: "express", deliveryMethodType: "SHIPPING" }];
const PICK_UP = [{ handle: "shop", deliveryMethodType: "PICK_UP" }];
const LOCAL = [{ handle: "van", deliveryMethodType: "LOCAL" }];

const cart = (lines, groups = [SHIP]) => ({
  lines,
  deliveryGroups: groups.map((deliveryOptions) => ({ deliveryOptions })),
});

const run = (input, deal = discount(CONFIG), presentmentCurrencyRate = "1.0") =>
  cartDeliveryOptionsDiscountsGenerateRun(json({ cart: input, discount: deal, presentmentCurrencyRate }));

const free = (...handles) => ({
  operations: [
    {
      deliveryDiscountsAdd: {
        candidates: [
          {
            message: "Free shipping",
            targets: handles.map((handle) => ({ deliveryOption: { handle } })),
            value: { percentage: { value: 100 } },
          },
        ],
        selectionStrategy: "ALL",
      },
    },
  ],
});
const FREE = free("standard");

const CARTS = [
  ["15. empty", cart([]), NOTHING],
  ["16. R2 499.99", cart([line("2499.99", 1)]), NOTHING],
  ["17. R2 500 exactly (B)", cart([line("2500.0", 1)]), FREE],
  ["18. R300", cart([line("300.0", 1)]), NOTHING],
  ["19. R10 000", cart([line("10000.0", 1)]), FREE],
  ["20. R2 500 over two lines", cart([line("1000.1", 1), line("1499.9", 1)]), FREE],
  ["21. R2 600, R2 470 after the kit discount (A)", cart([line("1300.0", 1), line("1300.0", 1)]), FREE],
  ["22. 10 kg exactly (C)", cart([line("7000.0", 10)]), FREE],
  ["22. 10 kg exactly, added up (C)", cart([line("3000.0", 0.1, "KILOGRAMS", { quantity: 3 }), line("10.0", 9.7)]), FREE],
  ["23. 10.001 kg", cart([line("7000.0", 10.001)]), NOTHING],
  ["24. Family Cabin Tent and boots", cart([line("6999.0", 9.5), line("2299.0", 1.3)]), NOTHING],
  ["25. 11 of 1 kg", cart([line("7000.0", 1, "KILOGRAMS", { quantity: 11 })]), NOTHING],
  ["26. 9 500 g and 1.3 kg", cart([line("6999.0", 9500, "GRAMS"), line("2299.0", 1.3)]), NOTHING],
  ["27. 23 lb", cart([line("7000.0", 23, "POUNDS")]), NOTHING],
  ["27. 360 oz", cart([line("7000.0", 360, "OUNCES")]), NOTHING],
  ["27. 22 lb, 9.98 kg", cart([line("7000.0", 22, "POUNDS")]), FREE],
  ["28. 11 g", cart([line("7000.0", 11, "GRAMS")]), FREE],
  ["29. a 50 kg gift card that isn't sent (D)", cart([line("3000.0", 1), line("500.0", 50, "KILOGRAMS", { requiresShipping: false })]), FREE],
  ["30. R3 000 of gift card and a spork (E)", cart([line("2900.0", 0, "GRAMS", { requiresShipping: false }), line("149.0", 20, "GRAMS")]), FREE],
  ["30. a gift card alone, with nothing to ship (E)", cart([line("3000.0", 0, "GRAMS", { requiresShipping: false })], []), NOTHING],
  ["31. no weight (F)", cart([line("3000.0", null)]), FREE],
  ["32. an unknown unit (G)", cart([line("3000.0", 1, "STONES")]), NOTHING],
  ["33. two parcels, 6 kg each (H)", cart([line("3000.0", 6), line("3000.0", 6)], [SHIP, SHIP_2]), NOTHING],
  ["34. two parcels, 4 kg each (H)", cart([line("3000.0", 4), line("3000.0", 4)], [SHIP, SHIP_2]), free("standard", "second-parcel")],
  ["35. pick-up and local delivery only (I)", cart([line("3000.0", 1)], [[...PICK_UP, ...LOCAL]]), NOTHING],
  ["36. shipping beside pick-up (I)", cart([line("3000.0", 1)], [[...PICK_UP, ...SHIP], LOCAL]), FREE],
  ["40. standard and express (O)", cart([line("3000.0", 1)], [[...SHIP, ...EXPRESS]]), free("standard", "express")],
  ["a line that isn't a product (N)", cart([notAProduct]), FREE],
];

describe("free shipping", () => {
  test.each(CARTS)("%s", (_, input, expected) => {
    expect(run(input)).toEqual(expected);
  });

  test("37. $140, at $0.055 to the rand (M)", () => {
    expect(run(cart([line("140.0", 1)]), discount(CONFIG), "0.055")).toEqual(FREE);
  });

  test("38. $130, at $0.055 to the rand (M)", () => {
    expect(run(cart([line("130.0", 1)]), discount(CONFIG), "0.055")).toEqual(NOTHING);
  });

  test("a rate that can't be read", () => {
    expect(run(cart([line("3000.0", 1)]), discount(CONFIG), "?")).toEqual(NOTHING);
  });

  test("39. a discount without the shipping class", () => {
    expect(run(cart([line("3000.0", 1)]), discount(CONFIG, ["PRODUCT"]))).toEqual(NOTHING);
  });
});

describe("free shipping's numbers are the configuration's", () => {
  const config = { ...CONFIG, freeShipping: { minimumSubtotal: 5000, maximumWeightKg: 12 } };

  test("a 12 kg limit", () => {
    expect(run(cart([line("7000.0", 12)]), discount(config))).toEqual(FREE);
    expect(run(cart([line("7000.0", 12.1)]), discount(config))).toEqual(NOTHING);
  });

  test("a R5 000 minimum", () => {
    expect(run(cart([line("4999.0", 1)]), discount(config))).toEqual(NOTHING);
  });
});

describe.each(Object.entries(BAD_CONFIGS))("with a bad configuration, %s", (_, config) => {
  test("every cart gets nothing", () => {
    for (const [, input] of CARTS) expect(run(input, discount(config))).toEqual(NOTHING);
  });
});
