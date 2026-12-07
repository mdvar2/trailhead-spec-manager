import { useEffect, useRef } from "react";
import type { HeadersFunction, LoaderFunctionArgs } from "react-router";
import { useLoaderData, useNavigate, useNavigation } from "react-router";
import { useAppBridge } from "@shopify/app-bridge-react";
import { boundary } from "@shopify/shopify-app-react-router/server";

import { formatWeight, missingSpecs } from "../lib/specs";
import { setUpDefinitions } from "../models/definitions.server";
import { listProducts } from "../models/products.server";
import { authenticate } from "../shopify.server";

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { admin, redirect } = await authenticate.admin(request);
  const { searchParams } = new URL(request.url);
  const after = searchParams.get("after");
  const before = searchParams.get("before");

  const page = listProducts(admin.graphql, { after, before }).catch((error) => {
    // Shopify refuses a cursor it doesn't recognise.
    if (error instanceof Error && /cursor/i.test(error.message)) {
      throw redirect("/app");
    }
    throw error;
  });
  const [{ products, pageInfo }, { problems }] = await Promise.all([
    page,
    setUpDefinitions(admin.graphql),
  ]);
  return { products, pageInfo, problems };
};

export default function Home() {
  const { products, pageInfo, problems } = useLoaderData<typeof loader>();
  const { hasNextPage, hasPreviousPage, startCursor, endCursor } = pageInfo;
  const navigate = useNavigate();
  const loading = useNavigation().state === "loading";
  const shopify = useAppBridge();

  // React 18 only listens for the events it knows, and s-table's paging events aren't among them.
  const table = useRef<HTMLElementTagNameMap["s-table"]>(null);
  useEffect(() => {
    const element = table.current;
    if (!element) return;
    const goTo = (cursor: Record<string, string>) =>
      navigate(`/app?${new URLSearchParams(cursor)}`);
    const next = () => endCursor && goTo({ after: endCursor });
    const previous = () => startCursor && goTo({ before: startCursor });
    element.addEventListener("nextpage", next);
    element.addEventListener("previouspage", previous);
    return () => {
      element.removeEventListener("nextpage", next);
      element.removeEventListener("previouspage", previous);
    };
  }, [endCursor, startCursor, navigate]);

  const pickProduct = async () => {
    const picked = await shopify.resourcePicker({
      type: "product",
      action: "select",
      filter: { variants: false },
    });
    if (!picked?.length) return; // cancelled
    navigate(`/app/products/${picked[0].id.split("/").pop()}`);
  };

  return (
    <s-page heading="Product specs">
      <s-button slot="primary-action" variant="primary" onClick={pickProduct}>
        Edit a product
      </s-button>

      {problems.length > 0 && (
        <s-banner
          tone="critical"
          heading="Some specs aren't set up on this store"
        >
          <s-paragraph>
            Saving them won&apos;t work properly until this is fixed.
          </s-paragraph>
          <s-unordered-list>
            {problems.map((problem) => (
              <s-list-item key={problem}>{problem}</s-list-item>
            ))}
          </s-unordered-list>
        </s-banner>
      )}

      <s-section padding="none" accessibilityLabel="Products">
        {products.length === 0 && !hasNextPage && !hasPreviousPage ? (
          <s-box padding="base">
            <s-paragraph>This store has no products yet.</s-paragraph>
          </s-box>
        ) : (
          // A web component's boolean is on when its attribute is there at all, so false leaves it out.
          <s-table
            ref={table}
            paginate
            {...(hasNextPage && { hasNextPage })}
            {...(hasPreviousPage && { hasPreviousPage })}
            {...(loading && { loading })}
          >
            <s-table-header-row>
              <s-table-header listSlot="primary">Product</s-table-header>
              <s-table-header listSlot="inline">Specs</s-table-header>
              <s-table-header>Weight</s-table-header>
              <s-table-header>Waterproof rating</s-table-header>
              <s-table-header>Materials</s-table-header>
            </s-table-header-row>
            <s-table-body>
              {products.map(({ id, title, specs }) => (
                <s-table-row key={id}>
                  <s-table-cell>
                    <s-link href={`/app/products/${id}`}>{title}</s-link>
                  </s-table-cell>
                  <s-table-cell>
                    {missingSpecs(specs).length > 0 ? (
                      <s-badge tone="warning">Missing specs</s-badge>
                    ) : (
                      <s-badge tone="success">Complete</s-badge>
                    )}
                  </s-table-cell>
                  <s-table-cell>
                    {specs.weight ? formatWeight(specs.weight) : "—"}
                  </s-table-cell>
                  <s-table-cell>{specs.rating || "—"}</s-table-cell>
                  <s-table-cell>
                    {specs.materials.join(", ") || "—"}
                  </s-table-cell>
                </s-table-row>
              ))}
            </s-table-body>
          </s-table>
        )}
      </s-section>
    </s-page>
  );
}

export const headers: HeadersFunction = (headersArgs) => {
  return boundary.headers(headersArgs);
};
