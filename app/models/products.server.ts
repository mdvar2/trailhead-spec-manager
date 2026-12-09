// Every query and mutation about products and their specs.

import type { Graphql } from "./definitions.server";
import type { SpecErrors } from "../lib/spec-form.server";
import { readSpecs } from "../lib/specs";
import type { SpecField, Specs } from "../lib/specs";

const NAMESPACE = "custom";
const PAGE_SIZE = 10;

// Each spec's metafield: its key, its type, and its value as Shopify wants it, or null when it's empty.
const METAFIELDS: Record<
  SpecField,
  { key: string; type: string; value(specs: Specs): string | null }
> = {
  weight: {
    key: "weight",
    type: "weight",
    value: ({ weight }) => weight && JSON.stringify(weight),
  },
  rating: {
    key: "waterproof_rating",
    type: "single_line_text_field",
    value: ({ rating }) => rating || null,
  },
  materials: {
    key: "materials",
    type: "list.single_line_text_field",
    value: ({ materials }) =>
      materials.length > 0 ? JSON.stringify(materials) : null,
  },
};

const PRODUCT_SPECS = `#graphql
  fragment ProductSpecs on Product {
    id
    title
    weight: metafield(namespace: "custom", key: "weight") { jsonValue }
    rating: metafield(namespace: "custom", key: "waterproof_rating") { jsonValue }
    materials: metafield(namespace: "custom", key: "materials") { jsonValue }
  }`;

type Metafield = { jsonValue: unknown } | null;

interface ProductNode {
  id: string;
  title: string;
  weight: Metafield;
  rating: Metafield;
  materials: Metafield;
}

export interface Product {
  id: string; // the number in the URL, not the gid
  title: string;
  specs: Specs;
}

function toProduct(node: ProductNode): Product {
  return {
    id: node.id.split("/").pop()!,
    title: node.title,
    specs: readSpecs(
      node.weight?.jsonValue,
      node.rating?.jsonValue,
      node.materials?.jsonValue,
    ),
  };
}

const LIST_PRODUCTS = `#graphql
  ${PRODUCT_SPECS}
  query SpecProducts($first: Int, $after: String, $last: Int, $before: String) {
    products(first: $first, after: $after, last: $last, before: $before, sortKey: TITLE) {
      nodes { ...ProductSpecs }
      pageInfo { hasNextPage hasPreviousPage startCursor endCursor }
    }
  }`;

export interface ProductPage {
  products: Product[];
  pageInfo: {
    hasNextPage: boolean;
    hasPreviousPage: boolean;
    startCursor: string | null;
    endCursor: string | null;
  };
}

// One page: the ten after a cursor, the ten before one, or the first ten.
export async function listProducts(
  graphql: Graphql,
  { after, before }: { after: string | null; before: string | null },
): Promise<ProductPage> {
  const response = await graphql(LIST_PRODUCTS, {
    variables: before
      ? { last: PAGE_SIZE, before }
      : { first: PAGE_SIZE, after },
  });
  const { data } = (await response.json()) as {
    data: {
      products: { nodes: ProductNode[]; pageInfo: ProductPage["pageInfo"] };
    };
  };
  return {
    products: data.products.nodes.map(toProduct),
    pageInfo: data.products.pageInfo,
  };
}

const GET_PRODUCT = `#graphql
  ${PRODUCT_SPECS}
  query SpecProduct($id: ID!) {
    product(id: $id) { ...ProductSpecs }
  }`;

export async function getProduct(
  graphql: Graphql,
  gid: string,
): Promise<Product | null> {
  const response = await graphql(GET_PRODUCT, { variables: { id: gid } });
  const { data } = (await response.json()) as {
    data: { product: ProductNode | null };
  };
  return data.product && toProduct(data.product);
}

const SET_SPECS = `#graphql
  mutation SetSpecs($metafields: [MetafieldsSetInput!]!) {
    metafieldsSet(metafields: $metafields) {
      userErrors { field message }
    }
  }`;

const REMOVE_SPECS = `#graphql
  mutation RemoveSpecs($metafields: [MetafieldIdentifierInput!]!) {
    metafieldsDelete(metafields: $metafields) {
      userErrors { field message }
    }
  }`;

type UserError = { field: string[] | null; message: string };

// Saves the filled specs in one metafieldsSet, then removes the emptied ones. The set is all or nothing, so a refusal
// changes nothing. Returns the refusals, under the field each one is about.
export async function saveSpecs(
  graphql: Graphql,
  gid: string,
  specs: Specs,
): Promise<SpecErrors> {
  const fields = Object.keys(METAFIELDS) as SpecField[];
  const filled = fields.filter((field) => METAFIELDS[field].value(specs));
  const emptied = fields.filter((field) => !METAFIELDS[field].value(specs));
  const identify = (field: SpecField) => ({
    ownerId: gid,
    namespace: NAMESPACE,
    key: METAFIELDS[field].key,
  });

  if (filled.length > 0) {
    const response = await graphql(SET_SPECS, {
      variables: {
        metafields: filled.map((field) => ({
          ...identify(field),
          type: METAFIELDS[field].type,
          value: METAFIELDS[field].value(specs),
        })),
      },
    });
    const { data } = (await response.json()) as {
      data: { metafieldsSet: { userErrors: UserError[] } };
    };
    const errors = toErrors(data.metafieldsSet.userErrors, filled);
    if (Object.keys(errors).length > 0) return errors;
  }

  if (emptied.length > 0) {
    const response = await graphql(REMOVE_SPECS, {
      variables: { metafields: emptied.map(identify) },
    });
    const { data } = (await response.json()) as {
      data: { metafieldsDelete: { userErrors: UserError[] } };
    };
    return toErrors(data.metafieldsDelete.userErrors, emptied);
  }

  return {};
}

// A refusal's field is ["metafields", "1", "value"]: the second one we sent.
function toErrors(userErrors: UserError[], sent: SpecField[]): SpecErrors {
  const errors: SpecErrors = {};
  for (const { field, message } of userErrors) {
    const name = sent[Number(field?.[1])] ?? "form";
    errors[name] = errors[name] ? `${errors[name]} ${message}` : message;
  }
  return errors;
}
