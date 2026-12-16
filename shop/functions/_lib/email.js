// Delivery email (Resend) + buyer tagging in Kit. Both are optional: if a key is missing we skip it,
// because the thank-you page already shows the downloads and the buyer can always use their library link.
export async function sendDelivery(env, { to, first, items, library, eventId }) {
  if (!env.RESEND_API_KEY || !to) return 'skipped';
  const hi = first ? `Hi ${escapeHtml(first)},` : 'Hi there,';
  const list = items.map((i) => `<li style="margin:0 0 6px"><b>${escapeHtml(i.name)}</b></li>`).join('');
  const subject = items.length === 1 ? `Your ${items[0].name} is here` : 'Your SparkGumbo downloads are here';
  const html = `<div style="font:16px/1.6 -apple-system,Segoe UI,Roboto,Arial,sans-serif;color:#1F2A44;max-width:560px">
<p>${hi}</p><p>Thank you for your order. Here is what you got:</p><ul>${list}</ul>
<p><a href="${library}" style="display:inline-block;background:#3454D1;color:#fff;padding:12px 22px;border-radius:999px;text-decoration:none;font-weight:700">Open your downloads</a></p>
<p>This link is yours to keep. Save this email so you can download your files again any time.</p>
<p>Questions or trouble printing? Just reply to this email.</p><p>G. Madison<br>SparkGumbo</p></div>`;
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, 'content-type': 'application/json', ...(eventId ? { 'idempotency-key': eventId } : {}) },
    body: JSON.stringify({ from: env.EMAIL_FROM || 'SparkGumbo <hello@sparkgumbo.com>', reply_to: 'hello@sparkgumbo.com', to: [to], subject, html }),
  });
  if (!res.ok) throw new Error(`Resend ${res.status}: ${await res.text()}`);
  return 'sent';
}

// Kit v4 API: create/update the subscriber, then add tags (buyer tag + one per product if configured).
export async function tagInKit(env, { email, first, keys }) {
  if (!env.KIT_API_KEY || !email) return 'skipped';
  const h = { 'x-kit-api-key': env.KIT_API_KEY, 'content-type': 'application/json' };
  await fetch('https://api.kit.com/v4/subscribers', { method: 'POST', headers: h, body: JSON.stringify({ email_address: email, first_name: first || undefined }) });
  let map = {};
  try { map = JSON.parse(env.KIT_PRODUCT_TAGS || '{}'); } catch {}
  const tags = [env.KIT_BUYER_TAG_ID, ...keys.map((k) => map[k])].filter(Boolean);
  for (const id of tags) {
    await fetch(`https://api.kit.com/v4/tags/${id}/subscribers`, { method: 'POST', headers: h, body: JSON.stringify({ email_address: email }) });
  }
  return 'tagged';
}

export function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
