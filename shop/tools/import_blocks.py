"""One-time import: copy the page blocks that were live on Systeme (kept in the project files)
into shop/src/blocks so the site builds from this repo alone.
Usage: python3 tools/import_blocks.py /mnt/project-files/sparkgumbo
"""
import json, shutil, sys
from pathlib import Path

SRC = Path(sys.argv[1] if len(sys.argv) > 1 else '/mnt/project-files/sparkgumbo')
DST = Path(__file__).resolve().parent.parent / 'src' / 'blocks'
DST.mkdir(parents=True, exist_ok=True)

FILES = {
    'home.html': 'home-v2/home-block-live.html',
    'about.html': 'systeme/about-block.html',
    'free-printable.html': 'systeme/free-printable-block.html',
    'free-lesson.html': 'systeme/free-lesson-block.html',
    'review.html': 'systeme/review-block.html',
    'review-footer.html': 'systeme/review-footer-code.html',
    'refund-policy.html': 'systeme/refund-block.html',
    'privacy-policy.html': 'systeme/privacy-block.html',
    'terms.html': 'systeme/terms-block.html',
    'header-fix.html': 'systeme/header-fix.html',
    'optin-footer.html': 'systeme/optin-footer-code.html',
    'funnel-header.html': 'systeme/funnel-header-thanks.html',
    'truce.html': 'systeme/sales-page-block.html',
    'truce-animations.html': 'systeme/sales-animations.html',
    'truce-video.html': 'systeme/sales-video.html',
    'truce-testimonials.html': 'systeme/sales-testimonials.html',
    'truce-checkout-banner.html': 'systeme/truce-checkout-banner.html',
    'truce-upgrade.html': 'systeme/upsell-block.html',
    'truce-teen-offer.html': 'systeme/downsell-block.html',
    'truce-thanks.html': 'systeme/thank-you-block.html',
    'truce-complete.html': 'funnels/truce-system/complete-sales-block.html',
    'truce-complete-thanks.html': 'funnels/truce-system/complete-thanks-block.html',
    'level-up-pack-thanks.html': 'funnels/truce-system/levelup-thanks-block.html',
    'allowance.html': 'funnels/allowance/sales-block.html',
    'allowance-checkout.html': 'funnels/allowance/checkout-block.html',
    'allowance-add-homeschool.html': 'funnels/allowance/upsell-block.html',
    'allowance-thanks.html': 'funnels/allowance/thanks-block.html',
    'homeschool.html': 'funnels/homeschool/sales-block.html',
    'homeschool-checkout.html': 'funnels/homeschool/checkout-block.html',
    'homeschool-thanks.html': 'funnels/homeschool/thanks-block.html',
}
shop = json.load(open(SRC / 'funnels/shop/products.json'))
for key, p in shop.items():
    FILES[f"{p['path']}.html"] = f'funnels/shop/{key}-checkout-block.html'
    FILES[f"{p['path']}-thanks.html"] = f'funnels/shop/{key}-thanks-block.html'

for dst, src in FILES.items():
    shutil.copyfile(SRC / src, DST / dst)
# blog posts (already rendered to HTML by blog/src/build_posts.py)
shutil.copyfile(SRC / 'blog/out/posts.json', DST / 'blog-posts.json')
print(len(FILES) + 1, 'files ->', DST)
