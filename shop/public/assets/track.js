/* SparkGumbo visitor funnel tracking (first-party, free).
   Sends small events to /api/ev (Cloudflare D1) and mirrors them to Microsoft Clarity and GA4 when those load.
   Runs on its own: it never touches the checkout code in shop.js, and every step is wrapped so a failure here
   can't stop a page from working. No email, name or IP is sent; the visitor id is a random string. */
(function () {
  try {
    var ls = window.localStorage, ss = window.sessionStorage;
    function get(s, k) { try { return s.getItem(k); } catch (e) { return null; } }
    function put(s, k, v) { try { s.setItem(k, v); } catch (e) {} }
    function rid() { return Math.random().toString(36).slice(2, 10) + Date.now().toString(36); }
    var path = location.pathname.replace(/\.html$/, '').replace(/\/+$/, '') || '/';
    var vid = get(ls, 'sg_vid'); if (!vid) { vid = rid(); put(ls, 'sg_vid', vid); }
    var sess = get(ss, 'sg_sess'), prev = get(ss, 'sg_last');
    var qs = new URLSearchParams(location.search);
    if (!sess) {
      // First page of this visit: remember where the visitor came from for every later event.
      sess = rid(); put(ss, 'sg_sess', sess);
      var ref = '';
      try { ref = document.referrer ? new URL(document.referrer).hostname.replace(/^www\./, '') : ''; } catch (e) {}
      if (/(^|\.)sparkgumbo\.com$|pages\.dev$/.test(ref)) ref = '';
      var src = qs.get('utm_source') || (qs.get('fbclid') ? 'facebook-ad' : '') || ref || 'direct';
      put(ss, 'sg_src', src); put(ss, 'sg_camp', qs.get('utm_campaign') || '');
      put(ss, 'sg_land', path);
    }
    var device = /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent) ? 'mobile' : 'desktop';
    var base = { vid: vid, sess: sess, src: get(ss, 'sg_src'), campaign: get(ss, 'sg_camp'), device: device };

    function send(ev, detail, extra) {
      var d = { ev: ev, path: path, prev: prev, detail: detail == null ? null : String(detail) };
      for (var k in base) d[k] = base[k];
      var body = JSON.stringify(d);
      try {
        if (!(navigator.sendBeacon && navigator.sendBeacon('/api/ev', new Blob([body], { type: 'text/plain' }))))
          fetch('/api/ev', { method: 'POST', body: body, keepalive: true }).catch(function () {});
      } catch (e) {}
      try { if (window.clarity) clarity('event', ev); } catch (e) {}
      try { if (window.gtag && extra && extra.ga) gtag('event', extra.ga, extra.gap || {}); } catch (e) {}
    }
    window.sgTrack = send;

    // Tag the Clarity recording so recordings can be filtered by traffic source and landing page.
    try { if (window.clarity) { clarity('set', 'source', base.src || 'direct'); clarity('set', 'landing', get(ss, 'sg_land') || path); clarity('set', 'device', device); } } catch (e) {}

    var isCheckout = /-checkout$/.test(path);
    send('page_view', isCheckout && qs.get('canceled') ? 'back-from-stripe' : null);
    if (isCheckout) send('checkout_view', qs.get('canceled') ? 'back-from-stripe' : null);
    put(ss, 'sg_last', path);

    // Back from Stripe after paying (first page that sees a new order id). Paid status itself is
    // confirmed server-side in the leads log; this marks the visit so recordings can be matched up.
    var sid = get(ss, 'sg_sid');
    if (sid && !get(ls, 'sg_pr_' + sid)) { put(ls, 'sg_pr_' + sid, '1'); send('purchase_return'); }

    // Sales-page buy buttons: which button (top, middle, bottom) gets the tap.
    document.addEventListener('click', function (e) {
      var a = e.target && e.target.closest && e.target.closest('a[href]');
      if (!a) return;
      var href = a.getAttribute('href') || '';
      if (!/-checkout(\?|#|$)/.test(href) || isCheckout) return;
      var all = [].slice.call(document.querySelectorAll('a[href]')).filter(function (x) { return /-checkout(\?|#|$)/.test(x.getAttribute('href') || ''); });
      var label = 'btn' + (all.indexOf(a) + 1) + 'of' + all.length + '@' + Math.round(100 * (a.getBoundingClientRect().top + scrollY) / Math.max(1, document.documentElement.scrollHeight)) + '%';
      send('cta_click', label, { ga: 'select_item', gap: { item_list_name: path, item_name: label } });
    }, true);

    // Checkout form sent with a name and a valid-looking email (same checks shop.js makes before it moves on).
    document.addEventListener('submit', function (e) {
      var f = e.target;
      if (!f || !f.classList) return;
      if (f.classList.contains('sgco-form')) {
        var ok = f.first_name && f.first_name.value.trim() && f.email && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(f.email.value.trim());
        send('checkout_start', ok ? (f.bump && f.bump.checked ? 'with-bump' : 'no-bump') : 'invalid-form');
      } else if (f.classList.contains('sg-optin')) {
        send('signup_submit');
      }
    }, true);

    // How far down the page people get (sales pages and blog posts), once per mark per page view.
    if (!isCheckout) {
      var marks = [25, 50, 75, 100], hit = {};
      var onScroll = function () {
        var h = document.documentElement.scrollHeight - innerHeight;
        if (h < 200) return;
        var pct = 100 * scrollY / h;
        marks.forEach(function (m) { if (!hit[m] && pct >= m - 2) { hit[m] = 1; send('scroll', m); } });
        if (hit[100]) removeEventListener('scroll', onScroll);
      };
      addEventListener('scroll', onScroll, { passive: true });
    }
  } catch (e) {}
})();
