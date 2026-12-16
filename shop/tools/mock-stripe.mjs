// Tiny fake of the few Stripe endpoints the shop uses, for local end-to-end tests.
// Run: node tools/mock-stripe.mjs  (port 12111), then start the site with STRIPE_API_BASE=http://127.0.0.1:12111
import http from 'node:http';
let n = 0; const id = (p) => `${p}_test_${(++n).toString().padStart(6, '0')}abc`;
const sessions = {}, pis = {};
function parse(body) {
  const out = {};
  for (const [k, v] of new URLSearchParams(body)) {
    const keys = k.replace(/\]/g, '').split('['); let o = out;
    keys.forEach((kk, i) => { if (i === keys.length - 1) o[kk] = v; else o = o[kk] ||= {}; });
  }
  return out;
}
const send = (res, code, obj) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(obj)); };
http.createServer((req, res) => {
  let body = ''; req.on('data', (c) => (body += c)); req.on('end', () => {
    const u = new URL(req.url, 'http://x'); const p = parse(body);
    if (req.method === 'POST' && u.pathname === '/v1/checkout/sessions') {
      const s = { id: id('cs'), created: Math.floor(Date.now() / 1000) - (+process.env.AGE || 0), payment_status: 'unpaid', customer: p.customer || null, customer_email: p.customer_email, metadata: p.metadata || {}, pid: p.payment_intent_data || {}, success_url: p.success_url,
        amount: Object.values(p.line_items || {}).reduce((a, li) => a + Number(li.price_data.unit_amount), 0) };
      s.url = `http://127.0.0.1:12111/pay?cs=${s.id}`; sessions[s.id] = s; return send(res, 200, s);
    }
    if (u.pathname === '/pay') { // the buyer "pays"
      const s = sessions[u.searchParams.get('cs')]; s.payment_status = 'paid'; s.customer ||= id('cus');
      const pi = { id: id('pi'), status: 'succeeded', amount: s.amount, amount_received: s.amount, customer: s.customer, payment_method: 'pm_card_visa', metadata: s.pid.metadata || {}, latest_charge: { refunded: false } };
      pis[pi.id] = pi; s.payment_intent = pi.id; s.customer_details = { email: s.customer_email || 'buyer@example.com' };
      res.writeHead(302, { location: s.success_url.replace('{CHECKOUT_SESSION_ID}', s.id) }); return res.end();
    }
    let m;
    if (req.method === 'GET' && (m = u.pathname.match(/^\/v1\/checkout\/sessions\/(.+)$/))) {
      const s = sessions[m[1]]; if (!s) return send(res, 404, { error: { message: 'No such session' } });
      return send(res, 200, { ...s, payment_intent: pis[s.payment_intent] || null });
    }
    if (req.method === 'POST' && u.pathname === '/v1/payment_intents') {
      if (process.env.DECLINE) return send(res, 402, { error: { code: 'authentication_required', message: 'needs 3DS' } });
      const pi = { id: id('pi'), status: 'succeeded', amount: +p.amount, amount_received: +p.amount, customer: p.customer, metadata: p.metadata || {}, receipt_email: p.receipt_email, latest_charge: { refunded: false } };
      pis[pi.id] = pi; return send(res, 200, pi);
    }
    if (req.method === 'GET' && u.pathname === '/v1/payment_intents') {
      return send(res, 200, { data: Object.values(pis).filter((x) => x.customer === u.searchParams.get('customer')) });
    }
    send(res, 404, { error: { message: 'mock: unhandled ' + req.method + ' ' + u.pathname } });
  });
}).listen(12111, () => console.log('mock stripe on 12111'));
