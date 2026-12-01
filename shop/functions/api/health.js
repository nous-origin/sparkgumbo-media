// GET /api/health  Quick check used by the status note on checkout pages and by uptime monitors.
import { json } from '../_lib/util.js';
export function onRequestGet({ env }) {
  return json({ ok: true, checkout: env.MAINTENANCE_CHECKOUT === 'on' ? 'maintenance' : (env.STRIPE_SECRET_KEY ? 'ready' : 'not-configured'), files: !!env.FILES, email: !!env.RESEND_API_KEY });
}
