import { describe, expect, it } from "vitest";
import inputs from "./definition-inputs.json";
import { setUpDefinitions } from "./definitions.server";
import type { Graphql } from "./definitions.server";

const choices = ["Splashproof", "Submarine"];
const stored = {
  weight: { type: { name: "weight" }, validations: [] },
  rating: {
    type: { name: "single_line_text_field" },
    validations: [{ name: "choices", value: JSON.stringify(choices) }],
  },
  materials: {
    type: { name: "list.single_line_text_field" },
    validations: [{ name: "max", value: "40" }],
  },
};

type Validations = { name: string; value: string }[];
type Store = Record<string, { type: { name: string }; validations: Validations }>;
type Input = { key: string; type: string; validations: Validations };
type UserErrors = { message: string; code: string }[];

// A pretend Shopify. `refuse` decides what each creation answers.
function shopify(store: Store, refuse: (name: string) => UserErrors = () => []) {
  const created: string[] = [];
  const graphql: Graphql = async (query, options) => {
    let data: unknown;
    if (query.includes("mutation")) {
      const input = options?.variables?.definition as Input;
      const [name] = Object.entries(inputs).find(([, each]) => each.key === input.key)!;
      const userErrors = refuse(name);
      created.push(name);
      const createdDefinition = { type: { name: input.type }, validations: input.validations };
      if (userErrors.length === 0) store[name] = createdDefinition;
      data = {
        metafieldDefinitionCreate: {
          createdDefinition: userErrors.length > 0 ? null : createdDefinition,
          userErrors,
        },
      };
    } else {
      data = Object.fromEntries(
        Object.keys(inputs).map((name) => [name, { nodes: store[name] ? [store[name]] : [] }]),
      );
    }
    return { json: async () => ({ data }) };
  };
  return { graphql, created };
}

describe("setUpDefinitions", () => {
  it("creates all three on an empty store, and nothing the second time", async () => {
    const { graphql, created } = shopify({});
    const first = await setUpDefinitions(graphql);
    expect(created).toEqual(["weight", "rating", "materials"]);
    expect(first.problems).toEqual([]);

    expect(await setUpDefinitions(graphql)).toEqual(first);
    expect(created).toHaveLength(3);
  });

  it("leaves existing definitions alone and reads their rules", async () => {
    const { graphql, created } = shopify({ ...stored });
    expect(await setUpDefinitions(graphql)).toEqual({
      rules: { ratingChoices: choices, materialMaxLength: 40 },
      problems: [],
    });
    expect(created).toEqual([]);
  });

  it("is fine when someone else creates one at the same moment, and uses theirs", async () => {
    const store: Store = { weight: stored.weight, materials: stored.materials };
    const { graphql } = shopify(store, () => {
      store.rating = stored.rating;
      return [{ message: "Key is in use", code: "TAKEN" }];
    });
    expect(await setUpDefinitions(graphql)).toEqual({
      rules: { ratingChoices: choices, materialMaxLength: 40 },
      problems: [],
    });
  });

  it("says which one was refused and why, and still creates the others", async () => {
    const { graphql, created } = shopify({}, (name) =>
      name === "weight" ? [{ message: "Not today.", code: "INVALID" }] : [],
    );
    expect((await setUpDefinitions(graphql)).problems).toEqual(["Weight: Not today."]);
    expect(created).toEqual(["weight", "rating", "materials"]);
  });

  it("says so when a scope is missing, which Shopify answers with an error", async () => {
    const { graphql } = shopify({ weight: stored.weight, rating: stored.rating }, () => {
      throw new Error("Access denied for metafieldDefinitionCreate field.");
    });
    expect((await setUpDefinitions(graphql)).problems).toEqual([
      "Materials: Access denied for metafieldDefinitionCreate field.",
    ]);
  });

  it("lets the package's own sign-in response through", async () => {
    const { graphql } = shopify({}, () => {
      throw new Response(null, { status: 401 });
    });
    await expect(setUpDefinitions(graphql)).rejects.toBeInstanceOf(Response);
  });

  it("says so when a definition of another type has the key", async () => {
    const { graphql, created } = shopify({
      ...stored,
      weight: { type: { name: "number_decimal" }, validations: [] },
    });
    expect((await setUpDefinitions(graphql)).problems).toEqual([
      expect.stringContaining("number_decimal"),
    ]);
    expect(created).toEqual([]);
  });

  it("says so when the rating's definition has no choices", async () => {
    const { graphql } = shopify({ ...stored, rating: { ...stored.rating, validations: [] } });
    expect((await setUpDefinitions(graphql)).problems).toEqual([
      expect.stringContaining("no choices"),
    ]);
  });
});
