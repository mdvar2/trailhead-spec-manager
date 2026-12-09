# Trailhead Spec Manager

An app inside the Shopify admin where Trailhead Gear's owner sets each product's weight, waterproof rating and
materials. It writes the same `custom` metafields that the
[trailhead-gear-theme](https://github.com/mdvar2/trailhead-gear-theme) reads.

## Run it

You need:

- Node 22.20 or newer in the 22 line, or 24.5 or newer (the template's `engines`)
- Shopify CLI 5.0.1: `npm install -g @shopify/cli@5.0.1`
- A dev store with the Trailhead Gear products: in its admin, **Products > Import**, and choose the Trailhead Gear
  CSV. The app reads products from whichever store it's installed on. It brings none of its own, and you don't need
  to create any metafield definitions.

Then:

```shell
git clone https://github.com/mdvar2/trailhead-spec-manager.git
cd trailhead-spec-manager
npm install --before=2026-11-23                # the lock file pins the versions; nothing newer than two weeks
shopify app config link                        # not the author? choose "create it as a new app", in your organization
shopify app dev --store your-store.myshopify.com
```

After `config link`, check that `shopify.app.toml` still says `scopes = "write_products"`; don't commit your own link.
`app dev` prints a preview link. Open it, approve the install, and the app's home page opens in your admin. The CLI
signs you in through the browser and passes the keys to the app itself, so there is no `.env` to fill in. The session
database is created on the first run and stays out of git.

To see a spec on your storefront, run the theme against the same store
(`shopify theme dev --store your-store.myshopify.com` in the theme's folder) and open the product you edited.

The checks:

```shell
npm run typecheck
npm run lint
npm test
```

## App decisions

Assignment 13.4. Written before any routes.

### 1. The routes

| URL | File | Loader reads | Action writes |
| --- | --- | --- | --- |
| `/app` (layout) | `app.tsx` | The app's public API key, for App Bridge | None |
| `/app` (home) | `app._index.tsx` | One page of products with their three specs; the three definitions, creating any that are missing (question 5) | None |
| `/app/products/:id` (edit) | `app.products.$id.tsx` | One product with its specs; the definitions and the rating's choices, creating any that are missing | Checks the form, then `metafieldsSet` for filled fields and `metafieldsDelete` for emptied ones |
| `/auth/*` | `auth.$.tsx` | The template's sign-in | None |
| `/webhooks/app/uninstalled`, `/webhooks/app/scopes_update` | `webhooks.app.*.tsx` | None | The session table: deletes the shop's sessions, or updates their scopes |

Every loader and action under `/app` starts with `authenticate.admin(request)`, and each webhook with
`authenticate.webhook(request)`. The access token exists only in those server functions. `/` has no page: it passes
Shopify's install link on to `/app` and shows nothing.

### 2. The scopes

One: `write_products`. It includes reading.

| Query or mutation | Needs |
| --- | --- |
| `products`, `product`, with their metafields | `read_products`, which `write_products` includes |
| `metafieldDefinitions(ownerType: PRODUCT)` | The same |
| `metafieldsSet`, `metafieldsDelete` on a product | `write_products` |
| `metafieldDefinitionCreate` for products | `write_products`: a definition needs the scope of the thing it's on |

Left out: the template's `write_metaobjects` and `write_metaobject_definitions`, which only its demo used. The app
doesn't touch size charts. The resource picker runs as the merchant in the admin and needs nothing more.

### 3. What "Missing specs" means

A product is missing specs when **any** of weight, waterproof rating or materials is empty. "Empty" is the theme's own
rule, from `snippets/product-specs.liquid`, one field at a time:

| Field | The theme hides it when | The app calls it empty when |
| --- | --- | --- |
| Weight | `weight == blank` | There is no value |
| Waterproof rating | Blank after `strip` | No value, or only spaces |
| Materials | No item in the list is non-blank | No list, or only blank items |

So "Missing specs" means the theme's specs section leaves out at least one of those three rows, and "Complete" means
it shows all three. The size chart isn't counted: the app doesn't edit it, and a map has no sizes. The rule is one
function (`missingSpecs`), with tests. The weight also reads as it does on the theme ("420 g", "1.6 kg"), by the same
rounding.

### 4. What the form sends, and what the server accepts

| Value | Accepted | Refused | The rule is from |
| --- | --- | --- | --- |
| `weight` | Empty (removed), or a plain number above 0, such as `1.6` | `-60`, `0`, `abc`, `1e3`, `1,6`, the field sent twice or not at all | The app. The 1 g and 50 kg limits are the definition's, so Shopify checks them |
| `weightUnit` | `GRAMS`, `KILOGRAMS`, `OUNCES`, `POUNDS` | Any other, when there is a weight | Shopify's weight type |
| `rating` | Empty (removed), or exactly one of the definition's choices | Anything else | The definition's `choices`, read from Shopify on every load and every save |
| `materials`, repeated | Trimmed, blanks and repeats dropped (ignoring case), at most 20; none left means removed | A 21st, or an item longer than the definition allows | 20 is the app's. The length is the definition's `max`, read from Shopify |
| The product's `id` | Digits, from the URL | Anything else: 404 | Shopify's ids |
| Any other field | Never read | | |

**The rating's choices live in one place: the definition, in Shopify.** The select and the server check read them from
there, so a choice changed in the admin changes both. Four choices are also in
`app/models/definition-inputs.json`, because a store with no definition needs something to create it from. That file is used
once, at creation, and is never read to draw the select or to check a form.

### 5. A store without the definitions

The home and edit loaders ask for the three definitions. For each one that isn't there, the app runs
`metafieldDefinitionCreate` with the same type, validations and Storefronts access as 13.3. One that exists is left
alone, even if its validations differ: it's the merchant's.

- **Twice, or two people at once:** a second run finds them and creates nothing. If two runs both find one missing,
  Shopify lets one create it and answers the other `TAKEN`. The app counts that as success.
- **If it can't:** a refusal, a missing scope, or a definition of the wrong type already under that key. The home page
  shows a banner naming the definition and Shopify's reason. Products still load.
- It creates definitions only, never values. Every product on a new store starts as "Missing specs", truthfully.

Uninstalling leaves the definitions and the specs: they are the merchant's, and the theme is still showing them.

### 6. Paging

Ten products a page, in title order. Next asks for `first: 10, after: endCursor`; previous asks for
`last: 10, before: startCursor`. The cursors are in the URL (`/app?after=…`), so reloading and the back button
work. A cursor Shopify no longer accepts goes back to page one.

The ten products cost **18** points and reading the three definitions **15**, both measured on the store. The bucket
holds 20 000 and refills 1 000 a second. A page costs the same whether the shop has thirty products or three thousand. There is no "page 3 of 5": cursors don't count.

### 7. Where the data lives

| Data | Where | Why |
| --- | --- | --- |
| Weight, rating, materials | The merchant's metafields, namespace `custom` | The theme shows them and the merchant owns them. They outlive the app |
| The rules and the choices | The metafield definitions | One copy, which the admin, the app and the API all obey |
| Sessions and access tokens | The template's database (Prisma, SQLite) | Private to the app. A token must never be in a metafield |
| The current page | The URL | It belongs to the visit |

App-owned metafields (`$app`): none. Those are for data only the app understands, and it has none.

### 8. What the checks can't tell

| The check passes, but it can't tell | So |
| --- | --- |
| Typecheck: whether a query's fields exist. A query is text | Load the page on the store |
| Typecheck: whether a Polaris event fires, or React passes a prop to a web component | Use it in the admin: both paging buttons, the select, the save bar. (That's how the rating's "None" was found to send the word "None", with every check clean) |
| Lint: whether `authenticate.admin` is there and first | Read each loader and action; send a GET and a POST without a session |
| Tests: whether Shopify takes what the validation lets through | Save a good value, then one only Shopify refuses (60 kg) |
| Tests: whether the definition set-up works on an empty store | Install on a new dev store |
| Any: whether the theme shows what was saved | Open the product page, the card and the stat block |
| Any: the picker, toast and save bar, which only exist in the admin | Open, cancel, save and discard there |
