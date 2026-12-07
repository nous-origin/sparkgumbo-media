"""Build the self-hosted sparkgumbo.com site into shop/public/.

    python3 build.py            # build everything
    python3 build.py --no-git   # skip pulling images out of git history (uses what is already in public/m)

Pages come from src/blocks (the raw HTML blocks that ran on Systeme) and are wrapped in a plain
HTML document with the shared head (GA4 + Meta pixel), plus the self-hosted checkout, one-click
upsell and download pieces from src/shop.js and src/shop.css.
"""
import datetime
import hashlib, html, json, re, shutil, subprocess, sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent / 'tools'))
import fonts

ROOT = Path(__file__).resolve().parent
REPO = ROOT.parent
B = ROOT / 'src' / 'blocks'
OUT = ROOT / 'public'
CAT = json.loads((ROOT / 'catalog.json').read_text())
P = CAT['products']
USE_GIT = '--no-git' not in sys.argv
GA4 = 'G-WXKJKC309G'
PIXEL = '2236655963875745'
SITE = 'https://www.sparkgumbo.com'

report = {'media': 0, 'missing_media': set(), 'systeme_cdn': set()}


def block(name):
    return (B / name).read_text()


def money(cents):
    return f'${cents // 100}' if cents % 100 == 0 else f'${cents / 100:.2f}'


# ---------------------------------------------------------------- media
MEDIA_RE = re.compile(r'https://(?:cdn\.jsdelivr\.net/gh/nous-origin/sparkgumbo-media@([0-9a-zA-Z._/-]+?)/|raw\.githubusercontent\.com/nous-origin/sparkgumbo-media/([0-9a-f]{7,40})/)([^"\'\s)&<>]+)')
LOCAL_CDN = {  # Systeme file CDN images we have local copies of
    '6afa8291c06c44.36720096_truce-kit-hero.jpg': 'src/media/truce-kit-hero.jpg',
    '6afa8291b02756.18027670_truce-kit-pages.jpg': 'src/media/truce-kit-pages.jpg',
    '6afd5ba0558b12.41402459_Earn-Menu-Free-Printable.pdf': 'src/media/Earn-Menu-Free-Printable.pdf',
    '6afde4d183cd64.19385702_blog-truce-kit.jpg': 'src/media/blog-truce-kit.jpg',
    '6afde4d1885b60.40413096_blog-truce-earn-menu.jpg': 'src/media/blog-truce-earn-menu.jpg',
    '6afde4d18f35c6.30125009_blog-truce-tracker.jpg': 'src/media/blog-truce-tracker.jpg',
    '6afde4e30a1f91.07924646_blog-screen-time-plan.jpg': 'src/media/blog-screen-time-plan.jpg',
    '6afde4e4ad7f81.94761324_blog-reward-pack.jpg': 'src/media/blog-reward-pack.jpg',
}
PAID_FILES = {f for p in P.values() for _, f in p['files']}
CDN_RE = re.compile(r'https://d1yei2z3i6k35z\.cloudfront\.net/19739689/([^"\'\s)&<>]+)')


def media(m):
    ref = m.group(1) or m.group(2)
    path = m.group(3)
    short = ref[:10].replace('/', '_')
    dest = OUT / 'm' / short / path
    url = f'/m/{short}/{path}'
    if dest.exists():
        return url
    if not USE_GIT:
        report['missing_media'].add(m.group(0))
        return m.group(0)
    try:
        data = subprocess.run(['git', '-C', str(REPO), 'show', f'{ref}:{path}'], capture_output=True, check=True).stdout
    except subprocess.CalledProcessError:
        report['missing_media'].add(m.group(0))
        return m.group(0)  # keep the CDN url, it still works
    dest.parent.mkdir(parents=True, exist_ok=True)
    dest.write_bytes(data)
    report['media'] += 1
    return url


def cdn(m):
    name = m.group(1)
    if name in LOCAL_CDN:
        dest = OUT / 'm' / 'cdn' / name.split('_', 1)[1]
        dest.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(ROOT / LOCAL_CDN[name], dest)
        return '/m/cdn/' + dest.name
    report['systeme_cdn'].add(name)
    return m.group(0)


FILE_HREF = re.compile(r'href="https://d1yei2z3i6k35z\.cloudfront\.net/19739689/[0-9a-f]+\.[0-9]+_([A-Za-z0-9-]+\.(?:pdf|zip))(?:&quot;)?"')


def localize(s):
    # Download buttons that pointed at Systeme files become secure, per-buyer download links.
    s = FILE_HREF.sub(lambda m: f'href="#download" data-file="{m.group(1)}"' if m.group(1) in PAID_FILES else m.group(0), s)
    s = MEDIA_RE.sub(media, s)
    s = CDN_RE.sub(cdn, s)
    return s


