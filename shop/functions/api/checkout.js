// POST /api/checkout  {page, first_name, email, bump}
// Creates a Stripe Checkout Session and returns its URL.
import { catalog, json, fail, stripe, origin } from '../_lib/util.js';
import { saveLead } from '../_lib/leads.js';

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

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
  const hasUpsell = Object.values(catalog.upsells).some((u) => u.after.includes(page));
  const base = origin(request, env);
  const meta = { sg_products: keys.join(','), sg_page: page, sg_kind: 'checkout', first_name: first };

  try {
    const session = await stripe(env, 'POST', 'checkout/sessions', {
      mode: 'payment',
      customer_creation: 'always',
      customer_email: email,
      line_items: keys.map((k) => ({
        quantity: 1,
        price_data: { currency: 'usd', unit_amount: catalog.products[k].price, product_data: { name: catalog.products[k].name } },
      })),
      allow_promotion_codes: 'true',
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
      amount_cents: keys.reduce((n, k) => n + catalog.products[k].price, 0), livemode: session.livemode, ref: session.id });
    return json({ ok: true, url: session.url });
  } catch (e) {
    console.error('checkout error', e.message);
    return fail('Checkout could not start.', 502);
  }
}
