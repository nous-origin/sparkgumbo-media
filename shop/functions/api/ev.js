// POST /api/ev  (sent with navigator.sendBeacon from /assets/track.js)
// First-party visitor funnel log in Cloudflare D1 (binding EVENTS): page views, sales-page button taps,
// checkout steps, scroll depth. No IP address, no email, no cookies: a random visitor id from localStorage.
// Never blocks anything: always answers 204, even if the database is missing or the event is junk.
const EVENTS = new Set(['page_view', 'cta_click', 'checkout_view', 'checkout_start', 'purchase_return', 'scroll', 'signup_submit']);
const BOT = /bot|crawl|spider|slurp|preview|facebookexternalhit|headless|lighthouse|pingdom|uptime|python|curl|wget/i;
const clean = (v, n) => (v == null || v === '' ? null : String(v).replace(/[^\w\-./:%+@ ]/g, '').slice(0, n));

export async function onRequestPost({ request, env }) {
  const none = new Response(null, { status: 204, headers: { 'cache-control': 'no-store' } });
  try {
    if (!env.EVENTS || BOT.test(request.headers.get('user-agent') || '')) return none;
    const text = await request.text();
    if (text.length > 2000) return none;
    const b = JSON.parse(text);
    if (!EVENTS.has(b.ev)) return none;
    const path = clean(b.path, 120);
    if (!path || path[0] !== '/') return none;
    await env.EVENTS.prepare(
      `INSERT INTO events (ev, path, prev, vid, sess, src, campaign, device, detail, country)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)`
    ).bind(
      b.ev, path, clean(b.prev, 120), clean(b.vid, 40), clean(b.sess, 40), clean(b.src, 80),
      clean(b.campaign, 80), b.device === 'mobile' ? 'mobile' : 'desktop', clean(b.detail, 80),
      clean(request.cf && request.cf.country, 4),
    ).run();
  } catch (e) {
    console.error('event save failed', e.message);
  }
  return none;
}