# ---------------------------------------------------------------- page shell
# Runs before any tracker: moves order ids and download tokens out of the address bar into this tab's
# sessionStorage, so they are never sent to Google or Meta as part of the page URL.
CLEAN_URL = ("<script>(function(){try{var u=new URL(location.href),q=u.searchParams,h=new URLSearchParams(u.hash.slice(1)),c=0;"
             "if(q.get('sid')){sessionStorage.setItem('sg_sid',q.get('sid'));q.delete('sid');c=1}"
             "var t=q.get('t')||h.get('t');if(t){sessionStorage.setItem('sg_t',t);q.delete('t');c=1}"
             "if(c)history.replaceState(null,'',u.pathname+(q.toString()?'?'+q:'')+(t&&u.pathname=='/library'?'#t='+encodeURIComponent(t):''))}catch(e){}})();</script>")
NO_TRACK = {'library'}


# Changes whenever shop.js or shop.css changes, so browsers never keep an old copy after a deploy.
ASSET_V = hashlib.sha1(b''.join((Path(__file__).parent / 'src' / f).read_bytes() for f in ('shop.js', 'shop.css'))).hexdigest()[:10]


GSC_FILE = ROOT / 'src' / 'google-site-verification.txt'  # Search Console HTML-tag token (content= value)
GSC_TOKEN = GSC_FILE.read_text().strip() if GSC_FILE.exists() else ''
GSC = f'<meta name="google-site-verification" content="{GSC_TOKEN}">' if GSC_TOKEN else ''


def head(title, desc='', noindex=False, path='', image='', extra=''):
    canon = SITE + ('/' + path if path else '/')
    track = path not in NO_TRACK
    return f'''<!doctype html>
<html lang="en"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>{html.escape(title)}</title>
{f'<meta name="description" content="{html.escape(desc)}">' if desc else ''}
{'<meta name="robots" content="noindex">' if noindex else f'<link rel="canonical" href="{canon}">'}
<meta property="og:title" content="{html.escape(title)}"><meta property="og:site_name" content="SparkGumbo"><meta property="og:type" content="{'article' if path.startswith('blog/') else 'website'}">{'' if noindex else f'<meta property="og:url" content="{canon}">'}
{extra}
{f'<meta property="og:description" content="{html.escape(desc)}">' if desc else ''}{f'<meta property="og:image" content="{html.escape(image)}"><meta name="twitter:card" content="summary_large_image">' if image else ''}
<link rel="icon" href="/favicon.ico" sizes="any"><link rel="icon" type="image/png" sizes="192x192" href="/favicon-192.png">
<link rel="stylesheet" href="/assets/shop.css?v={ASSET_V}">
{CLEAN_URL}{GSC}
{'' if not track else f'''<script async src="https://www.googletagmanager.com/gtag/js?id={GA4}"></script>
<script>window.dataLayer=window.dataLayer||[];function gtag(){{dataLayer.push(arguments);}}gtag('js',new Date());gtag('config','{GA4}');</script>
<script>!function(f,b,e,v,n,t,s){{if(f.fbq)return;n=f.fbq=function(){{n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments)}};if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}}(window,document,'script','https://connect.facebook.net/en_US/fbevents.js');fbq('init','{PIXEL}');fbq('track','PageView');</script>'''}
<script src="/assets/shop.js?v={ASSET_V}" defer></script>
</head><body>
'''


TAIL = '\n</body></html>\n'


# ---------------------------------------------------------------- page speed (sales pages, home, blog)
# Checkout, upsell, thank-you and library pages are left exactly as they were (stage 1 rule: no checkout changes
# without a new test purchase). Everything here changes how fast a page loads, not how it looks.
def is_funnel(path, body):
    return ('checkout' in path or path.endswith('thanks') or path in ('library', 'truce-upgrade', 'truce-teen-offer', 'allowance-add-homeschool')
            or 'sgco-form' in body or 'data-upsell' in body)


# Trackers start after the page has finished loading (or on the first tap/scroll), so they don't compete with the
# first screen on a slow phone connection. fbq/gtag calls made before then are queued and sent once they load.
LATE_TRACK = ("<script>(function(){var d=0;function go(){if(d)return;d=1;"
              "var g=document.createElement('script');g.async=1;g.src='https://www.googletagmanager.com/gtag/js?id=" + GA4 + "';document.head.appendChild(g);"
              "var f=document.createElement('script');f.async=1;f.src='https://connect.facebook.net/en_US/fbevents.js';document.head.appendChild(f)}"
              "addEventListener('load',function(){setTimeout(go,0)});['pointerdown','scroll','keydown'].forEach(function(e){addEventListener(e,go,{once:true,passive:true})})})();</script>")
DATA_IMG = re.compile(r'data:image/(png|jpeg|gif|webp|svg\+xml);base64,([A-Za-z0-9+/=]{1500,})')


