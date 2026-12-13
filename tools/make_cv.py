"""One-page CV as PDF, in English and Spanish, from data/content.json (no RUT, no phone).

Run (after tools/fetch_fonts.py):  py tools/make_cv.py
Writes public/cv/diego-vargas-palominos-cv-{en,es}.pdf and checks that each has exactly one page
(the font size is reduced step by step until it fits).
"""
import json
import re
from html import escape
from pathlib import Path

import pymupdf  # never "import fitz"
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "public" / "cv"
BUILD = ROOT / ".build"
FONTS = ROOT / "src" / "fonts"
C = json.loads((ROOT / "data" / "content.json").read_text(encoding="utf-8"))
S = json.loads((ROOT / "data" / "site.json").read_text(encoding="utf-8"))
EXCLUDE = {"titulo", "lun"}  # education has its own block; press is not a CV entry
SIZES = [9.0, 8.7, 8.4, 8.1, 7.8, 7.5]


def esc(s) -> str:
    return escape(str(s), quote=True)


def plain(s: str) -> str:
    return re.sub(r"\[\[([^|\]]+)\|[^\]]+\]\]", r"\1", s)


def month_year(v: str, lang: str) -> str:
    y, _, m = v.partition("-")
    return (C["months"][lang][int(m) - 1] + " " if m else "") + y


def span(ev: dict, lang: str) -> str:
    a = month_year(ev["start"], lang)
    if not ev["end"] or ev["end"] == ev["start"]:
        return a
    return a + " – " + (C["ui"][lang]["present"] if ev["end"] == "hoy" else month_year(ev["end"], lang))


def sort_key(ev: dict) -> str:
    s = ev["sort"] or ev["start"]
    return s + "-00" if len(s) == 4 else s[:7]


def first_sentence(text: str) -> str:
    m = re.match(r"^(.*?[.!?])(\s+|$)", plain(text))
    return m.group(1) if m else plain(text)


def font_face() -> str:
    def f(name: str, fam: str, weight: str) -> str:
        return (f"@font-face{{font-family:'{fam}';font-weight:{weight};src:url('{(FONTS / name).as_uri()}') format('woff2');}}")
    return (f("bricolage-grotesque-latin.woff2", "Bricolage Grotesque", "700") + f("bricolage-grotesque-latin-ext.woff2", "Bricolage Grotesque", "700") +
            f("public-sans-latin.woff2", "Public Sans", "400 700") + f("public-sans-latin-ext.woff2", "Public Sans", "400 700"))


