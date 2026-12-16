/* SparkGumbo self-hosted shop: checkout, one-click add-ons, downloads, purchase tracking. */
(function () {
  var qs = new URLSearchParams(location.search);
  var store = { get: function (k) { try { return sessionStorage.getItem(k); } catch (e) { return null; } }, set: function (k, v) { try { sessionStorage.setItem(k, v); } catch (e) {} } };
  var sid = qs.get('sid') || store.get('sg_sid');
  if (qs.get('sid')) store.set('sg_sid', qs.get('sid'));
  function money(c) { return '$' + (c % 100 ? (c / 100).toFixed(2) : c / 100); }
  function track(ev, data) { try { if (window.fbq) fbq('track', ev, data.fb || {}, data.id ? { eventID: data.id } : undefined); } catch (e) {} try { if (window.gtag) gtag('event', data.ga, data.gap || {}); } catch (e) {} }
  // Sales pages (they link to a checkout page): tell Meta and GA someone viewed the offer.
  if (!/-checkout$/.test(location.pathname) && document.querySelector('a[href$="-checkout"], a[href*="-checkout?"]')) {
    var vc = { content_name: document.title.split('|')[0].trim(), content_type: 'product' };
    track('ViewContent', { fb: vc, ga: 'view_item', gap: { item_name: vc.content_name } });
  }
  // Carry a promo code from a blog link (?code=) through the sales page to its checkout.
  if (qs.get('code') && /^[A-Za-z0-9]{3,40}$/.test(qs.get('code')) && !/-checkout$/.test(location.pathname)) {
    document.querySelectorAll('a[href$="-checkout"]').forEach(function (a) { a.href = a.getAttribute('href') + '?code=' + encodeURIComponent(qs.get('code')); });
  }
  // Live sale (an "auto" promo in catalog.json): show the strip and the sale price on the sales page. The code is applied at checkout.
  document.querySelectorAll('.sg-promo').forEach(function (bar) {
    if (Date.now() > Date.parse(bar.dataset.ends)) return;
    bar.hidden = false;
    var pct = +bar.dataset.pct;
    document.querySelectorAll('.sgp').forEach(function (el) {
      var c = Math.round(parseFloat(el.textContent.replace('$', '')) * 100);
      if (c) el.innerHTML = (/flex/.test(getComputedStyle(el.parentNode).display) ? '&nbsp;' : '') + '<s>' + money(c) + '</s> ' + money(Math.round(c * (100 - pct) / 100));
    });
  });
  function post(url, data) {
    return fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(data) })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { j._status = r.status; return j; }); });
  }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

  /* ---------- checkout ---------- */
  document.querySelectorAll('.sgco-form').forEach(function (f) {
    var base = +f.dataset.base, bump = f.querySelector('input[name=bump]'), total = f.querySelector('[data-total]');
    var err = f.querySelector('.sgco-err'), btn = f.querySelector('.sgco-btn'), card = f.closest('.sgco-card');
    var codeIn = f.querySelector('input[name=code]'), codeMsg = f.querySelector('[data-code-msg]'), promos = {};
    try { promos = codeIn ? JSON.parse(codeIn.dataset.promos) : {}; } catch (e) {}
    function promo() { var c = codeIn && codeIn.value.trim().toUpperCase(), p = c && promos[c]; return p && Date.now() <= Date.parse(p.e) ? p : null; }
    function sum() { var p = promo(), b = p ? Math.round(base * (100 - p.p) / 100) : base; return b + (bump && bump.checked ? +bump.dataset.price : 0); }
    function refresh() {
      total.textContent = money(sum());
      if (codeMsg) { var c = codeIn.value.trim(); codeMsg.textContent = !c ? '' : promo() ? c.toUpperCase() + ' applied: ' + promo().p + '% off the kit.' : 'That code is not valid or has expired.'; }
    }
    if (bump) bump.addEventListener('change', refresh);
    if (codeIn) { codeIn.addEventListener('input', refresh); var pre = qs.get('code') || codeIn.dataset.auto; if (pre) { codeIn.value = pre; if (promo()) refresh(); else codeIn.value = ''; } }
    if (qs.get('canceled')) { err.textContent = 'No charge was made. You can finish your order whenever you are ready.'; err.hidden = false; err.classList.add('soft'); }
    f.addEventListener('submit', function (e) {
      e.preventDefault();
      var email = f.email.value.trim(), first = f.first_name.value.trim();
      err.hidden = true; err.classList.remove('soft');
      if (!first) { err.textContent = 'Please add your first name.'; err.hidden = false; f.first_name.focus(); return; }
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { err.textContent = 'Please check your email address.'; err.hidden = false; f.email.focus(); return; }
      btn.disabled = true; var label = btn.textContent; btn.textContent = 'Opening secure checkout…';
      track('InitiateCheckout', { fb: { value: sum() / 100, currency: 'USD' }, ga: 'begin_checkout', gap: { value: sum() / 100, currency: 'USD' } });
      post('/api/checkout', { page: f.dataset.page, first_name: first, email: email, bump: !!(bump && bump.checked), code: codeIn ? codeIn.value.trim() : '' })
        .then(function (j) {
          if (j.ok && j.url) { location.href = j.url; return; }
          if (j._status >= 500 || j.maintenance) throw new Error('down');
          err.textContent = j.message || 'Something went wrong. Please try again.'; err.hidden = false;
          btn.disabled = false; btn.textContent = label;
        })
        .catch(function () { card.querySelector('.sgco-down').hidden = false; btn.disabled = false; btn.textContent = label; });
    });
  });

  /* ---------- one-click add-ons ---------- */
  document.querySelectorAll('[data-no]').forEach(function (a) { if (sid) a.href = a.getAttribute('href') + '?sid=' + encodeURIComponent(sid); });
  document.querySelectorAll('[data-upsell]').forEach(function (b) {
    var box = b.closest('.sgco-card'), err = box.querySelector('.sgco-err'), no = box.querySelector('[data-no]');
    b.addEventListener('click', function () {
      if (!sid) { location.href = no.href; return; }
      b.disabled = true; var label = b.textContent; b.textContent = 'Adding it to your order…';
      post('/api/upsell', { sid: sid, page: b.dataset.upsell }).then(function (j) {
        if (j.ok && j.next) { location.href = j.next; return; }
        if (j.ok && j.checkout_url) { location.href = j.checkout_url; return; }
        throw j;
      }).catch(function (j) {
        err.textContent = (j && j.message) || 'We could not add that just now. Your first order is safe.'; err.hidden = false;
        b.disabled = false; b.textContent = label;
        if (j && j.next) setTimeout(function () { location.href = j.next; }, 2500);
      });
    });
  });

  /* ---------- downloads (thank-you pages + library) ---------- */
  var panel = document.getElementById('sg-order');
  var links = document.querySelectorAll('a[data-file]');
  if (!panel && !links.length) return;
  // Download token only on the library page (kept in the #fragment, never sent to any server or tracker).
  var token = location.pathname === '/library' ? (new URLSearchParams(location.hash.slice(1)).get('t') || store.get('sg_t')) : null;
  // On pages that already show download buttons, move the panel just below them.
  if (panel && links.length) {
    var box = links[links.length - 1];
    while (box.parentElement && ![].every.call(links, function (a) { return box.contains(a); })) box = box.parentElement;
    box.parentElement.insertBefore(panel, box.nextSibling);
    panel.classList.add('sgord--after');
  }
  var card = panel && panel.querySelector('.sgord-card');
  function show(h) { if (card) card.innerHTML = h; }
  if (!sid && !token) {
    show('<h2>Your downloads</h2><p>Your downloads appear here right after checkout, and your permanent download link is emailed from hello@sparkgumbo.com. Can\'t find it? Email <a href="mailto:hello@sparkgumbo.com">hello@sparkgumbo.com</a> and we\'ll resend it.</p>');
    links.forEach(function (a) { a.addEventListener('click', function (e) { e.preventDefault(); alertBox(); }); });
    return;
  }
  function alertBox() { if (panel) panel.scrollIntoView({ behavior: 'smooth' }); }
  var tries = 0;
  (function load() {
    fetch('/api/order?' + (token ? 't=' + encodeURIComponent(token) : 'sid=' + encodeURIComponent(sid)))
      .then(function (r) { return r.json().then(function (j) { j._status = r.status; return j; }); })
      .then(function (j) {
        if (!j.ok) { if (j._status === 404 && tries++ < 5) return setTimeout(load, 2000); throw j; }
        var dl = function (file) { return '/api/dl?t=' + encodeURIComponent(j.token) + '&f=' + encodeURIComponent(file); };
        links.forEach(function (a) { a.href = dl(a.dataset.file); a.removeAttribute('target'); });
        // Files the page already has buttons for are skipped; the panel lists the rest (bump, add-ons, or everything).
        var shown = {}; links.forEach(function (a) { shown[a.dataset.file] = 1; });
        var rows = '';
        j.items.forEach(function (it) {
          it.files.forEach(function (f) { if (!shown[f.file]) { shown[f.file] = 1; rows += '<li><span>' + esc(f.label) + '</span><a class="sgord-btn" href="' + dl(f.file) + '">Download</a></li>'; } });
        });
        var h = '';
        if (rows) {
          h += '<h2>' + (links.length ? 'Also in your order' : (j.first_name ? 'Thank you, ' + esc(j.first_name) + '!' : 'Your downloads')) + '</h2>';
          h += (links.length ? '' : '<p>Tap a button to download. Print on regular letter paper.</p>') + '<ul class="sgord-list">' + rows + '</ul>';
        }
        h += '<p class="sgord-keep">Your permanent downloads page: <a href="/library#t=' + encodeURIComponent(j.token) + '">bookmark this link</a>.' + (j.emailed ? ' We also emailed it to you.' : '') + '</p>';
        show(h);
        // Purchase fires once per Stripe session, only for paid live-mode orders (never test buys or reloads).
        if (sid && !token && j.purchase && j.purchase.live) {
          var k = 'sg_p_' + sid, v = j.purchase.value;
          try { if (!localStorage.getItem(k)) { localStorage.setItem(k, '1'); track('Purchase', { id: sid, fb: { value: v, currency: 'USD' }, ga: 'purchase', gap: { transaction_id: sid, value: v, currency: 'USD' } }); } } catch (e) {}
        }
      })
      .catch(function (j) {
        show('<h2>Your downloads</h2><p>' + esc((j && j.message) || 'We could not load your downloads right now.') + ' Your purchase went through. Refresh this page in a minute, or email <a href="mailto:hello@sparkgumbo.com">hello@sparkgumbo.com</a> and we will send your files.</p>');
      });
  })();
})();