def _size(src):
    from PIL import Image
    return Image.open(OUT / src.lstrip('/')).size


def smaller(src, width):
    """A copy of a big local JPEG scaled down to `width` pixels (made once, next to the original)."""
    from PIL import Image
    f = OUT / src.lstrip('/')
    if f.suffix.lower() not in ('.jpg', '.jpeg') or not f.exists():
        return None
    im = Image.open(f)
    if im.size[0] <= width * 1.15:
        return None
    out = f.with_name(f'{f.stem}-w{width}.jpg')
    if not out.exists():
        im.convert('RGB').resize((width, round(im.size[1] * width / im.size[0])), Image.LANCZOS).save(out, quality=82, optimize=True, progressive=True)
    return src.rsplit('/', 1)[0] + '/' + out.name


def speed(doc, body, path):
    # 1. Fonts: self-hosted copies instead of a render-blocking Google Fonts stylesheet halfway down the page.
    faces, pre = [], []
    for url in dict.fromkeys(fonts.LINK_RE.findall(doc)):
        css, latin = fonts.face_css(url)
        faces.append(css)
        pre += [f for f in latin if f not in pre]
    doc = fonts.LINK_RE.sub('', doc)
    hints = ''.join(f'<link rel="preload" href="{f}" as="font" type="font/woff2" crossorigin>' for f in pre[:3])
    if faces:
        hints += '<style>' + ''.join(faces) + '</style>'
    # 2. The first big picture on the page (what Google times as "Largest Contentful Paint") gets top priority.
    hero = re.search(r'<video[^>]*\bautoplay[^>]*\bposter="(/m/[^"]+)"', doc) or re.search(r'<img(?![^>]*loading="lazy")[^>]*\bsrc="(/m/[^"]+\.(?:jpe?g|png|webp))"', doc)
    if hero:
        src, tag = hero.group(1), hero.group(0)
        small = smaller(src, 800)
        if tag.startswith('<img'):
            new = tag.replace('<img', '<img fetchpriority="high"', 1) if 'fetchpriority' not in tag else tag
            if small:
                w = _size(src)[0]
                new = new.replace(f'src="{src}"', f'src="{src}" srcset="{small} 800w, {src} {w}w" sizes="(max-width:700px) 100vw, 540px"', 1)
                hints = f'<link rel="preload" as="image" imagesrcset="{small} 800w, {src} {w}w" imagesizes="(max-width:700px) 100vw, 540px" fetchpriority="high">' + hints
            else:
                hints = f'<link rel="preload" href="{src}" as="image" fetchpriority="high">' + hints
            doc = doc.replace(tag, new, 1)
        else:  # video poster: phones and laptops show it at 400-550px wide
            if small:
                doc = doc.replace(tag, tag.replace(f'poster="{src}"', f'poster="{small}"'), 1)
                src = small
            hints = f'<link rel="preload" href="{src}" as="image" fetchpriority="high">' + hints
    # 3. An autoplaying hero video waits until the page has loaded (its poster frame shows until then, as before).
    def vid(m):
        v = m.group(0)
        if 'autoplay' not in v:  # click-to-play videos further down: their cover picture loads after the page
            return v.replace(' poster="', ' data-late-poster="', 1)
        v = v.replace('preload="auto"', 'preload="none"').replace('<source src=', '<source data-late-src=')
        return v
    doc2 = re.sub(r'<video\b.*?</video>', vid, doc, flags=re.S)
    if doc2 != doc:
        doc = doc2.replace(TAIL, "<script>addEventListener('load',function(){document.querySelectorAll('video[data-late-poster]').forEach(function(v){v.poster=v.dataset.latePoster});document.querySelectorAll('source[data-late-src]').forEach(function(s){s.src=s.dataset.lateSrc;var v=s.parentNode;v.load();var p=v.play();p&&p.catch(function(){})})})</script>" + TAIL)
    # 4. Big inline pictures repeated in the HTML become small cached files.
    def img(m):
        data = __import__('base64').b64decode(m.group(2))
        ext = {'jpeg': 'jpg', 'svg+xml': 'svg'}.get(m.group(1), m.group(1))
        name = hashlib.sha1(data).hexdigest()[:12] + '.' + ext
        f = OUT / 'm' / 'inline' / name
        if not f.exists():
            f.parent.mkdir(parents=True, exist_ok=True)
            f.write_bytes(data)
        return '/m/inline/' + name
    doc = DATA_IMG.sub(img, doc)
    # 5a. Local pictures with no size given get their shape (aspect-ratio), so text below doesn't jump when they arrive.
    def shape(m):
        tag = m.group(0)
        if re.search(r'\swidth="', tag) or re.search(r'style="[^"]*(?<![-\w])(height|aspect-ratio)\s*:', tag):
            return tag
        f = OUT / m.group(1).lstrip('/')
        if not f.exists() or f.suffix.lower() not in ('.png', '.jpg', '.jpeg', '.webp', '.gif'):
            return tag
        from PIL import Image
        w, h = Image.open(f).size
        ar = f'aspect-ratio: {w} / {h};'
        if 'style="' in tag:
            return tag.replace('style="', f'style="{ar} ', 1)
        return tag.replace('<img', f'<img style="{ar}"', 1)
    doc = re.sub(r'<img\b[^>]*\bsrc="(/m/[^"]+)"[^>]*>', shape, doc)
    # 5. Trackers after load.
    if f'gtag/js?id={GA4}"></script>' in doc:
        doc = doc.replace(f'<script async src="https://www.googletagmanager.com/gtag/js?id={GA4}"></script>\n', '')
        doc = doc.replace("t=b.createElement(e);t.async=!0;t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)", "")
        hints += LATE_TRACK
    return doc.replace('</head>', hints + '\n</head>', 1)


