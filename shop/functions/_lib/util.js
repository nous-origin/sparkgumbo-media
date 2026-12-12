// Shared helpers for the SparkGumbo shop functions (Cloudflare Pages Functions).
import catalog from './catalog.json';

export { catalog };

export const json = (data, status = 200, extra = {}) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...extra },
  });

export const fail = (message, status = 400, extra = {}) => json({ ok: false, message, ...extra }, status);

// ---- Stripe (plain fetch, no SDK, so the bundle stays tiny) ----
function encode(obj, prefix, out = []) {
  for (const [k, v] of Object.entries(obj)) {
    if (v === undefined || v === null) continue;
    const key = prefix ? `${prefix}[${k}]` : k;
    if (typeof v === 'object' && !Array.isArray(v)) encode(v, key, out);
    else if (Array.isArray(v)) v.forEach((item, i) => {
      if (typeof item === 'object') encode(item, `${key}[${i}]`, out);
      else out.push(`${encodeURIComponent(`${key}[${i}]`)}=${encodeURIComponent(item)}`);
    });
    else out.push(`${encodeURIComponent(key)}=${encodeURIComponent(String(v))}`);
  }
  return out;
}

export async function stripe(env, method, path, params, idempotencyKey) {
  if (!env.STRIPE_SECRET_KEY) throw new Error('STRIPE_SECRET_KEY is not set');
  // STRIPE_API_BASE is only for local tests against tools/mock-stripe.mjs; it is ignored unless it points at localhost.
  const base = /^http:\/\/127\.0\.0\.1:\d+$/.test(env.STRIPE_API_BASE || '') ? env.STRIPE_API_BASE : 'https://api.stripe.com';
  let url = `${base}/v1/${path}`;
  const init = {
    method,
    headers: {
      authorization: `Bearer ${env.STRIPE_SECRET_KEY}`,
      'stripe-version': '2024-06-20',
    },
  };
  if (params) {
    const body = encode(params).join('&');
    if (method === 'GET') url += (url.includes('?') ? '&' : '?') + body;
    else {
      init.body = body;
      init.headers['content-type'] = 'application/x-www-form-urlencoded';
    }
  }
  if (idempotencyKey) init.headers['idempotency-key'] = idempotencyKey;
  const res = await fetch(url, init);
  const data = await res.json();
  if (!res.ok) {
    const err = new Error(data?.error?.message || `Stripe error ${res.status}`);
    err.stripe = data?.error || {};
    err.status = res.status;
    throw err;
  }
  return data;
}

// ---- Signed library tokens: "<customer id>.<hmac>" ----
const enc = new TextEncoder();
async function hmacHex(secret, msg) {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(msg));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
export { hmacHex };

// Constant-time string compare, so a guessed signature can't be found byte by byte from response timing.
export function safeEqual(a, b) {
  a = String(a); b = String(b);
  let diff = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i++) diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  return diff === 0;
}

function orderSecret(env) {
  // Fail closed: without a strong secret no download link can be made or accepted.
  if (!env.ORDER_SECRET || env.ORDER_SECRET.length < 24) throw new Error('ORDER_SECRET missing or shorter than 24 characters');
  return env.ORDER_SECRET;
}

export async function makeToken(env, customerId) {
  return `${customerId}.${(await hmacHex(orderSecret(env), 'lib:' + customerId)).slice(0, 32)}`;
}
export async function readToken(env, token) {
  if (!token) return null;
  const [cus, sig, extra] = String(token).split('.');
  if (extra !== undefined || !/^cus_[A-Za-z0-9_]+$/.test(cus || '') || !/^[0-9a-f]{32}$/.test(sig || '')) return null;
  let good;
  try { good = (await hmacHex(orderSecret(env), 'lib:' + cus)).slice(0, 32); } catch { return null; }
  return safeEqual(good, sig) ? cus : null;
}

// ---- Purchases for one Stripe customer ----
// Every paid PaymentIntent carries metadata.sg_products ("truce,rewardpack").
export async function purchasesFor(env, customerId) {
  const list = await stripe(env, 'GET', 'payment_intents', { customer: customerId, limit: 100, expand: ['data.latest_charge'] });
  const keys = [];
  const pages = [];
  let total = 0;
  for (const pi of list.data) {
    if (pi.status !== 'succeeded') continue;
    const ch = pi.latest_charge;
    if (ch && typeof ch === 'object' && (ch.refunded || ch.disputed)) continue;
    pages.push(pi.metadata?.sg_page);
    total += pi.amount_received || pi.amount || 0;
    for (const k of String(pi.metadata?.sg_products || '').split(',')) {
      if (k && catalog.products[k] && !keys.includes(k)) keys.push(k);
    }
  }
  return { keys, total, pages };
}

export function describe(keys) {
  return keys.map((k) => ({ key: k, name: catalog.products[k].name, files: catalog.products[k].files.map(([label, file]) => ({ label, file })) }));
}

export async function sessionInfo(env, sid) {
  if (!/^cs_(live|test)_[A-Za-z0-9]+$/.test(sid || '')) return null;
  const s = await stripe(env, 'GET', `checkout/sessions/${sid}`, { expand: ['payment_intent'] });
  if (s.payment_status !== 'paid' || !s.customer) return null;
  return s;
}

export const origin = (request, env) => env.SITE_URL || new URL(request.url).origin;