def cv_html(lang: str, size: float) -> str:
    u = C["ui"][lang]
    events = sorted([e for e in C["events"] if e["in_summary"] and e["id"] not in EXCLUDE], key=sort_key, reverse=True)
    def entries(chosen: list) -> str:
        return "".join(
            f'<div class="it"><div class="top"><b>{esc(e[lang]["title"])}</b><span>{esc(span(e, lang))}</span></div>'
            f'<p>{esc(e[lang].get("cv") or first_sentence(e[lang]["text"]))}</p></div>' for e in chosen)

    outside = ("voluntariado", "deporte")
    exp = entries([e for e in events if e["category"] not in outside])
    vol = entries([e for e in events if e["category"] in outside])
    titulo = next(e for e in C["events"] if e["id"] == "titulo")
    edu = (f'<div class="it"><b>{esc(titulo[lang]["title"])}</b><span class="d">{esc(month_year(titulo["start"], lang))}</span>'
           f'<p>{esc(plain(titulo[lang]["text"]))}</p></div>')
    pubs = "".join(f'<div class="it"><a href="{esc(p["url"])}">{esc(p["title"])}</a><span class="d">{esc(p["note"])}</span></div>' for p in C["publications"][lang])
    certs = "".join(f'<div class="it"><b>{esc(c[lang]["title"].split(":")[0])}</b><span class="d">{esc(c[lang].get("cv_issuer") or c[lang]["issuer"].split(",")[0])} · {esc(month_year(c["start"], lang))}</span></div>'
                    for c in C["certifications"])
    a = C["anthropic"]
    certs += (f'<div class="it"><b>{esc(a[lang]["title"])}</b><span class="d">{len(a["items"])} '
              f'{esc(u["cv_courses"])} · {esc(month_year(a["items"][0]["date"][:7], lang))} – {esc(month_year(a["items"][-1]["date"][:7], lang))}</span></div>')
    refs = "".join(f'<a href="{esc(r["url"])}">{esc(r["name"])}</a>' for r in C["references"])
    host = S["domain"].replace("https://", "")
    lk = S["linkedin"].replace("https://www.", "").rstrip("/")
    yt = S["youtube"].replace("https://www.", "")
    return f'''<!DOCTYPE html><html lang="{lang}"><head><meta charset="utf-8"><title>{esc(S["name"])} – CV</title>
<style>
{font_face()}
@page {{ size: A4; margin: 0; }}
* {{ box-sizing: border-box; }}
html, body {{ margin: 0; padding: 0; }}
body {{ width: 210mm; height: 297mm; padding: 13mm 14mm 10mm; font: 400 {size}pt/1.34 'Public Sans', sans-serif; color: #14181f; overflow: hidden; }}
a {{ color: #14181f; text-decoration: none; }}
header {{ border-bottom: 2.2pt solid #ff5a1f; padding-bottom: 3.5mm; margin-bottom: 4mm; }}
h1 {{ font: 700 25pt/1 'Bricolage Grotesque', sans-serif; margin: 0 0 1.5mm; }}
.role {{ font-weight: 600; font-size: {size + 1.5}pt; margin: 0 0 1mm; }}
.goal {{ margin: 0 0 2mm; color: #3a414c; }}
.contact {{ display: flex; flex-wrap: wrap; gap: 0 4mm; color: #3a414c; }}
.cols {{ display: grid; grid-template-columns: 1fr 58mm; gap: 7mm; }}
h2 {{ font: 700 {size + 2.2}pt/1.1 'Bricolage Grotesque', sans-serif; margin: 0 0 1.8mm; padding-top: 1.2mm; border-top: 0.8pt solid #14181f; }}
.sec {{ margin-bottom: 4.2mm; }}
.it {{ margin-bottom: 1.9mm; break-inside: avoid; }}
.it p {{ margin: 0; color: #2b313a; }}
.top {{ display: flex; justify-content: space-between; gap: 3mm; align-items: baseline; }}
.top span, .d {{ color: #5a6370; font-size: {size - 0.8}pt; white-space: nowrap; font-variant-numeric: tabular-nums; }}
.d {{ display: block; white-space: normal; }}
.side a {{ display: block; }}
.side .it a {{ font-weight: 600; }}
.refs a {{ display: block; margin-bottom: 0.6mm; }}
</style></head><body>
<header><h1>{esc(S["name"])}</h1><p class="role">{esc(u["job_title"])}</p><p class="goal">{esc(u["cv_goal"])}</p>
<div class="contact"><a href="mailto:{esc(S["email"])}">{esc(S["email"])}</a><a href="{esc(S["linkedin"])}">{esc(lk)}</a><a href="{esc(S["domain"])}">{esc(host)}</a><a href="{esc(S["youtube"])}">{esc(yt)}</a></div></header>
<div class="cols"><main><div class="sec"><h2>{esc(u["cv_experience"])}</h2>{exp}</div>
<div class="sec"><h2>{esc(u["cv_volunteering"])}</h2>{vol}</div></main>
<aside class="side"><div class="sec"><h2>{esc(u["cv_education"])}</h2>{edu}</div>
<div class="sec"><h2>{esc(u["publications"])}</h2>{pubs}</div>
<div class="sec"><h2>{esc(u["certifications"])}</h2>{certs}</div>
<div class="sec"><h2>{esc(u["cv_languages"])}</h2><p>{esc(u["tools"])}</p></div>
<div class="sec refs"><h2>{esc(u["cv_references"])}</h2>{refs}</div></aside></div>
</body></html>'''


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    BUILD.mkdir(exist_ok=True)
    with sync_playwright() as p:
        browser = p.chromium.launch()
        for lang in S["languages"]:
            done = False
            for size in SIZES:
                html = BUILD / f"cv-{lang}.html"
                html.write_text(cv_html(lang, size), encoding="utf-8")
                page = browser.new_page()
                page.goto(html.as_uri())
                page.evaluate("document.fonts.ready")
                overflow = page.evaluate("document.querySelector('.cols').getBoundingClientRect().bottom > document.body.getBoundingClientRect().bottom - 8")
                target = OUT / f"diego-vargas-palominos-cv-{lang}.pdf"
                page.pdf(path=str(target), format="A4", print_background=True, margin={"top": "0", "right": "0", "bottom": "0", "left": "0"})
                page.close()
                pages = pymupdf.open(str(target)).page_count
                if pages == 1 and not overflow:
                    print(f"cv-{lang}.pdf: 1 page at {size} pt, {target.stat().st_size // 1024} KB")
                    done = True
                    break
            if not done:
                raise SystemExit(f"cv-{lang}: does not fit on one page even at {SIZES[-1]} pt; shorten the content")
        browser.close()


if __name__ == "__main__":
    main()