# The "See it in 15 seconds" video and the parent quotes on /truce used to be added by script after the page showed,
# which pushed the rest of the page down on phones (a layout jump Google counts against the page). They are now in
# the HTML from the start, in the same place; the scripts only add them if they're missing.
def _h(name):
    return re.search(r"var H='((?:[^'\\]|\\.)*)';", block(name)).group(1)


def truce_prerendered():
    b = block('truce.html')
    i = b.index('</section>', b.index('data-screen-label="Hero"')) + len('</section>')
    extra = f'<section id="sg-vid" class="sg-vid">{_h("truce-video.html")}</section><section id="sg-tm" class="sg-tm">{_h("truce-testimonials.html")}</section>'
    return b[:i] + extra + b[i:]


def truce_video_script():
    v = block('truce-video.html')
    old = ("if(document.getElementById('sg-vid'))return true;var s=document.querySelector('.tr-root section');if(!s)return false;"
           "var sec=document.createElement('section');sec.id='sg-vid';sec.className='sg-vid';sec.innerHTML=H;s.parentNode.insertBefore(sec,s.nextSibling);")
    new = ("var sec=document.getElementById('sg-vid');if(!sec){var s=document.querySelector('.tr-root section');if(!s)return false;"
           "sec=document.createElement('section');sec.id='sg-vid';sec.className='sg-vid';sec.innerHTML=H;s.parentNode.insertBefore(sec,s.nextSibling);}")
    assert old in v
    v = v.replace(old, new).replace('return true;}var n=0,t=setInterval(', 'return true;}if(go())return;var n=0,t=setInterval(')
    return v


def write(path, title, body, desc='', noindex=False, image='', extra=''):
    body = localize(body)
    doc = head(title, desc, noindex, path, image, extra) + '<div class="sg-blk">' + body + '</div>' + TAIL
    if not is_funnel(path, body):
        doc = speed(doc, body, path)
    f = OUT / (path + '.html' if path else 'index.html')
    f.parent.mkdir(parents=True, exist_ok=True)
    f.write_text(doc)
    pages.append(path)


pages = []

# ---------------------------------------------------------------- shop widgets
BUMP_TEXT = {
    'rewardpack': 'Printable play money, prize tickets, birthday and holiday money rules, and a sibling fairness sheet. Kids under 12 love having something to hold.',
}


def checkout_widget(page):
    c = CAT['checkouts'][page]
    prod = P[c['product']]
    theme = c.get('theme', 'sg')
    bump = ''
    if c.get('bump'):
        bp = P[c['bump']]
        bump = f'''<label class="sgco-bump"><input type="checkbox" name="bump" data-price="{bp['price']}"><span><b>Yes, add the {html.escape(bp['name'])} for {money(bp['price'])}</b><small>{html.escape(BUMP_TEXT.get(c['bump'], ''))}</small></span></label>'''
    return f'''
<section class="sgco sgco--{theme}" id="sg-checkout"><div class="sgco-card">
<h2>Checkout</h2>
<div class="sgco-line"><span>{html.escape(prod['name'])}<small>Printable · instant download</small></span><b>{money(prod['price'])}</b></div>
<form class="sgco-form" data-page="{page}" data-base="{prod['price']}" novalidate>
<label class="sgco-f"><span>First name</span><input name="first_name" autocomplete="given-name" required maxlength="80"></label>
<label class="sgco-f"><span>Email</span><input name="email" type="email" autocomplete="email" required maxlength="200"><small>Your download link goes here, too.</small></label>
{bump}
<div class="sgco-total"><span>Total</span><b data-total>{money(prod['price'])}</b></div>
<button type="submit" class="sgco-btn">Continue to secure payment</button>
<p class="sgco-err" role="alert" hidden></p>
</form>
<div class="sgco-down" hidden><b>Checkout is taking a short break.</b> Your card has not been charged. Email <a href="mailto:hello@sparkgumbo.com?subject={html.escape(prod['name'])}">hello@sparkgumbo.com</a> and we will send you a secure payment link right away, or try again in a few minutes.</div>
<ul class="sgco-trust"><li><b>Secure checkout.</b> Card, Apple Pay, Google Pay and more through Stripe. We never see your card number.</li><li><b>30-day money-back guarantee.</b> If it isn't right for your family, email us for a full refund.</li><li><b>Instant download.</b> One-time payment, no subscription.</li></ul>
<p class="sgco-co">SparkGumbo LLC · New Orleans, LA · <a href="/refund-policy">Refunds</a> · <a href="/privacy-policy">Privacy</a> · <a href="/terms">Terms</a></p>
</div></section>
'''


