import { useCallback, useEffect, useRef, useState } from "react";
import type {
  ActionFunctionArgs,
  HeadersFunction,
  LoaderFunctionArgs,
} from "react-router";
import { data, useFetcher, useLoaderData } from "react-router";
import { SaveBar, useAppBridge } from "@shopify/app-bridge-react";
import { boundary } from "@shopify/shopify-app-react-router/server";

import { checkSpecForm } from "../lib/spec-form.server";
import type { SpecErrors } from "../lib/spec-form.server";
import { WEIGHT_UNITS } from "../lib/specs";
import type { Specs } from "../lib/specs";
import { readSpecRules, setUpDefinitions } from "../models/definitions.server";
import { getProduct, saveSpecs } from "../models/products.server";
import { authenticate } from "../shopify.server";

// The URL's id as Shopify's. Anything but digits isn't one.
function productGid(id: string | undefined) {
  if (!id || !/^\d{1,20}$/.test(id)) throw notFound();
  return `gid://shopify/Product/${id}`;
}

function notFound() {
  return new Response("That product isn't in this store.", { status: 404 });
}

export const loader = async ({ request, params }: LoaderFunctionArgs) => {
  const { admin } = await authenticate.admin(request);
  const gid = productGid(params.id);
  const [product, { rules, problems }] = await Promise.all([
    getProduct(admin.graphql, gid),
    setUpDefinitions(admin.graphql),
  ]);
  if (!product) throw notFound();
  return { product, ratingChoices: rules.ratingChoices, problems };
};

export const action = async ({ request, params }: ActionFunctionArgs) => {
  const { admin } = await authenticate.admin(request);
  const gid = productGid(params.id);
  const refuse = (errors: SpecErrors) =>
    data({ ok: false as const, errors }, { status: 422 });

  try {
    const form = await request.formData();
    const checked = checkSpecForm(form, await readSpecRules(admin.graphql));
    if (!checked.ok) return refuse(checked.errors);

    const errors = await saveSpecs(admin.graphql, gid, checked.specs);
    if (Object.keys(errors).length > 0) return refuse(errors);
  } catch (error) {
    if (error instanceof Response) throw error; // the package signing in again
    console.error(error);
    return refuse({ form: "Shopify couldn't save this. Try again." });
  }
  return { ok: true as const, errors: {} as SpecErrors };
};

// The page is a new one for each product, so nothing typed on one carries over to another.
export default function EditProductPage() {
  return <EditProduct key={useLoaderData<typeof loader>().product.id} />;
}

