-- SparkGumbo visitor funnel (D1 database sparkgumbo-events, id 3cee68a8-32f3-4152-9256-115a42fc7c21).
-- Run each query with the Cloudflare D1 tool or: wrangler d1 execute sparkgumbo-events --remote --command "..."
-- Paid orders are NOT in this database: they come from sparkgumbo-leads (kind='purchase', livemode=1).

-- 1. TRUCE funnel, last 7 days, counted in unique visitors
SELECT
  COUNT(DISTINCT CASE WHEN ev='page_view' AND path LIKE '/blog/%' THEN vid END)      AS blog_visitors,
  COUNT(DISTINCT CASE WHEN ev='page_view' AND path='/truce' THEN vid END)            AS truce_page,
  COUNT(DISTINCT CASE WHEN ev='scroll' AND path='/truce' AND detail='50' THEN vid END) AS truce_half_read,
  COUNT(DISTINCT CASE WHEN ev='cta_click' AND path='/truce' THEN vid END)            AS tapped_buy,
  COUNT(DISTINCT CASE WHEN ev='checkout_view' AND path='/truce-checkout' THEN vid END) AS saw_checkout,
  COUNT(DISTINCT CASE WHEN ev='checkout_start' AND path='/truce-checkout' AND detail!='invalid-form' THEN vid END) AS sent_to_stripe,
  COUNT(DISTINCT CASE WHEN ev='checkout_view' AND detail='back-from-stripe' THEN vid END) AS backed_out_of_stripe,
  COUNT(DISTINCT CASE WHEN ev='purchase_return' THEN vid END)                        AS came_back_paid
FROM events WHERE ts >= datetime('now','-7 days');

-- 2. Where /truce visitors come from (first source of their visit)
SELECT src, COUNT(DISTINCT vid) visitors,
  COUNT(DISTINCT CASE WHEN ev='cta_click' THEN vid END) tapped_buy
FROM events WHERE path='/truce' AND ts >= datetime('now','-7 days') GROUP BY src ORDER BY visitors DESC;

-- 3. How far down /truce people scroll (the sales-page leak)
SELECT detail AS pct, COUNT(DISTINCT vid) visitors FROM events
WHERE ev='scroll' AND path='/truce' AND ts >= datetime('now','-7 days') GROUP BY detail ORDER BY CAST(detail AS INT);

-- 4. Which buy button gets tapped
SELECT detail, COUNT(*) taps FROM events WHERE ev='cta_click' AND ts >= datetime('now','-7 days') GROUP BY detail ORDER BY taps DESC;

-- 5. Blog posts that send people to /truce
SELECT prev AS post, COUNT(DISTINCT vid) visitors FROM events
WHERE ev='page_view' AND path='/truce' AND prev LIKE '/blog/%' AND ts >= datetime('now','-30 days') GROUP BY prev ORDER BY visitors DESC;
