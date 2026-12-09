// The metafield definitions the app needs: reads them, and creates the ones a store doesn't have.
// README, App decisions, questions 4 and 5.

import inputs from "./definition-inputs.json";
import type { SpecRules } from "../lib/spec-form.server";

export type Graphql = (
  query: string,
  options?: { variables?: Record<string, unknown> },
) => Promise<{ json(): Promise<unknown> }>;

interface Definition {
  type: { name: string };
  validations: { name: string; value: string }[];
}

type DefinitionName = keyof typeof inputs;
type Definitions = Record<DefinitionName, Definition | null>;

const NAMES = Object.keys(inputs) as DefinitionName[];

const READ_DEFINITIONS = `#graphql
  query SpecDefinitions($namespace: String!, $weight: String!, $rating: String!, $materials: String!) {
    weight: metafieldDefinitions(ownerType: PRODUCT, namespace: $namespace, key: $weight, first: 1) {
      nodes { type { name } validations { name value } }
    }
    rating: metafieldDefinitions(ownerType: PRODUCT, namespace: $namespace, key: $rating, first: 1) {
      nodes { type { name } validations { name value } }
    }
    materials: metafieldDefinitions(ownerType: PRODUCT, namespace: $namespace, key: $materials, first: 1) {
      nodes { type { name } validations { name value } }
    }
  }`;

const CREATE_DEFINITION = `#graphql
  mutation CreateSpecDefinition($definition: MetafieldDefinitionInput!) {
    metafieldDefinitionCreate(definition: $definition) {
      createdDefinition { type { name } validations { name value } }
      userErrors { message code }
    }
  }`;

async function readDefinitions(graphql: Graphql): Promise<Definitions> {
  const response = await graphql(READ_DEFINITIONS, {
    variables: {
      namespace: inputs.weight.namespace,
      weight: inputs.weight.key,
      rating: inputs.rating.key,
      materials: inputs.materials.key,
    },
  });
  const { data } = (await response.json()) as {
    data: Record<DefinitionName, { nodes: Definition[] }>;
  };
  return {
    weight: data.weight.nodes[0] ?? null,
    rating: data.rating.nodes[0] ?? null,
    materials: data.materials.nodes[0] ?? null,
  };
}

// What the server check needs from the definitions. Read again for every save, so it's never out of date.
export async function readSpecRules(graphql: Graphql): Promise<SpecRules> {
  return toRules(await readDefinitions(graphql));
}

export interface SetUp {
  rules: SpecRules;
  problems: string[]; // for the merchant, one sentence each
}

// Creates the definitions that don't exist and leaves the others alone. Safe to run twice, or by two people at once.
export async function setUpDefinitions(graphql: Graphql): Promise<SetUp> {
  const definitions = await readDefinitions(graphql);
  const problems: string[] = [];
  let takenMeanwhile = false;

  for (const name of NAMES) {
    const input = inputs[name];
    const existing = definitions[name];
    if (existing) {
      if (existing.type.name !== input.type) {
        problems.push(
          `${input.name}: this store already has a ${input.namespace}.${input.key} metafield of another type (${existing.type.name}). The app needs ${input.type}.`,
        );
      }
      continue;
    }

    try {
      const response = await graphql(CREATE_DEFINITION, {
        variables: { definition: input },
      });
      const { data } = (await response.json()) as {
        data: {
          metafieldDefinitionCreate: {
            createdDefinition: Definition | null;
            userErrors: { message: string; code: string | null }[];
          };
        };
      };
      const { createdDefinition, userErrors } = data.metafieldDefinitionCreate;
      if (userErrors.some(({ code }) => code === "TAKEN")) {
        takenMeanwhile = true; // someone else created it since we looked
      } else if (userErrors.length > 0) {
        problems.push(
          `${input.name}: ${userErrors.map(({ message }) => message).join(" ")}`,
        );
      } else {
        definitions[name] = createdDefinition;
      }
    } catch (error) {
      // Shopify refuses a missing scope with an error, not a userError. A Response is the package signing in again.
      if (error instanceof Response) throw error;
      problems.push(
        `${input.name}: ${error instanceof Error ? error.message : "Shopify refused."}`,
      );
    }
  }

  const rules = takenMeanwhile
    ? await readSpecRules(graphql)
    : toRules(definitions);
  if (definitions.rating && rules.ratingChoices.length === 0) {
    problems.push(
      `${inputs.rating.name}: this store's definition has no choices, so there is nothing to pick from. Add some in Settings > Metafields and metaobjects > Products.`,
    );
  }
  return { rules, problems };
}

function toRules({ rating, materials }: Definitions): SpecRules {
  const choices = parse(validation(rating, "choices"));
  const max = Number(validation(materials, "max"));
  return {
    ratingChoices: Array.isArray(choices) ? choices.map(String) : [],
    materialMaxLength: max > 0 ? max : null,
  };
}

function validation(definition: Definition | null, name: string) {
  return definition?.validations.find((rule) => rule.name === name)?.value;
}

function parse(json: string | undefined): unknown {
  try {
    return JSON.parse(json ?? "null");
  } catch {
    return null;
  }
}