function EditProduct() {
  const { product, ratingChoices, problems } = useLoaderData<typeof loader>();
  const fetcher = useFetcher<typeof action>();
  const shopify = useAppBridge();
  const form = useRef<HTMLFormElement>(null);

  // The fields keep their own values. A new version throws the form away and draws it again from what's saved.
  const [version, setVersion] = useState(0);
  const [rows, setRows] = useState(() => toRows(product.specs.materials));
  const [dirty, setDirty] = useState(false);
  const [showErrors, setShowErrors] = useState(true);

  const saving = fetcher.state !== "idle";
  const submitted = useRef(false); // set at once, where `saving` waits for a render
  const errors: SpecErrors = (showErrors && fetcher.data?.errors) || {};
  const saved = fingerprint(specsToForm(product.specs));

  const redraw = useCallback((specs: Specs) => {
    setRows(toRows(specs.materials));
    setVersion((current) => current + 1);
    setDirty(false);
  }, []);

  const compare = useCallback(() => {
    if (form.current) setDirty(fingerprint(readForm(form.current)) !== saved);
  }, [saved]);

  // React 18 doesn't hear every event from a web component, so the form listens itself. The fields update what they
  // submit around the same event, so this looks after it.
  useEffect(() => {
    const element = form.current;
    if (!element) return;
    const changed = () => setTimeout(compare);
    element.addEventListener("input", changed);
    element.addEventListener("change", changed);
    return () => {
      element.removeEventListener("input", changed);
      element.removeEventListener("change", changed);
    };
  }, [compare, version]);

  // Removing a row is a change too. Adding one isn't until there is something in it, and then the field says so.
  const removeRow = (key: number) => {
    setRows((current) => current.filter((row) => row.key !== key));
    setTimeout(compare);
  };

  const save = () => {
    if (!form.current || submitted.current) return;
    submitted.current = true;
    setShowErrors(true);
    fetcher.submit(readForm(form.current), { method: "POST" });
  };

  const discard = () => {
    if (submitted.current) return;
    setShowErrors(false);
    redraw(product.specs);
  };

  // Idle again means the answer is in and, after a success, the loader has read what was saved.
  const { state, data: answer } = fetcher;
  useEffect(() => {
    if (state !== "idle" || !submitted.current) return;
    submitted.current = false;
    if (!answer?.ok) return;
    shopify.toast.show("Specs saved");
    redraw(product.specs);
  }, [state, answer, product.specs, redraw, shopify]);

  const { weight, rating } = product.specs;

  return (
    <s-page heading={product.title}>
      <s-link slot="breadcrumb-actions" href="/app">
        Product specs
      </s-link>

      <SaveBar id="specs-save-bar" open={dirty}>
        <button
          variant="primary"
          onClick={save}
          disabled={saving}
          {...(saving && { loading: "" })}
        >
          Save
        </button>
        <button onClick={discard} disabled={saving}>
          Discard
        </button>
      </SaveBar>

      {(errors.form || problems.length > 0) && (
        <s-banner
          tone="critical"
          heading={
            errors.form ? "Not saved" : "Some specs aren't set up on this store"
          }
        >
          {[...(errors.form ? [errors.form] : []), ...problems].map((text) => (
            <s-paragraph key={text}>{text}</s-paragraph>
          ))}
        </s-banner>
      )}

      <form
        key={version}
        ref={form}
        onSubmit={(event) => {
          event.preventDefault();
          if (dirty) save();
        }}
      >
        <s-stack gap="base">
          <s-section heading="Specs">
            <s-stack gap="base">
              <s-grid gridTemplateColumns="2fr 1fr" gap="base">
                <s-number-field
                  name="weight"
                  label="Weight"
                  details="What the product itself weighs. Leave it empty for none."
                  inputMode="decimal"
                  step={0.01}
                  defaultValue={weight ? String(weight.value) : ""}
                  {...(errors.weight && { error: errors.weight })}
                />
                <s-select
                  name="weightUnit"
                  label="Unit"
                  value={weight?.unit ?? "GRAMS"}
                >
                  {Object.entries(WEIGHT_UNITS).map(([unit, { label }]) => (
                    <s-option key={unit} value={unit}>
                      {label}
                    </s-option>
                  ))}
                </s-select>
              </s-grid>

              <s-select
                name="rating"
                label="Waterproof rating"
                value={rating || NO_RATING}
                {...(errors.rating && { error: errors.rating })}
              >
                <s-option value={NO_RATING}>None</s-option>
                {ratingChoices.map((choice) => (
                  <s-option key={choice} value={choice}>
                    {choice}
                  </s-option>
                ))}
                {/* Saved before its choice was changed. It's shown, not dropped in silence, and the server refuses it. */}
                {rating && !ratingChoices.includes(rating) && (
                  <s-option value={rating}>
                    {`${rating} (no longer a choice)`}
                  </s-option>
                )}
              </s-select>
            </s-stack>
          </s-section>

          <s-section heading="Materials">
            <s-stack gap="small">
              {rows.map(({ key, value }, index) => (
                <s-grid
                  key={key}
                  gridTemplateColumns="1fr auto"
                  gap="small"
                  alignItems="start"
                >
                  <s-text-field
                    name="materials"
                    label={`Material ${index + 1}`}
                    labelAccessibilityVisibility="exclusive"
                    defaultValue={value}
                    {...(errors.materials &&
                      index === rows.length - 1 && { error: errors.materials })}
                  />
                  <s-button
                    icon="delete"
                    variant="tertiary"
                    accessibilityLabel={`Remove material ${index + 1}`}
                    onClick={() => removeRow(key)}
                  />
                </s-grid>
              ))}
              {rows.length === 0 && (
                <s-paragraph tone={errors.materials ? "critical" : "neutral"}>
                  {errors.materials ?? "No materials yet."}
                </s-paragraph>
              )}
              <s-box>
                <s-button
                  icon="plus"
                  onClick={() => setRows((current) => [...current, newRow("")])}
                >
                  Add a material
                </s-button>
              </s-box>
            </s-stack>
          </s-section>
        </s-stack>
      </form>
    </s-page>
  );
}

// Polaris sends an option's label when its value is empty, so "None" has a value, which becomes empty again here.
const NO_RATING = "__none__";

let lastKey = 0;
const newRow = (value: string) => ({ key: ++lastKey, value });
const toRows = (materials: string[]) => materials.map(newRow);

// Only the fields the form has. Polaris fields submit like ordinary ones.
function readForm(form: HTMLFormElement): FormData {
  const all = new FormData(form);
  const own = new FormData();
  for (const name of ["weight", "weightUnit", "rating"]) {
    own.set(name, all.get(name) ?? "");
  }
  if (own.get("rating") === NO_RATING) own.set("rating", "");
  for (const value of all.getAll("materials")) own.append("materials", value);
  return own;
}

function specsToForm({ weight, rating, materials }: Specs): FormData {
  const form = new FormData();
  form.set("weight", weight ? String(weight.value) : "");
  form.set("weightUnit", weight?.unit ?? "");
  form.set("rating", rating);
  for (const material of materials) form.append("materials", material);
  return form;
}

// What would be saved, as text, to tell whether anything changed. Blank rows, and a unit with no weight, aren't changes.
function fingerprint(form: FormData): string {
  const weight = String(form.get("weight")).trim();
  return JSON.stringify([
    weight,
    weight && form.get("weightUnit"),
    form.get("rating"),
    form.getAll("materials").filter((item) => String(item).trim()),
  ]);
}

export const headers: HeadersFunction = (headersArgs) => {
  return boundary.headers(headersArgs);
};
