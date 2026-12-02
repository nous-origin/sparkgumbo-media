// GET /api/order?sid=cs_...   or   /api/order?t=<library token>
// Returns what this buyer owns, with download links.
import { json, fail, sessionInfo, purchasesFor, describe, makeToken, readToken } from '../_lib/util.js';

export async function onRequestGet({ request, env }) {
  const q = new URL(request.url).searchParams;
  let customer, first = '', email = '', purchase = null;
  try {
    if (q.get('sid')) {
      const s = await sessionInfo(env, q.get('sid'));
      if (!s) return fail('Order not found yet. If you just paid, refresh in a few seconds.', 404);
      customer = s.customer;
      first = s.metadata?.first_name || '';
      email = s.customer_details?.email || s.customer_email || '';
      // Ad pixels count a purchase only for a paid, live-mode order, valued at this order alone.
      purchase = { live: s.livemode === true, value: (s.amount_total || 0) / 100 };
    } else {
      customer = await readToken(env, q.get('t'));
      if (!customer) return fail('This link is not valid.', 404);
    }
    const { keys, total } = await purchasesFor(env, customer);
    const token = await makeToken(env, customer);
    return json({ ok: true, first_name: first, email, total: total / 100, token, items: describe(keys), emailed: !!env.RESEND_API_KEY, purchase });
  } catch (e) {
    console.error('order error', e.message);
    return fail('We could not load your order right now. Your purchase is safe.', 502, { detail: String(e.message || '').slice(0, 200) });
  }
}
