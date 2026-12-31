// GET /api/health  Quick check used by the status note on checkout pages and by uptime monitors.
// Shows only whether settings exist (never their values), so setup problems are easy to spot.
import { json, stripe } from '../_lib/util.js';

const EXPECTED = ['STRIPE_SECRET_KEY', 'STRIPE_WEBHOOK_SECRET', 'ORDER_SECRET', 'SITE_URL', 'RESEND_API_KEY', 'KIT_API_KEY', 'MAINTENANCE_CHECKOUT'];

export async function onRequestGet({ env }) {
  const key = typeof env.STRIPE_SECRET_KEY === 'string' ? env.STRIPE_SECRET_KEY.trim() : '';
  const settings = {};
  for (const name of EXPECTED) settings[name] = typeof env[name] === 'string' && env[name].trim() !== '';
  // Names (not values) of other settings that look like ours, to catch typos such as a trailing space.
  const lookalikes = Object.keys(env).filter((n) => !EXPECTED.includes(n) && /stripe|order|secret|resend|kit|site/i.test(n));
  return json({
    ok: true,
    checkout: env.MAINTENANCE_CHECKOUT === 'on' ? 'maintenance' : (key ? 'ready' : 'not-configured'),
    stripe_mode: key.startsWith('sk_live_') || key.startsWith('rk_live_') ? 'live' : (key ? 'test' : 'none'),
    files: !!env.FILES,
    leads: !!env.LEADS,
    email: !!env.RESEND_API_KEY,
    settings,
    lookalikes,
    order_secret: !env.ORDER_SECRET ? 'missing' : (env.ORDER_SECRET.length < 24 ? 'too-short' : 'ok'),
    stripe_connection: key ? await stripe(env, 'GET', 'checkout/sessions', { limit: 1 }).then(() => 'ok', (e) => 'error: ' + e.message) : 'no-key',
    version: 6,
  });
}
