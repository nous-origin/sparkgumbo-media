// Preview branch only, never merged: says whether the PDF for the new product is in the bucket.
export async function onRequestGet({ env }) {
  const o = env.FILES ? await env.FILES.head('Plants-Cells-and-Energy.pdf') : null;
  return Response.json({ bucket: !!env.FILES, found: !!o, size: o ? o.size : 0 });
}
