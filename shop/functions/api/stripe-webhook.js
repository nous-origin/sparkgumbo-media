// POST /api/stripe-webhook  (Stripe events: checkout.session.completed, payment_intent.succeeded)
import { json, hmacHex, makeToken, describe, catalog, origin, safeEqual } from '../_lib/util.js';
import { sendDelivery, tagInKit } from '../_lib/email.js';
import { saveLead } from '../_lib/leads.js';

async function verify(env, raw, header) {
  if (!env.STRIPE_WEBHOOK_SECRET || !header) return false;
  const t = (header.split(',').find((p) => p.startsWith('t=')) || '').slice(2);
  const sigs = header.split(',').filter((p) => p.startsWith('v1=')).map((p) => p.slice(3));
  if (!t || Math.abs(Date.now() / 1000 - Number(t)) > 600) return false;
  const expected = await hmacHex(env.STRIPE_WEBHOOK_SECRET, `${t}.${raw}`);
  return sigs.some((sg) => safeEqual(sg, expected));
}

export async function onRequestPost({ request, env }) {
  const raw = await request.text();
  if (!(await verify(env, raw, request.headers.get('stripe-signature')))) return json({ ok: false }, 400);
  const evt = JSON.parse(raw);
  const obj = evt.data?.object || {};
  let meta, email, customer;

  if (evt.type === 'checkout.session.completed') {
    if (obj.payment_status !== 'paid' || obj.metadata?.sg_kind === 'upsell') return json({ ok: true, skipped: true });
    meta = obj.metadata || {};
    email = obj.customer_details?.email || obj.customer_email;
    customer = obj.customer;
  } else if (evt.type === 'payment_intent.succeeded') {
    // Only one-click upsells charged off-session. Upsells paid through the Checkout fallback
    // also land here, which is fine: they never send a checkout.session.completed email.
    if (obj.metadata?.sg_kind !== 'upsell') return json({ ok: true, skipped: true });
    meta = obj.metadata;
    email = obj.receipt_email;
    customer = obj.customer;
  } else {
    return json({ ok: true, ignored: evt.type });
  }

  const keys = String(meta.sg_products || '').split(',').filter((k) => catalog.products[k]);
  if (!keys.length || !customer) return json({ ok: true, skipped: true });
  const library = `${origin(request, env)}/library#t=${await makeToken(env, customer)}`;
  const out = {};
  out.lead = await saveLead(env, {
    kind: meta.sg_kind === 'upsell' ? 'upsell_paid' : 'purchase', email, first_name: meta.first_name, page: meta.sg_page,
    products: keys.join(','), amount_cents: obj.amount_total ?? obj.amount_received ?? obj.amount, livemode: obj.livemode, ref: obj.id,
  });
  try { out.email = await sendDelivery(env, { to: email, first: meta.first_name, items: describe(keys), library, eventId: evt.id }); } catch (e) { console.error(e.message); out.email = 'error'; }
  try { out.kit = await tagInKit(env, { email, first: meta.first_name, keys }); } catch (e) { console.error(e.message); out.kit = 'error'; }
  // A failed email returns 500 so Stripe retries the event later.
  return json({ ok: out.email !== 'error', ...out }, out.email === 'error' ? 500 : 200);
}
