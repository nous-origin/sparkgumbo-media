# SparkGumbo STATUS

Read this before starting any task. Update it at the end of every work session.
Copies: repo `STATUS.md` (branch claude/project-thread-4sxz0s) and project file `/mnt/project-files/STATUS.md`. The project file is the master.

Last updated: 2026-12-02 (Stage 1 thread "Pass stage 1 TRUCE funnel gate")

## Current stage

**Stage 1: Fix the funnel.** Current product: **The Gaming Money Truce** ($17 kit, $9 Reward Pack bump, $37 Screen Time Plan upsell, $19 Teen Money downsell).

Ads must stay paused until the stage 1 gate passes (rule 3).

## Stage 1 gate

A real test purchase made on a phone shows up in Stripe, in the saved leads, and in Meta as a Purchase, and the buyer receives the download.

| Check | Status | Date | Proof |
|---|---|---|---|
| Real phone purchase shows in Stripe | PASS (indirect) | 2026-12-02 | G bought the $17 kit on a phone ~21:00 UTC. Stripe's signed live webhook (paid only) wrote D1 row id 6 `purchase` truce $17 livemode 1, session cs_live_bgAz…. Not looked at in the Stripe dashboard itself. G kept the money (no refund). |
| Buyer shows in saved leads | PASS | 2026-12-02 | D1 rows id 5 `checkout_started` 21:00:02 and id 6 `purchase` 21:00:35 for G's phone order. Earlier: | 2026-12-02 | Published 11:50 UTC (G approved). Live Breaker run saved a `checkout_started` row (livemode 1, $26) and a `signup` row in D1 `sparkgumbo-leads`; test rows deleted. The `purchase` row needs a real payment. |
| Meta logs a Purchase for it | NOT VERIFIED | 2026-12-02 | Pixel stats via Adspirer lag hours (latest bucket 04:00 CST). Re-check scheduled ~23:30 UTC. |
| Buyer receives the download (page) | NOT VERIFIED | | thank-you page + /library show downloads after payment |
| Buyer receives the download (email) | SET UP, NOT VERIFIED | 2026-12-02 | G set up Resend + RESEND_API_KEY ~20:55 UTC; /api/health shows `"email":true`; resend._domainkey TXT and send.sparkgumbo.com records resolve publicly; Hostinger root MX untouched. Needs a real purchase to prove an email arrives. |

## Open problems (bad news first)

1. ~~No delivery email~~ Resend connected 2026-12-02 ~20:55 UTC (email:true). Not proven until a real order sends one.
2. ~~No saved leads~~ Fixed 2026-12-02: D1 lead log live (checkout starts, paid orders, upsells, freebie signups). Query with the Cloudflare D1 tool, database id 7983c764-e707-44f7-af06-e20f4702e029.
3. **Stale DNS for some visitors.** Public DNS points sparkgumbo.com at Cloudflare (new shop), but G's own computer still gets the old Systeme site for www.sparkgumbo.com (checked 2026-12-02 10:20 UTC). Some visitors' internet providers may do the same for up to ~48h after the Dec 2 nameserver move, so they see the old Systeme funnel.
4. **Meta Purchase is browser-only.** It fires on the page after payment. If the buyer closes the page early or blocks trackers, Meta never hears about the sale. A server-side Purchase (Meta Conversions API) needs a Meta access token from G.
5. Ads: 5+ checkout starts with zero purchases hit the money-limit rule. Coordinator asked the ads thread to pause all ads (status: check with ads thread).
6. Kit trial lapsed 2026-12-02 06:22 UTC (`on_trial:false`, no renewal date). Free-printable form 10215541 still needs checking.

## Breaker + Buyer results, 2026-12-02 (live site, before fixes)

Breaker FAILs: no order email (RESEND_API_KEY missing); /truce-upgrade and /truce-teen-offer told non-buyers "kit is on its way to your inbox"; /truce-thanks and /library told buyers "link is in your email"; no ViewContent event on /truce; checkout said "Card, Apple Pay and Google Pay" but Stripe shows more. PASS: no downloads without paying, no early Purchase event, phone layout, links, validation, bump total ($17 → $26), Stripe live with right name and amounts, cancel returns to checkout, policy pages, freebie form + Lead event.
Buyer: would NOT pay yet. Reasons in order: "Peek inside" did nothing; no page count; only 2 reviews, both friends; free Earn Menu sits right before the last buy button; 15-second clip has blank frames; Klarna/"Bank $5 back" on Stripe look odd.
Fixed on branch claude/project-thread-4sxz0s (preview only, not live): Peek inside scrolls to What's inside, ViewContent fires on sales pages, honest upsell/download copy, payment-methods line, lead log.
Cleanup owed: 2 abandoned live Stripe Checkout sessions (expire on their own after 24h), Kit test signup hello+breaker@sparkgumbo.com.

## Gate history

- 2026-12-02 ~12:00 UTC: fixes live (lead log, ViewContent, Peek inside, wording, cache-busting for shop.js). Live Breaker re-run: checkout reaches live Stripe at the right amounts, leads saved, ViewContent verified after cache fix. Peek inside verified live: one tap puts What's inside at the top of the screen. Waiting: G does Resend sign-up (morning of Dec 2), then the phone purchase.
- 2026-12-02: STATUS created. Breaker + Buyer runs started on https://sparkgumbo.pages.dev/truce (same deployment as www).

## Parking lot (one line each, no plans, open only at stage 4 or when G asks)

- Blog expansion (more posts, SEO push)
- Allowance kit and Homeschool unit promotion (funnels stay live, no ad money, no build time)
- Next printable products: chore system, routine cards, homeschool planner, calm-down cards, life skills, bundles
- Adult/family self-improvement workbooks (TOUCH GRASS digital detox, executive function, habits)
- Kids' edutainment shows (TurtleTop, Sunshell Bay) and their printables/merch
- TRUCE companion app (waitlist first)
- Print-on-demand line
- Etsy shop growth (more listings, Etsy Ads)
- Shop restructure (age lanes, /shop page)
- Pinterest ads, TikTok ads
- LA GATOR / ESA marketplace vendor listing