def upsell_widget(page):
    u = CAT['upsells'][page]
    prod = P[u['product']]
    theme = 'sg' if page.startswith('allowance') else 'truce'
    return f'''
<section class="sgco sgco--{theme} sgup" id="sg-upsell"><div class="sgco-card">
<button type="button" class="sgco-btn" data-upsell="{page}">Yes, add it to my order for {money(prod['price'])}</button>
<p class="sgup-note">One click. We charge the card you just used, and the download link shows on the next page.</p>
<a class="sgup-no" href="{u['no']}" data-no>No thanks, I'll skip this</a>
<p class="sgco-err" role="alert" hidden></p>
</div></section>
'''


ORDER_PANEL = '''
<section class="sgord" id="sg-order" aria-live="polite"><div class="sgord-card">
<p class="sgord-wait">Loading your downloads…</p>
</div></section>
'''


# Systeme-era lines that sent buyers to email for add-on files. Add-ons now show right on the page.
THANKS_COPY = [
    ('Added the Reward Pack, Screen Time Plan or Teen Money Module? Those downloads are in your email.',
     'Added the Reward Pack, Screen Time Plan or Teen Money Module? Their downloads are right below.'),
    ('If you added Homeschool Money Skills, its download link is in your email.',
     'If you added Homeschool Money Skills, its download is right below.'),
    ('Lost your files later? Use the link in your receipt email to download them again.',
     'Lost your files later? Bookmark your permanent downloads link below.'),
]


def thanks(body, theme='sg'):
    for a, b in THANKS_COPY:
        body = body.replace(a, b)
    # Order panel goes right after the first header if there is one, otherwise at the top.
    i = body.find('</header>')
    panel = ORDER_PANEL.replace('class="sgord"', f'class="sgord sgord--{theme}"')
    if i != -1:
        return body[:i + 9] + panel + body[i + 9:]
    return panel + body


# Plain product summary for checkout pages that had no custom block on Systeme.
def summary(title, line, img=None):
    im = f'<img src="{img}" alt="">' if img else ''
    return f'<section class="sgsum"><div class="sgsum-c">{im}<div><h1>{html.escape(title)}</h1><p>{html.escape(line)}</p></div></div></section>'


# ---------------------------------------------------------------- frame for simple pages (blog, library, 404, app)
about = block('about.html')
FRAME_TOP = about[:about.index('<main class="wrap">')] + '<main class="wrap">'
FRAME_END = about[about.index('</main>'):]
FIX = block('header-fix.html')


def framed(path, title, inner, desc='', noindex=False, image='', tail='', extra=''):
    write(path, title, FRAME_TOP + inner + FRAME_END + FIX + tail, desc, noindex, image, extra)


def unsplash(pid, w):
    # Free photos from Unsplash (Unsplash License: free for commercial use), served from Unsplash's image CDN
    return f'https://images.unsplash.com/{pid}?w={w}&q=70&auto=format&fit=crop&ar=16:9'


BLOG_OPTIN = ('<aside class="sgpost-optin optin" data-src="blog-{slug}"><h2>Get a free printable</h2>'
              '<p>The Earn Menu from our TRUCE kit: list the jobs your kids can do and what each one is worth. Fill it in on screen or print it.</p>'
              '<form class="sg-optin" novalidate><label class="sr" for="em-blog-{slug}">Email</label><div class="row">'
              '<input type="text" name="first_name" placeholder="First name (optional)" autocomplete="given-name">'
              '<input id="em-blog-{slug}" type="email" name="email_address" placeholder="Your email" required autocomplete="email">'
              '<button type="submit">Send me the Earn Menu</button></div>'
              '<p class="fine">You\'ll also get occasional emails from SparkGumbo with new printables and ideas. Unsubscribe any time. See our <a href="/privacy-policy">privacy policy</a>.</p>'
              '<p class="err" hidden>Please enter a valid email address.</p></form>'
              '<div class="done" hidden><p><b>Thanks! Your printable is ready.</b></p>'
              '<a class="btn" href="https://d1yei2z3i6k35z.cloudfront.net/19739689/6afd5ba0558b12.41402459_Earn-Menu-Free-Printable.pdf" target="_blank" rel="noopener">Download the Earn Menu (PDF)</a>'
              '<p class="fine">We\'ll email you new printables now and then.</p></div></aside>')


