# sparkgumbo.com, self-hosted

The whole shop (home, TRUCE and every product funnel, blog, freebies, legal pages) as a static site with a few small serverless functions for payment and downloads. It replaces Systeme.io.

## How it fits together

| Piece | Runs on | What happens if it has a problem |
|---|---|---|
| Pages, images, blog | Cloudflare Pages (static files from this folder) | The repo is the source of truth. The `public/` folder can be served by any static host (Netlify, GitHub Pages) in minutes. |
| Checkout | Stripe Checkout (Stripe's own hosted payment page) | The buy box shows a friendly "checkout is taking a short break" note with an email link. Nothing breaks on the page and no card is charged. |
| One-click add-ons | `functions/api/upsell.js` charges the card saved at checkout | If the bank wants a fresh confirmation (3-D Secure, Apple Pay), the buyer is sent through Stripe Checkout for just that add-on. If that fails too, the first order is untouched. |
| Downloads | Product files in a private Cloudflare R2 bucket, streamed by `functions/api/dl.js` after checking the buyer's purchase in Stripe | Files are never public. Every buyer gets a permanent "Your downloads" page (`/library#t=...`). |
| Delivery email | Resend (optional), sent from the Stripe webhook | If email is down, the thank-you page and the downloads page still work. Stripe retries the webhook. |
| Email list | Kit forms (unchanged), plus buyer tags from the webhook (optional) | Forms still show "thanks"; Kit outages never touch checkout. |
| Tracking | GA4 `G-WXKJKC309G`, Meta pixel `2236655963875745` | InitiateCheckout on the buy button, Purchase once per order with the real total. |

No page depends on a single vendor's page builder. A locked account at one vendor can no longer take the store offline.

## Folder map

- `catalog.json`: products, prices (cents), files, which page sells what, bumps and add-on flow. Edit prices here.
- `src/blocks/`: the page blocks that ran on Systeme (copied by `tools/import_blocks.py`).
- `src/shop.js`, `src/shop.css`: checkout box, add-on buttons, download panel, tracking.
- `build.py`: builds `public/`. Run `python3 build.py` after any change (pulls images out of git history so nothing loads from jsDelivr).
- `functions/`: Cloudflare Pages Functions (`/api/checkout`, `/api/upsell`, `/api/order`, `/api/dl`, `/api/stripe-webhook`, `/api/health`).
- `tools/mock-stripe.mjs`: fake Stripe for local end-to-end tests.

## Funnels

- TRUCE: `/truce` → `/truce-checkout` ($17 + $9 Reward Pack bump) → `/truce-upgrade` ($37 Screen Time Plan, one click) → no: `/truce-teen-offer` ($19 Teen Money Module, one click) → `/truce-thanks`
- Allowance: `/allowance` → `/allowance-checkout` ($17) → `/allowance-add-homeschool` ($14) → `/allowance-thanks`
- Homeschool: `/homeschool` → `/homeschool-checkout` ($19) → `/homeschool-thanks`
- Single-page products (sales page and checkout together): `/chore-system`, `/routine-cards`, `/homeschool-planner`, `/calm-down-cards`, `/homeschool-family-bundle`, `/home-base`, `/home-base-level-up`, `/money-club`, `/savings-and-giving`, `/study-hall`, `/life-skills`, `/earn-screen-time-kit`, `/screen-time-plan`, `/reward-pack`, `/level-up-pack`, plus `/truce-complete` → `/truce-complete-checkout`.
- Retired Dec 1: `/kid-money-bundle` → `/money-club`, `/calm-home-bundle` → `/home-base` (301).

## One-time setup (about 30 minutes, in this order)

1. **Cloudflare account** (free). Workers & Pages → Create → Pages → Connect to Git → `nous-origin/sparkgumbo-media`, branch `main`, root directory `shop`, build command empty, output directory `public`.
2. **R2 bucket** named `sparkgumbo-files`. Upload everything in the project folder `sparkgumbo/shop-files-for-r2/` (23 files). In the Pages project → Settings → Bindings, add R2 binding `FILES` → `sparkgumbo-files`.
3. **Stripe**: Developers → API keys → create a restricted key with write access to Checkout Sessions, Customers and PaymentIntents (or use the secret key). Developers → Webhooks → add endpoint `https://www.sparkgumbo.com/api/stripe-webhook` with events `checkout.session.completed` and `payment_intent.succeeded`.
4. **Environment variables** (Pages → Settings → Variables, mark the keys as secrets):
   - `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`
   - `ORDER_SECRET`: a random string of at least 24 characters (signs download links; never change it after launch or old links stop working; downloads refuse to work without it)
   - `SITE_URL` = `https://www.sparkgumbo.com`
   - optional `RESEND_API_KEY` (delivery emails; needs Resend's DNS records on sparkgumbo.com), `EMAIL_FROM`
   - optional `KIT_API_KEY`, `KIT_BUYER_TAG_ID`, `KIT_PRODUCT_TAGS` (JSON like `{"truce":"123"}`)
   - emergency switch `MAINTENANCE_CHECKOUT=on` turns every buy box into the friendly "short break" note
5. **Test on the preview URL** (`*.pages.dev`) with Stripe test keys, then swap to live keys.
6. **Point the domain** (only after the preview is approved): in Cloudflare Pages → Custom domains add `www.sparkgumbo.com` and `sparkgumbo.com`. Simplest is moving the domain's nameservers from Hostinger to Cloudflare (Cloudflare copies the existing records, including email). Keep the hello@sparkgumbo.com mail records exactly as they are.

Check `https://www.sparkgumbo.com/api/health` any time: it says whether checkout, files and email are configured.

## Local test

```
node tools/mock-stripe.mjs &
npx wrangler@3 pages dev public --binding STRIPE_SECRET_KEY=sk_test_x --binding STRIPE_API_BASE=http://127.0.0.1:12111 --binding ORDER_SECRET=dev
```
Buy on `/truce-checkout`, the mock "pays", and the flow continues through the add-ons to the thank-you page and real downloads from local R2 (`wrangler r2 object put sparkgumbo-files/<file> --file <path> --local`).

## Security notes

- Product files live only in the private R2 bucket. They are not in this repo, not in `public/`, and have no public URL. The only way out is `/api/dl`, which checks a signed buyer token and then asks Stripe, live, whether that buyer paid for a product containing that file. Refunded or disputed payments lose access automatically.
- Buyer tokens are `<Stripe customer id>.<HMAC-SHA256 signature>` made with `ORDER_SECRET`, compared in constant time. They can't be guessed or edited to reach another buyer's files.
- Order ids and tokens are moved out of the address bar before Google or Meta scripts load, and the library page has no trackers, so they never reach analytics. The token sits in the `#fragment`, which browsers never send to servers.
- One-click add-ons only work within 2 hours of the first checkout, only for the add-ons that follow that checkout, and never charge the same add-on twice.
- The Stripe webhook rejects any request without a valid Stripe signature from the last 10 minutes.
- Secrets (Stripe key, webhook secret, ORDER_SECRET, Resend and Kit keys) live only in Cloudflare's encrypted environment variables.
- Links don't expire, so a buyer could share theirs, same as with Systeme's file links. Each download is checked against Stripe, and a refund revokes it.

## Visitor tracking (added Dec 12, 2026)

Free tools only. Nothing here touches `shop.js` or the checkout/payment functions.

- **Own funnel log** (`src/track.js` -> `functions/api/ev.js` -> D1 `sparkgumbo-events`, binding `EVENTS`).
  Events: `page_view`, `scroll` (25/50/75/100), `cta_click` (which buy button, e.g. `btn2of4@4%`),
  `checkout_view` (`back-from-stripe` when Stripe was cancelled), `checkout_start` (`with-bump`/`no-bump`/`invalid-form`),
  `purchase_return` (first page after Stripe success), `signup_submit` (free-printable form).
  Random visitor id in localStorage; no IP, email or name. Bots and headless browsers are dropped. Ready-made queries: `tools/funnel.sql`.
  Paid orders stay in `sparkgumbo-leads` (server-side, from the Stripe webhook).
- **Microsoft Clarity** (heatmaps + recordings): put the project id in `src/clarity-id.txt`, rebuild. Same event names are sent to Clarity,
  plus tags `source`, `landing`, `device` for filtering recordings.
- **GA4** `G-WXKJKC309G` (already on every page): also gets `select_item` for buy-button taps.
- **Cloudflare Web Analytics**: turn on in the Cloudflare dashboard (Pages project > Metrics > Web Analytics). No code needed.
