# Trailhead Spec Manager

An app inside the Shopify admin where Trailhead Gear's owner sets each product's weight, waterproof rating and
materials, and a discount, the Kit Deal. It writes the same `custom` metafields that the
[trailhead-gear-theme](https://github.com/mdvar2/trailhead-gear-theme) reads.

## Run it

You need:

- Node 22.20 or newer in the 22 line, or 24.5 or newer (the template's `engines`)
- Shopify CLI 5.0.1: `npm install -g @shopify/cli@5.0.1`, then `shopify config autoupgrade off`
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

After `config link`, check that `shopify.app.toml` still says `scopes = "write_discounts,write_products"`; don't commit your own link.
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

### The Kit Deal

The function was generated, and the template committed unchanged, with:

```shell
shopify app generate extension --template discount --flavor vanilla-js --name kit-deal
```

You don't need to run that again. After the steps above:

```shell
cd extensions/kit-deal
npm test                           # every cart and bad configuration, then the compiled function
cd ../..
shopify app deploy                 # before creating the discount: see below
shopify app dev --store your-store.myshopify.com
```

Then press `g` in `app dev` for GraphiQL, and create the discount: paste
[graphql/kit-deal-create.graphql](graphql/kit-deal-create.graphql) and, under Variables,
[kit-deal-create.variables.json](graphql/kit-deal-create.variables.json). Keep the `discountId` it answers. The GraphiQL
is already signed in as the app, so there is no token to copy.

To change the numbers, run [kit-deal-change.graphql](graphql/kit-deal-change.graphql) there with
[its variables](graphql/kit-deal-change.variables.json), putting your id in place of `<discount-id>`. No deploy.

- **Deploy first.** A discount made from a function that only exists in `app dev`'s preview was deleted when the
  preview was cleaned up.
- **Checking out on a dev store** needs a test payment method, and a shipping rate that isn't already free: with the
  store's own "free from $70" on, there was no shipping left to discount.
- **Logs** of each run are in `.shopify/logs` while `app dev` runs. `shopify app function replay`, in
  `extensions/kit-deal`, runs one again.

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

Two: `write_products`, which includes reading, and from 14.1 `write_discounts`.

| Query or mutation | Needs |
| --- | --- |
| `products`, `product`, with their metafields | `read_products`, which `write_products` includes |
| `metafieldDefinitions(ownerType: PRODUCT)` | The same |
| `metafieldsSet`, `metafieldsDelete` on a product | `write_products` |
| `metafieldDefinitionCreate` for products | `write_products`: a definition needs the scope of the thing it's on |
| `discountAutomaticAppCreate`, `metafieldsSet` on a discount (14.1) | `write_discounts` |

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

Tried on a new, empty development store (`trailhead-spec-manager-review`, Shopify's sample products, none of the
three definitions). This store is mine, not a reviewer's. Installing with `shopify app dev --store` and opening the app
created Weight, Waterproof rating and Materials. Every product showed "Missing specs". Opening it again created
nothing more. Screenshots: [before](docs/evidence/13.4/15-fresh-store-before-install.png),
[home page](docs/evidence/13.4/16-fresh-store-home-page.png),
[created](docs/evidence/13.4/17-fresh-store-definitions-created.png),
[second run](docs/evidence/13.4/18-fresh-store-second-run-no-duplicates.png).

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

## Discount decisions

Assignment 14.1, the Kit Deal. Written before any function code. The function is in
[extensions/kit-deal](extensions/kit-deal).

### 1. Classes and targets

| Rule | Class | Target | Why |
| --- | --- | --- | --- |
| Kit discount | `PRODUCT` | `cart.lines.discounts.generate.run` | It takes a percentage off some lines and leaves the accessories alone. An `ORDER` discount would come off the whole order |
| Free shipping | `SHIPPING` | `cart.delivery-options.discounts.generate.run` | Only this target may discount delivery, and it's the one that knows the delivery options |

They live in **one discount** because a discount can have more than one class, and one function extension can have both
targets. Shopify runs each target at its own stage of checkout. The owner sees one deal, with one configuration and one
switch to turn it off.

### 2. The input queries

**Cart lines** ([the query](extensions/kit-deal/src/cart_lines_discounts_generate_run.graphql))

| Field | Why |
| --- | --- |
| `cart.lines.id` | The target: which line gets the percentage |
| `cart.lines.merchandise ... on ProductVariant` | `merchandise` is a union. A line that isn't a variant has no product type, so it's never main gear |
| `product.productType` | Its kind |
| `discount.discountClasses` | Returning a discount of a class this one wasn't created with is an error |
| `discount.metafield.jsonValue` | The numbers |

**Delivery options** ([the query](extensions/kit-deal/src/cart_delivery_options_discounts_generate_run.graphql))

| Field | Why |
| --- | --- |
| `cart.lines.quantity` | Weight is per item |
| `cart.lines.cost.subtotalAmount.amount` | The line's price before discounts. Added up, it's the order's value |
| `requiresShipping` | Things that aren't sent don't weigh anything |
| `weight`, `weightUnit` | The weight. One without the other means nothing |
| `deliveryGroups.deliveryOptions.handle` | The target: which option becomes free |
| `deliveryGroups.deliveryOptions.deliveryMethodType` | Shipping, or pick-up |
| `presentmentCurrencyRate` | R2 500 is in rand. A customer paying in dollars isn't (question 3) |
| `discount.discountClasses`, `discount.metafield.jsonValue` | As above |

**"Everything about the product"** would add the title, handle, vendor, tags, collections, every metafield and the
selling plans. The function reads none of it. It would be fetched again for every line of every cart on every change to
it, and the function would have to parse it inside its 11 million instructions. Tags, collections and metafields also
count more towards the query's cost limit than ordinary fields, and each must be named one by one inside 3 000 bytes.

### 3. The gaps

Each has a test with the same letter.

| | The owner didn't say | Decided | Why |
| --- | --- | --- | --- |
| A | Is R2 500 before or after the kit discount? | **Before** | Otherwise the kit discount could take away a customer's free shipping, so adding a tent would cost them money. It's also the number on the price tags |
| B | Does exactly R2 500 ship free? | **Yes** | "R2 500 or more" |
| C | Is exactly 10 kg too heavy? | **No** | "More than 10 kg". Weights are rounded to the milligram first, so 0.1 + 0.2 kg doesn't come out heavier than 0.3 |
| D | Do a gift card or a digital map weigh anything? | **No** | Nothing is sent. A line counts only if it requires shipping, whatever weight was typed on it |
| E | Does a gift card count towards R2 500? | **Yes** | It's part of the order, and the customer paid for it |
| F | A variant with no weight? | **0 g** | The shop hasn't said otherwise. The customer shouldn't pay for a blank field |
| G | A weight in a unit the function doesn't know? | **No free shipping** | It could be anything, and a guess would cost the shop |
| H | Which weight, when an order ships in two parcels? | **The whole order's** | "Unless *it* weighs more", and the order is it |
| I | Is free pick-up or local delivery part of this? | **No, left alone** | "Shipping". Only options of the shipping method become free |
| J | "jacket" or "Jacket "? | **The same kind** | Someone types these. Case and outside spaces are ignored |
| K | Does quantity matter to the percentage? | **No**, but every item of the line gets it | "5% off those items" |
| L | Does one kind get anything? | **No** | The owner starts at two |
| M | A customer paying in another currency? | **R2 500 is converted** | With Shopify's rate for that checkout. Otherwise free shipping would start at $2 500 |
| N | A line that isn't a product? | **Not a kind, no weight** | It has neither. Its price counts (E) |
| O | Is express shipping free too? | **Yes, every shipping option** | The owner said free shipping, with no exceptions. It's the most this deal can cost the shop, so it's the first thing to ask them about |

### 4. The test carts

Written as tests in [extensions/kit-deal/tests](extensions/kit-deal/tests). The numbers are the owner's.

**Kit discount**

| # | Cart | Returns |
| --- | --- | --- |
| 1 | Empty | Nothing |
| 2 | 1 jacket | Nothing (L) |
| 3 | 3 of the same jacket | Nothing: one kind |
| 4 | 2 different jackets, two lines | Nothing: one kind |
| 5 | 4 accessories | Nothing |
| 6 | 1 jacket, 1 accessory | Nothing: accessories don't count |
| 7 | 1 jacket, 1 tent | 5% off both |
| 8 | 2 jackets, 5 tents | 5% off both lines (K) |
| 9 | Jacket, tent, boots | 10% off all three |
| 10 | Jacket, tent, boots, pack | 10% off all four |
| 11 | Jacket, tent, boots, accessory | 10% off three; the accessory at full price |
| 12 | "jacket ", "TENT" | 5% off both (J) |
| 13 | Jacket, a line that isn't a product, a product with no type | Nothing (N) |
| 14 | Jacket and tent, in a discount without the product class | Nothing |

**Free shipping**

| # | Cart | Returns |
| --- | --- | --- |
| 15 | Empty | Nothing |
| 16 | R2 499.99, 1 kg | Nothing |
| 17 | R2 500, 1 kg | Free (B) |
| 18 | R300, 1 kg | Nothing. As text, "300" beats "2500" |
| 19 | R10 000, 1 kg | Free. As text, "10000" loses to "2500" |
| 20 | R2 500 after adding two lines | Free |
| 21 | R2 600 of jacket and tent, R2 470 after the kit discount | Free (A) |
| 22 | R7 000, exactly 10 kg | Free (C) |
| 23 | R7 000, 10.001 kg | Nothing |
| 24 | R9 298, Family Cabin Tent 9.5 kg and boots 1.3 kg | Nothing |
| 25 | 11 items of 1 kg on one line | Nothing: quantity counts |
| 26 | 10.8 kg: 9 500 g, 1.3 kg | Nothing: mixed units |
| 27 | 23 lb; 360 oz | Nothing: 10.4 kg and 10.2 kg |
| 28 | 11 g | Free: grams aren't kilograms |
| 29 | R3 000 and a 50 kg gift card that isn't sent | Free (D) |
| 30 | R3 000 gift card | Free (E), though with nothing to ship there's no option to make free |
| 31 | R3 000, no weight | Free (F) |
| 32 | R3 000, weight in stones | Nothing (G) |
| 33 | Two parcels, 6 kg each | Nothing (H) |
| 34 | Two parcels, 4 kg each | Both free (H) |
| 35 | Pick-up only | Nothing (I) |
| 36 | Shipping and pick-up | Shipping free, pick-up left alone (I) |
| 37 | $140 at a rate of 0.055 | Free: R2 545 (M) |
| 38 | $130 at a rate of 0.055 | Nothing: R2 364 (M) |
| 39 | A discount without the shipping class | Nothing |
| 40 | Standard and express | Both free (O) |

Every one of these is also run with a bad configuration, and must return nothing.

### 5. Where the numbers live

In one **JSON metafield on the discount itself**: namespace `$app`, key `kit_deal`.

```json
{
  "mainGearTypes": ["Jacket", "Tent", "Boots", "Pack"],
  "kitTiers": [
    { "kinds": 2, "percentage": 5 },
    { "kinds": 3, "percentage": 10 }
  ],
  "freeShipping": { "minimumSubtotal": 2500, "maximumWeightKg": 10 }
}
```

- **On the discount**, so the numbers live and die with the deal, and a second deal could have its own.
- **`$app`** is the app's reserved namespace: no other app can write it. These numbers decide what customers pay.
- **The tiers are a list**, so even "two kinds" and "three kinds" are settings, and a fourth tier needs no deploy.
- **Who can change it:** whoever can use this app's Admin API access, with
  [one mutation](graphql/kit-deal-change.graphql). The next checkout follows it.

### 6. A bad configuration

**If anything in it is wrong, the whole deal is off: no kit discount and no free shipping**, until it's fixed. The
function returns an empty list, which is a successful run. It never throws, and never falls back on numbers in the code.

- **Off is the safe side.** Customers pay the prices on the tags. A guess could give away gear, and an order can't be
  charged again later.
- **All of it, not the good half.** If the percentage is 150, the rest was probably typed in the same hurry.
- **No defaults.** A default is a second copy of the numbers. The shop would be running a deal that nobody can see.
- **Why not throw?** The customer sees the same either way: full price, and no error (tried, in
  [docs/checks/14.1](docs/checks/14.1/4-throws.txt)). But one checkout logged ten failed runs, and a real crash would be
  lost among them.

| Wrong | |
| --- | --- |
| Missing, not JSON, not an object | Off |
| A percentage that isn't a number above 0 and at most 50 | Off. 50 is the code's own ceiling, not one of the owner's numbers: past half price it's more likely a slip |
| `kinds` that isn't a whole number from 2 up, or is listed twice | Off |
| More kinds for a smaller percentage | Off |
| A minimum of 0 or less | Off: that's free shipping on everything |
| A weight limit of 0 or less, or above 100 kg | Off: 10 000 is someone thinking in grams, and no limit at all |
| A number typed as text ("ten", or "10") | Off |
| No types, or a blank one | Off |
| A field the function doesn't know | **Ignored**, if the rest is right. Nothing is optional, so a misspelt field is also a missing one |

The log says which it was, with the configuration it read.

### 7. Next to other discounts

`combinesWith`: **nothing** (`orderDiscounts`, `productDiscounts` and `shippingDiscounts` all false). The owner asked
for a deal, not for a deal on top of a sale. Turning it on later is one field. Turning it off after customers have
found it is harder.

The kit discount and the free shipping still work together, because they're one discount.

When another discount can't combine, the customer gets whichever is worth more to them. Tried at checkout with two
codes, on jacket, tarp, shoes and map at 10%:

| Code | The customer sees | Total |
| --- | --- | --- |
| 1% off | "SMALL1 couldn't be used with your existing discounts." The kit deal stays ([screenshot](docs/evidence/14.1/combining-smaller-code-refused.png)) | R4,116.30 |
| 50% off | The code applies, and the whole kit deal goes, **free shipping too**: one discount, so one out, both out ([screenshot](docs/evidence/14.1/combining-bigger-code-wins.png)) | R2,412.31 |
