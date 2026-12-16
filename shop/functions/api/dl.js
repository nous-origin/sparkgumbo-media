// GET /api/dl?t=<library token>&f=<file key>   Streams a purchased file from R2.
import { catalog, fail, readToken, purchasesFor } from '../_lib/util.js';

export async function onRequestGet({ request, env }) {
  const q = new URL(request.url).searchParams;
  const file = q.get('f') || '';
  const customer = await readToken(env, q.get('t'));
  if (!customer) return fail('This download link is not valid.', 403);
  let keys;
  try { ({ keys } = await purchasesFor(env, customer)); } catch { return fail('Downloads are busy, try again in a minute.', 502); }
  const allowed = keys.some((k) => catalog.products[k].files.some(([, f]) => f === file));
  if (!allowed) return fail('That file is not part of this order.', 403);

  if (env.FILES) {
    const obj = await env.FILES.get(file);
    if (obj) {
      return new Response(obj.body, {
        headers: {
          'content-type': file.endsWith('.zip') ? 'application/zip' : 'application/pdf',
          'content-disposition': `attachment; filename="${file}"`,
          'cache-control': 'private, no-store',
        },
      });
    }
  }
  if (env.FILE_FALLBACK_BASE) return Response.redirect(env.FILE_FALLBACK_BASE + encodeURIComponent(file), 302);
  return fail('File is missing on our side. Email hello@sparkgumbo.com and we will send it right away.', 404);
}
