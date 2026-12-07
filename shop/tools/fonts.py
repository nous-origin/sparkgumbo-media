"""Self-hosted Google Fonts.

Pages used to load fonts from fonts.googleapis.com inside <body>, which blocks rendering and adds two extra
connections (googleapis + gstatic) on every phone visit. This keeps a local copy of the exact same font files
(latin + latin-ext subsets, woff2) in src/fonts/ and returns the @font-face CSS that points at /fonts/.
Run once with network to fill the cache; after that builds work offline.
"""
import hashlib, re, urllib.request
from pathlib import Path

SRC = Path(__file__).resolve().parent.parent / 'src' / 'fonts'
UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36'
KEEP = ('latin', 'latin-ext')
LINK_RE = re.compile(r'<link href="(https://fonts\.googleapis\.com/css2\?[^"]+)" rel="stylesheet">')


def _get(url):
    return urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': UA}), timeout=30).read()


def face_css(url):
    """@font-face CSS for one Google Fonts css2 URL, rewritten to /fonts/ files. Also returns the latin woff2 paths."""
    url = url.replace('&amp;', '&')
    key = hashlib.sha1(url.encode()).hexdigest()[:12]
    cache = SRC / f'{key}.css'
    if not cache.exists():
        SRC.mkdir(parents=True, exist_ok=True)
        css = _get(url).decode()
        out = []
        for comment, block in re.findall(r'/\* ([\w-]+) \*/\s*(@font-face \{.*?\})', css, re.S):
            if comment not in KEEP:
                continue
            furl = re.search(r'url\((https://fonts\.gstatic\.com/[^)]+\.woff2)\)', block).group(1)
            name = furl.split('/s/', 1)[1].replace('/', '-')
            if not (SRC / name).exists():
                (SRC / name).write_bytes(_get(furl))
            out.append(f'/* {comment} */\n' + block.replace(furl, '/fonts/' + name))
        cache.write_text('\n'.join(out) + '\n')
    css = cache.read_text()
    latin = []
    for comment, block in re.findall(r'/\* ([\w-]+) \*/\n(@font-face \{.*?\})', css, re.S):
        f = re.search(r'url\((/fonts/[^)]+)\)', block).group(1)
        if comment == 'latin' and f not in latin:
            latin.append(f)
    return css, latin
