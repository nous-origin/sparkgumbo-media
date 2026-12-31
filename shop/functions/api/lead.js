// POST /api/lead  {email, first_name, source}
// Backup copy of free-printable / freebie signups. The Kit form post stays as it was; this makes sure
// the lead is saved even if Kit rejects or loses it.
import { json, fail } from '../_lib/util.js';
import { saveLead } from '../_lib/leads.js';

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

export async function onRequestPost({ request, env }) {
  let body;
  try { body = await request.json(); } catch { return fail('Bad request'); }
  const email = String(body.email || '').trim().slice(0, 200);
  if (!EMAIL.test(email)) return fail('Please enter a valid email.');
  const source = String(body.source || 'freebie').replace(/[^a-z0-9_-]/gi, '').slice(0, 40) || 'freebie';
  const saved = await saveLead(env, { kind: 'signup', email, first_name: String(body.first_name || '').trim(), page: source });
  return json({ ok: true, saved });
}