def mid_optin(body, slug):
    # Second sign-up box partway through the post (before the 3rd section heading), so readers see the offer without scrolling to the end
    idx, pos = 0, -1
    for _ in range(3):
        pos = body.find('<h2', idx)
        if pos < 0:
            return body
        idx = pos + 3
    box = BLOG_OPTIN.format(slug=slug + '-mid').replace('sgpost-optin optin', 'sgpost-optin sgpost-optin-mid optin', 1).replace('<h2>Get a free printable</h2>', '<p class="t">Get a free printable</p>', 1)
    return body[:pos] + box + body[pos:]


# ================================================================ build
def build():
    if OUT.exists():
        for p in OUT.iterdir():
            if p.name != 'm':
                shutil.rmtree(p) if p.is_dir() else p.unlink()
    OUT.mkdir(exist_ok=True)
    (OUT / 'assets').mkdir(exist_ok=True)
    for f in ('shop.js', 'shop.css'):
        shutil.copyfile(ROOT / 'src' / f, OUT / 'assets' / f)
    for f in ('favicon.ico', 'favicon-192.png', 'favicon-32.png', 'logo-header.svg'):
        shutil.copyfile(REPO / 'brand' / f, OUT / f)
    for f in ('_redirects', '_headers', 'robots.txt'):
        shutil.copyfile(ROOT / 'src' / f, OUT / f)
    (ROOT / 'functions' / '_lib' / 'catalog.json').write_text(json.dumps(CAT, indent=1))

    hdr = block('funnel-header.html').replace('https://cdn.jsdelivr.net/gh/nous-origin/sparkgumbo-media@85f4365/brand/logo-header.svg', '/logo-header.svg')
    optin = block('optin-footer.html')

    # --- site pages
    write('', 'SparkGumbo | Printable systems for calmer family days', block('home.html') + FIX + optin,
          'Printable family systems for game money, allowance, chores, routines and homeschool. Instant download from a homeschooling parent in New Orleans.')
    write('about', 'About SparkGumbo', block('about.html') + FIX, 'Printable systems from a homeschooling parent in the New Orleans area.')
    write('free-printable', 'Free Earn Menu printable | SparkGumbo', block('free-printable.html') + FIX + optin, 'Get the free Earn Menu printable.')
    write('free-lesson', 'Free homeschool money lesson | SparkGumbo', block('free-lesson.html') + FIX, 'Week 1 of Homeschool Money Skills, free.')
    write('review', 'Leave a review | SparkGumbo', block('review.html') + FIX + block('review-footer.html'), noindex=True)
    for p, t in (('refund-policy', 'Refund policy'), ('privacy-policy', 'Privacy policy'), ('terms', 'Terms')):
        write(p, f'{t} | SparkGumbo', block(p + '.html') + FIX)

    # --- TRUCE funnel
    write('truce', 'The Gaming Money Truce | SparkGumbo', truce_prerendered() + block('truce-animations.html') + truce_video_script() + block('truce-testimonials.html') + optin,
          'End the daily game money ask. A printable family kit for in-game currency.')
    write('truce-checkout', 'Checkout: The Gaming Money Truce', hdr + block('truce-checkout-banner.html') + checkout_widget('truce-checkout'), noindex=True)
    write('truce-upgrade', 'One more thing before your download', hdr + block('truce-upgrade.html') + upsell_widget('truce-upgrade'), noindex=True)
    write('truce-teen-offer', 'Add the Teen Money Module', hdr + block('truce-teen-offer.html') + upsell_widget('truce-teen-offer'), noindex=True)
    write('truce-thanks', 'Your Truce kit is ready', hdr + thanks(block('truce-thanks.html'), 'truce'), noindex=True)
    write('truce-complete', 'TRUCE Complete System | SparkGumbo', block('truce-complete.html'), 'The whole TRUCE system: kit, levels, missions, reviews and the screen time plan.')
    write('truce-complete-checkout', 'Checkout: TRUCE Complete System', hdr + summary('TRUCE Complete System', 'Everything in one download: the kit, Level Up Pack, Monthly Missions, Family Review Kit, Reward Pack and more.', '/m/cdn/truce-kit-hero.jpg') + checkout_widget('truce-complete-checkout'), noindex=True)
    write('truce-complete-thanks', 'Your TRUCE Complete System', hdr + thanks(block('truce-complete-thanks.html'), 'truce'), noindex=True)
    write('level-up-pack', 'Level Up Pack | SparkGumbo', hdr + summary('Level Up Pack', 'Four trust levels for the Truce: Rookie, Player, Pro and Captain. 10 printable pages, instant download.') + checkout_widget('level-up-pack'))
    write('level-up-pack-thanks', 'Your Level Up Pack', hdr + thanks(block('level-up-pack-thanks.html'), 'truce'), noindex=True)
    write('screen-time-plan', 'Screen Time Plan | SparkGumbo', hdr + summary('Screen Time Plan', 'Schedules, screen zones, a privilege ladder, a weekly check and a family agreement. Printable, instant download.') + checkout_widget('screen-time-plan'))
    write('screen-time-plan-thanks', 'Your Screen Time Plan', hdr + thanks('', 'truce'), noindex=True)
    write('reward-pack', 'Printable Reward Pack | SparkGumbo', hdr + summary('Printable Reward Pack', 'Printable play money, prize tickets, birthday and holiday money rules, and a sibling fairness sheet.') + checkout_widget('reward-pack'))
    write('reward-pack-thanks', 'Your Reward Pack', hdr + thanks('', 'truce'), noindex=True)

    # --- Allowance + Homeschool funnels
    write('allowance', 'Allowance and Earn-It Kit | SparkGumbo', block('allowance.html'), 'A printable allowance system kids can run themselves.')
    write('allowance-checkout', 'Checkout: Allowance and Earn-It Kit', block('allowance-checkout.html') + checkout_widget('allowance-checkout'), noindex=True)
    write('allowance-add-homeschool', 'Add Homeschool Money Skills', block('allowance-add-homeschool.html') + upsell_widget('allowance-add-homeschool'), noindex=True)
    write('allowance-thanks', 'Your Allowance kit is ready', thanks(block('allowance-thanks.html')), noindex=True)
    write('homeschool', 'Homeschool Money Skills | SparkGumbo', block('homeschool.html'), 'A homeschool money unit with lessons, worksheets and answer notes.')
    write('homeschool-checkout', 'Checkout: Homeschool Money Skills', block('homeschool-checkout.html') + checkout_widget('homeschool-checkout'), noindex=True)
    write('homeschool-thanks', 'Your Homeschool Money Skills unit', thanks(block('homeschool-thanks.html')), noindex=True)

    # --- shop products (sales page + checkout on one page)
    retired = {'kid-money-bundle', 'calm-home-bundle'}
    for page, c in CAT['checkouts'].items():
        if (B / f'{page}.html').exists() and page not in pages and page not in ('allowance-checkout', 'homeschool-checkout'):
            name = P[c['product']]['name']
            write(page, f'{name} | SparkGumbo', block(f'{page}.html') + checkout_widget(page))
            write(page + '-thanks', f'Your {name}', thanks(block(f'{page}-thanks.html')), noindex=True)

    # --- blog
    posts = json.loads(block('blog-posts.json'))
    cards = []
    posts.sort(key=lambda p: p.get('date', ''))
    lastmod = {}
    ORG = {'@type': 'Organization', 'name': 'SparkGumbo', 'url': SITE + '/', 'logo': {'@type': 'ImageObject', 'url': SITE + '/favicon-192.png'}}
    PRE = '<link rel="preconnect" href="https://images.unsplash.com" crossorigin>'
    nice = lambda d: datetime.date.fromisoformat(d).strftime('%B %-d, %Y') if d else ''
    for p in posts:
        hero, alt = p.get('hero', ''), p.get('heroAlt', '')
        url, date = f"{SITE}/blog/{p['path']}", p.get('date', '')
        lastmod[f"blog/{p['path']}"] = date
        fig = f'<figure class="sgpost-hero"><img src="{unsplash(hero, 1200)}" srcset="{unsplash(hero, 720)} 720w, {unsplash(hero, 1200)} 1200w" sizes="(max-width:760px) 100vw, 760px" alt="{html.escape(alt)}" width="1200" height="675" fetchpriority="high"><figcaption>Photo via Unsplash</figcaption></figure>' if hero else ''
        same = [q for q in reversed(posts) if q is not p and q.get('category') == p.get('category')]
        other = [q for q in reversed(posts) if q is not p and q not in same]
        rel = ''.join(f'<li><a href="/blog/{q["path"]}">{html.escape(q["title"])}</a></li>' for q in (same + other)[:3])
        related = f'<aside class="sgpost-rel" aria-label="Related posts"><h2>Keep reading</h2><ul>{rel}</ul></aside>'
        byline = f'<p class="sgpost-by">By G. Madison, SparkGumbo{f" · <time datetime=\"{date}\">{nice(date)}</time>" if date else ""}</p>'
        crumbs = f'<p class="sgpost-crumb"><a href="/blog">Blog</a> › {html.escape(p.get("category", ""))}</p>'
        ld = [{'@context': 'https://schema.org', '@type': 'BlogPosting', 'headline': p['title'][:110], 'description': p.get('seoDesc') or p.get('description', ''),
               'image': [unsplash(hero, 1200)] if hero else [], 'datePublished': date, 'dateModified': p.get('updated', date),
               'author': {'@type': 'Person', 'name': 'G. Madison', 'url': SITE + '/about'}, 'publisher': ORG,
               'mainEntityOfPage': url, 'articleSection': p.get('category', ''), 'inLanguage': 'en-US'},
              {'@context': 'https://schema.org', '@type': 'BreadcrumbList', 'itemListElement': [
                  {'@type': 'ListItem', 'position': 1, 'name': 'Home', 'item': SITE + '/'},
                  {'@type': 'ListItem', 'position': 2, 'name': 'Blog', 'item': SITE + '/blog'},
                  {'@type': 'ListItem', 'position': 3, 'name': p['title'], 'item': url}]}]
        extra = PRE + ''.join('<script type="application/ld+json">' + json.dumps(x).replace('</', '<\\/') + '</script>' for x in ld)
        st = p.get('seoTitle') or p['title']
        title = st + ' | SparkGumbo' if len(st) <= 47 else st
        framed(f"blog/{p['path']}", title, f'<article class="sgpost">{crumbs}<h1>{html.escape(p["title"])}</h1>{byline}{fig}{mid_optin(p["html"], p["path"])}{related}{BLOG_OPTIN.format(slug=p["path"])}</article>', p.get('seoDesc') or p.get('description', ''),
               image=unsplash(hero, 1200) if hero else '', tail=optin, extra=extra)
        thumb = f'<img src="{unsplash(hero, 640)}" alt="" loading="lazy" decoding="async" width="640" height="360">' if hero else ''
        cards.append(f'<a class="sgbl-card" href="/blog/{p["path"]}">{thumb}<span>{html.escape(p.get("category", ""))}</span><b>{html.escape(p["title"])}</b><small>{html.escape(p.get("description", ""))}</small></a>')
    lastmod['blog'] = max(lastmod.values())
    bld = {'@context': 'https://schema.org', '@type': 'Blog', 'name': 'The SparkGumbo blog', 'url': SITE + '/blog', 'publisher': ORG,
           'blogPost': [{'@type': 'BlogPosting', 'headline': p['title'][:110], 'url': f"{SITE}/blog/{p['path']}", 'datePublished': p.get('date', '')} for p in reversed(posts)]}
    framed('blog', 'Parenting Blog: Game Money, Screen Time, Chores | SparkGumbo', '<div class="sgbl"><h1>The SparkGumbo blog</h1><p class="lead">Simple systems for game money, allowance, chores, screen time and homeschool.</p><div class="sgbl-grid">' + ''.join(reversed(cards)) + '</div></div>',
           'Practical parenting posts on in-game spending, screen time, allowance, chores, routines and homeschool, with printable systems that make them stick.',
           extra=PRE + '<script type="application/ld+json">' + json.dumps(bld) + '</script>')

    # --- library, app waitlist, 404
    framed('library', 'Your downloads | SparkGumbo', '<div class="legal"><h1>Your downloads</h1><p class="lead">Everything you bought from SparkGumbo, ready to download again.</p>' + ORDER_PANEL + '</div>', noindex=True)
    framed('app', 'TRUCE app waitlist | SparkGumbo', (ROOT / 'src' / 'app-waitlist.html').read_text(), 'Join the waitlist for the TRUCE family app.')
    framed('404', 'Page not found | SparkGumbo', (ROOT / 'src' / '404.html').read_text(), noindex=True)

    # sitemap
    urls = [p for p in pages if p not in ('404', 'library', 'review') and 'thanks' not in p and 'checkout' not in p and p not in ('truce-upgrade', 'truce-teen-offer', 'allowance-add-homeschool')]
    (OUT / 'sitemap.xml').write_text('<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' + ''.join(f'<url><loc>{SITE}/{u}</loc>' + (f'<lastmod>{lastmod[u]}</lastmod>' if lastmod.get(u) else '') + '</url>\n' for u in urls) + '</urlset>\n')

    (OUT / 'fonts').mkdir(exist_ok=True)
    for f in (ROOT / 'src' / 'fonts').glob('*.woff2'):
        shutil.copyfile(f, OUT / 'fonts' / f.name)
    print(f'{len(pages)} pages, {report["media"]} images pulled from git')
    if report['missing_media']:
        print('still on jsDelivr/GitHub (not found in git):', *sorted(report['missing_media']), sep='\n  ')
    if report['systeme_cdn']:
        print('still on the Systeme file CDN:', *sorted(report['systeme_cdn']), sep='\n  ')


if __name__ == '__main__':
    build()
