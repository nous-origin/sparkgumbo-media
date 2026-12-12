// GET /api/indexnow  Tells Bing (IndexNow; Bing shares it with Yandex, Seznam and Naver) about every URL in our sitemap, so new
// and changed pages get crawled within days instead of weeks. Safe to call any time: it only submits our own
// public URLs. Bing also feeds DuckDuckGo, Yahoo and Copilot. Run it after publishing new pages or blog posts.
// The key is public by design: IndexNow checks it at https://www.sparkgumbo.com/<key>.txt
const KEY = '9ad71d0ae034b8d64f4375007741296f';
// api.indexnow.org answered 429 to Cloudflare's shared IPs on Dec 12, so this posts to Bing's own endpoint.
const HOST = 'www.sparkgumbo.com';

export async function onRequestGet({ request }) {
  const site = 'https://' + HOST;
  const xml = await (await fetch(site + '/sitemap.xml', { cf: { cacheTtl: 0 } })).text();
  const urlList = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]).filter((u) => u.startsWith(site)).slice(0, 10000);
  const only = new URL(request.url).searchParams.get('url');
  const list = only ? urlList.filter((u) => u === only) : urlList;
  if (!list.length) return Response.json({ ok: false, error: 'no matching sitemap URLs' }, { status: 400 });
  const r = await fetch('https://www.bing.com/indexnow', {
    method: 'POST',
    headers: { 'content-type': 'application/json; charset=utf-8' },
    body: JSON.stringify({ host: HOST, key: KEY, keyLocation: site + '/' + KEY + '.txt', urlList: list }),
  });
  return Response.json({ ok: r.status === 200 || r.status === 202, indexnow_status: r.status, submitted: list.length, body: (await r.text()).slice(0, 300) });
}
