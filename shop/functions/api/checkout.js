// POST /api/checkout  {page, first_name, email, bump}
// Creates a Stripe Checkout Session and returns its URL.
import { catalog, json, fail, stripe, origin } from '../_lib/util.js';
import { saveLead } from '../_lib/leads.js';

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

// A promo code from catalog.promos, if it is valid now for this product. Returns {code, product, percent} or null.
function promoFor(raw, product) {
  const code = String(raw || '').trim().toUpperCase().slice(0, 40);
  const p = code && (catalog.promos || {})[code];
  if (!p || p.product !== product || Date.now() > Date.parse(p.ends)) return null;
  return { code, product: p.product, percent: p.percent };
}

export async function onRequestPost({ request, env }) {
  if (env.MAINTENANCE_CHECKOUT === 'on') return fail('maintenance', 503, { maintenance: true });
  let body;
  try { body = await request.json(); } catch { return fail('Bad request'); }
  const page = String(body.page || '').replace(/^\//, '');
  const cfg = catalog.checkouts[page];
  if (!cfg) return fail('Unknown product page');
  const email = String(body.email || '').trim().slice(0, 200);
  const first = String(body.first_name || '').trim().slice(0, 80);
  if (!EMAIL.test(email)) return fail('Please enter a valid email.');

  const keys = [cfg.product];
  if (cfg.bump && body.bump) keys.push(cfg.bump);
  // Never take money for a product whose download is not in the bucket. A storage error does not block the sale.
  for (const [, file] of env.FILES ? keys.flatMap((k) => catalog.products[k].files) : []) {
    const found = await env.FILES.head(file).catch(() => true);
    if (!found) {
      console.error('missing product file', file);
      return fail('Checkout could not start.', 503);
    }
  }
  const hasUpsell = Object.values(catalog.upsells).some((u) => u.after.includes(page));
  const base = origin(request, env);
  const promo = promoFor(body.code, cfg.product);
  if (body.code && String(body.code).trim() && !promo) return fail('That code is not valid or has expired.');
  const price = (k) => (promo && k === promo.product ? Math.round(catalog.products[k].price * (100 - promo.percent) / 100) : catalog.products[k].price);
  const meta = { sg_products: keys.join(','), sg_page: page, sg_kind: 'checkout', first_name: first, ...(promo ? { sg_code: promo.code } : {}) };

  try {
    const session = await stripe(env, 'POST', 'checkout/sessions', {
      mode: 'payment',
      customer_creation: 'always',
      customer_email: email,
      line_items: keys.map((k) => ({
        quantity: 1,
        price_data: { currency: 'usd', unit_amount: price(k), product_data: { name: catalog.products[k].name + (promo && k === promo.product ? ` (${promo.code})` : '') } },
      })),
      ...(promo ? {} : { allow_promotion_codes: 'true' }),
      payment_intent_data: {
        metadata: meta,
        description: keys.map((k) => catalog.products[k].name).join(' + '),
        ...(hasUpsell ? { setup_future_usage: 'off_session' } : {}),
      },
      metadata: meta,
      success_url: `${base}${cfg.next}?sid={CHECKOUT_SESSION_ID}`,
      cancel_url: `${base}/${page}?canceled=1`,
    });
    await saveLead(env, { kind: 'checkout_started', email, first_name: first, page, products: keys.join(','),
      amount_cents: keys.reduce((n, k) => n + price(k), 0), livemode: session.livemode, ref: session.id });
    return json({ ok: true, url: session.url });
  } catch (e) {
    console.error('checkout error', e.message);
    return fail('Checkout could not start.', 502);
  }
}
