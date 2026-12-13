"""Share-preview image (1200x630, for LinkedIn / WhatsApp / X) and favicons, rendered with Playwright.

Run (after optimize_images.py):  py tools/make_social_assets.py
Writes public/og-image.jpg, public/favicon.svg, public/favicon-32.png and public/apple-touch-icon.png.
"""
import json
import shutil
from pathlib import Path

from PIL import Image
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
PUBLIC = ROOT / "public"
BUILD = ROOT / ".build"
FONTS = ROOT / "src" / "fonts"
S = json.loads((ROOT / "data" / "site.json").read_text(encoding="utf-8"))
M = json.loads((BUILD / "images.json").read_text(encoding="utf-8"))
ICON = ROOT / "src" / "favicon.svg"
PHOTO_KEY = "hd:2026-03_isla-de-maipo_primer-dia-de-clases_hd.jpg"  # first slide of the hero: no students


def font_css() -> str:
    return ("@font-face{font-family:'Bricolage Grotesque';font-weight:700;src:url('" + (FONTS / "bricolage-grotesque-latin.woff2").as_uri() + "') format('woff2');}"
            "@font-face{font-family:'Public Sans';font-weight:400 700;src:url('" + (FONTS / "public-sans-latin.woff2").as_uri() + "') format('woff2');}")


def og_html() -> str:
    photo = (PUBLIC / "img" / M["photos"][PHOTO_KEY]["lg"]["file"]).as_uri()
    host = S["domain"].replace("https://", "")
    return f"""<!DOCTYPE html><html><head><meta charset="utf-8"><style>{font_css()}
html,body{{margin:0;width:1200px;height:630px;background:#0e1013;overflow:hidden}}
.bg{{position:absolute;inset:0;background:url('{photo}') 72% 58%/cover}}
.shade{{position:absolute;inset:0;background:linear-gradient(90deg,rgba(8,10,14,.92) 0%,rgba(8,10,14,.7) 42%,rgba(8,10,14,.05) 75%)}}
.txt{{position:absolute;left:72px;bottom:64px;color:#fff;font-family:'Bricolage Grotesque',sans-serif}}
.bar{{width:96px;height:10px;background:#ff5a1f;margin-bottom:26px}}
h1{{margin:0;font-weight:700;font-size:112px;line-height:.92}}
p{{margin:28px 0 0;font:600 34px 'Public Sans',sans-serif;color:#ff8a5c}}
</style></head><body><div class="bg"></div><div class="shade"></div>
<div class="txt"><div class="bar"></div><h1>Diego<br>Vargas<br>Palominos</h1><p>{host}</p></div></body></html>"""


def icon_html(px: int, square: bool = False) -> str:
    """The ":D" mark from src/favicon.svg. square=True drops the rounded corners (iOS adds its own)."""
    svg = ICON.read_text(encoding="utf-8")
    if square:
        svg = svg.replace(' rx="12"', "")
    return f"""<!DOCTYPE html><html><head><meta charset="utf-8"><style>
html,body{{margin:0;width:{px}px;height:{px}px}}
svg{{display:block;width:{px}px;height:{px}px}}
</style></head><body>{svg}</body></html>"""


def shoot(browser, html: str, width: int, height: int, out: Path) -> None:
    f = BUILD / "social.html"
    f.write_text(html, encoding="utf-8")
    page = browser.new_page(viewport={"width": width, "height": height})
    page.goto(f.as_uri())
    page.evaluate("document.fonts.ready")
    page.wait_for_timeout(300)
    page.screenshot(path=str(out), omit_background=True)
    page.close()


def main() -> None:
    BUILD.mkdir(exist_ok=True)
    with sync_playwright() as p:
        browser = p.chromium.launch()
        shoot(browser, og_html(), 1200, 630, BUILD / "og.png")
        Image.open(BUILD / "og.png").convert("RGB").save(PUBLIC / "og-image.jpg", "JPEG", quality=84, optimize=True, progressive=True)
        shoot(browser, icon_html(32), 32, 32, PUBLIC / "favicon-32.png")
        shoot(browser, icon_html(180, square=True), 180, 180, PUBLIC / "apple-touch-icon.png")
        browser.close()
    shutil.copyfile(ICON, PUBLIC / "favicon.svg")
    for n in ("og-image.jpg", "favicon.svg", "favicon-32.png", "apple-touch-icon.png"):
        print(n, (PUBLIC / n).stat().st_size // 1024, "KB")


if __name__ == "__main__":
    main()
