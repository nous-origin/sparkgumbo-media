// POST /api/upsell {sid, page}  One-click add-on charge using the card from the first checkout.
import { catalog, json, fail, stripe, sessionInfo, origin, purchasesFor } from '../_lib/util.js';

const WINDOW_SECONDS = 2 * 60 * 60; // add-ons can only be accepted within 2 hours of the first checkout

export async function onRequestPost({ request, env }) {
  let body;
  try { body = await request.json(); } catch { return fail('Bad request'); }
  const page = String(body.page || '').replace(/^\//, '');
  const up = catalog.upsells[page];
  if (!up) return fail('Unknown offer');
  let s;
  try { s = await sessionInfo(env, body.sid); } catch (e) { return fail('Could not find your order.', 502); }
  if (!s || !up.after.includes(s.metadata?.sg_page)) return fail('Could not find your order.', 404);
  const yesUrl = `${origin(request, env)}${up.yes}?sid=${s.id}`;
  if (!s.created || Date.now() / 1000 - s.created > WINDOW_SECONDS) return fail('This offer has expired. Your order is safe.', 410, { next: yesUrl });
  try {
    const { pages } = await purchasesFor(env, s.customer);
    if (pages.includes(page)) return json({ ok: true, next: yesUrl, already: true });
  } catch { return fail('Could not check your order. Your first order is safe.', 502); }

  const prod = catalog.products[up.product];
  const pi0 = s.payment_intent || {};
  const meta = { sg_products: up.product, sg_page: page, sg_kind: 'upsell', sg_parent: s.id, first_name: s.metadata?.first_name || '' };
  const yes = `${origin(request, env)}${up.yes}?sid=${s.id}`;
  try {
    const pi = await stripe(env, 'POST', 'payment_intents', {
      amount: prod.price,
      currency: 'usd',
      customer: s.customer,
      payment_method: pi0.payment_method,
      off_session: 'true',
      confirm: 'true',
      description: prod.name,
      receipt_email: s.customer_details?.email || s.customer_email,
      metadata: meta,
    }, `upsell:${s.id}:${page}`);
    if (pi.status === 'succeeded') return json({ ok: true, next: yes });
  } catch (e) {
    console.error('upsell charge failed, falling back to checkout', e.message);
  }
  // Card needs a fresh confirmation (3-D Secure, wallet, decline): send them through Stripe Checkout for just this item.
  try {
    const cs = await stripe(env, 'POST', 'checkout/sessions', {
      mode: 'payment',
      customer: s.customer,
      line_items: [{ quantity: 1, price_data: { currency: 'usd', unit_amount: prod.price, product_data: { name: prod.name } } }],
      payment_intent_data: { metadata: meta, description: prod.name },
      metadata: meta,
      success_url: yes,
      cancel_url: `${origin(request, env)}/${page}?sid=${s.id}`,
    });
    return json({ ok: true, checkout_url: cs.url });
  } catch (e) {
    return fail('That add-on could not be charged. Your first order is safe.', 502, { next: `${origin(request, env)}${up.no}?sid=${s.id}` });
  }
}
