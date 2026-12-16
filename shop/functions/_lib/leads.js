// Saved leads: one row per checkout start, paid order and free signup, in Cloudflare D1 (binding LEADS).
// Never throws and never blocks checkout or delivery: if the database is missing or down, we just log it.
export async function saveLead(env, row) {
  if (!env.LEADS) return 'skipped';
  try {
    await env.LEADS.prepare(
      `INSERT INTO leads (kind, email, first_name, page, products, amount_cents, livemode, ref)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)
       ON CONFLICT(kind, ref) DO NOTHING`
    ).bind(
      String(row.kind).slice(0, 40),
      String(row.email || '').trim().toLowerCase().slice(0, 200),
      row.first_name ? String(row.first_name).slice(0, 80) : null,
      row.page ? String(row.page).slice(0, 80) : null,
      row.products ? String(row.products).slice(0, 200) : null,
      Number.isFinite(row.amount_cents) ? row.amount_cents : null,
      row.livemode === undefined ? null : (row.livemode ? 1 : 0),
      row.ref ? String(row.ref).slice(0, 120) : null,
    ).run();
    return 'saved';
  } catch (e) {
    console.error('lead save failed', e.message);
    return 'error';
  }
}
