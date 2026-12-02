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
| Real phone purchase shows in Stripe | NOT VERIFIED | | needs G to buy on a phone |
| Buyer shows in saved leads | FAIL | 2026-12-02 | no lead store existed; Kit buyer tagging off (`KIT_API_KEY` not set, /api/health) |
| Meta logs a Purchase for it | NOT VERIFIED | | Dec 1 Meta showed 2 Purchases from Stripe TEST buys, so past data is unreliable |
| Buyer receives the download (page) | NOT VERIFIED | | thank-you page + /library show downloads after payment |
| Buyer receives the download (email) | FAIL | 2026-12-02 | `/api/health` says `"email":false` (no RESEND_API_KEY) |

## Open problems (bad news first)

1. **No delivery email.** Buyers only get the download on the thank-you page. If they close the tab they have nothing in their inbox. Needs a Resend account + DNS records + `RESEND_API_KEY` (G).
2. **No saved leads for buyers or checkout starts.** Stripe has the buyer, but nothing else stores who started checkout. Being fixed with a Cloudflare D1 lead log (this thread).
3. **Stale DNS for some visitors.** Public DNS points sparkgumbo.com at Cloudflare (new shop), but G's own computer still gets the old Systeme site for www.sparkgumbo.com (checked 2026-12-02 10:20 UTC). Some visitors' internet providers may do the same for up to ~48h after the Dec 2 nameserver move, so they see the old Systeme funnel.
4. **Meta Purchase is browser-only.** It fires on the page after payment. If the buyer closes the page early or blocks trackers, Meta never hears about the sale. A server-side Purchase (Meta Conversions API) needs a Meta access token from G.
5. Ads: 5+ checkout starts with zero purchases hit the money-limit rule. Coordinator asked the ads thread to pause all ads (status: check with ads thread).
6. Kit trial lapsed 2026-12-02 06:22 UTC (`on_trial:false`, no renewal date). Free-printable form 10215541 still needs checking.

## Gate history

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
