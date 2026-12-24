"""Writes public/cuanto-cuesta/: a quiet page, linked only from "Other projects".

It is left out of the menu and the sitemap, and asks search engines not
to index it. That is not access control: anyone with the address, or reading this repository, can open it.
Data: data/cuanto.json, a copy of datos.json produced by the research (works, figures and their sources).
"""
import hashlib
import json
from html import escape
from pathlib import Path

ROOT = Path(__file__).resolve().parent
PATH = "/cuanto-cuesta/"
TITLE = "¿Cuánto es un millón de dólares?"


def group(title: str, box: str, note: str = "") -> str:
    hint = f'<p class="hint-top">{note}</p>' if note else ""
    return (f'<details><summary>{title}<span class="picked" hidden></span></summary>'
            f'{hint}<div id="{box}"></div></details>')


def write(public: Path, site: dict) -> None:
    domain = site["domain"].rstrip("/")
    data = json.loads((ROOT / "data" / "cuanto.json").read_text(encoding="utf-8"))
    css = (ROOT / "src" / "fonts" / "fonts.css").read_text(encoding="utf-8") + "\n" + (ROOT / "src" / "cuanto.css").read_text(encoding="utf-8")
    js = (ROOT / "src" / "cuanto.js").read_text(encoding="utf-8")
    ver = {k: hashlib.sha1(v.encode()).hexdigest()[:8] for k, v in (("css", css), ("js", js))}
    payload = json.dumps(data, ensure_ascii=False, separators=(",", ":")).replace("<", "\\u003c")
    year, month, day = data["date"].split("-")
    total = len(data["works"])
    intro = f"Junté {total} obras públicas de Chile para ver cuánto es un monto en cosas que uno puede imaginar. Cada cifra trae la frase de su fuente."
    page = f'''<!DOCTYPE html>
<html lang="es-CL">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>{TITLE} · {escape(site["name"])}</title>
<meta name="description" content="{escape(intro)}">
<meta name="theme-color" content="#0e1013">
<meta property="og:title" content="{TITLE}">
<meta property="og:description" content="{escape(intro)}">
<meta property="og:url" content="{domain}{PATH}">
<meta property="og:image" content="{domain}/og-image.jpg">
<link rel="icon" type="image/png" sizes="32x32" href="/favicon-32.png">
<link rel="icon" type="image/svg+xml" href="/favicon.svg">
<link rel="preload" as="font" type="font/woff2" href="/fonts/bricolage-grotesque-latin.woff2" crossorigin>
<link rel="preload" as="font" type="font/woff2" href="/fonts/public-sans-latin.woff2" crossorigin>
<link rel="stylesheet" href="{PATH}styles.css?v={ver["css"]}">
</head>
<body>
<header class="top"><a class="name" href="/es/">{escape(site["name"])}</a><a href="/es/">Volver a mi página</a></header>
<div class="band in">
<div class="title"><h1>{TITLE}</h1><p>{intro}</p></div>
<div class="amount">
<label for="amount">Parte con un monto</label><span class="num">US$</span>
<input id="amount" class="field" inputmode="decimal" value="100" autocomplete="off"><span class="num">millones</span>
<span id="presets" class="amount" style="margin:0"></span>
<select id="budget" class="field" aria-label="Usar un presupuesto 2026"><option value="">o un presupuesto 2026</option></select>
</div>
</div>
<noscript><p style="padding:20px">Esta página necesita JavaScript para mostrar las obras.</p></noscript>
<button type="button" class="chip" id="toggleSide" aria-expanded="false" aria-controls="side">Filtros</button>
<div class="wrap">
<aside class="side" id="side" aria-label="Filtros">
<label for="search">Elige qué mirar</label>
<input id="search" class="field" type="search" placeholder="Busca: Arica, puente" autocomplete="off">
{group("Tipo de obra", "optCat")}
{group("Qué significa el monto", "optTipo")}
{group("En qué estaba la obra", "optState", "Según la fuente, en su fecha.")}
</aside>
<main>
<div class="bar">
<div><h2 id="count" aria-live="polite">{total} obras</h2><button type="button" class="chip" id="reset" hidden>Limpiar filtros</button></div>
<div id="sorts"><button type="button" class="chip" data-desc="0">De menor a mayor</button><button type="button" class="chip" data-desc="1">De mayor a menor</button></div>
</div>
<section class="fits in" id="fits" aria-label="Cuántas caben" hidden><p id="fitsTitle"></p><ul id="fitsList"></ul></section>
<p id="empty" hidden>No hay obras con esos filtros. Prueba quitando alguno.</p>
<div class="grid" id="grid"></div>
<button type="button" class="chip" id="more" style="margin-top:12px" hidden></button>
<section class="compare in" id="compare" hidden><h2>Compara</h2><p id="pickHint"></p><div class="cols" id="cols"></div></section>
<p class="end">Si ves una cifra que no calza, <a href="/es/#contacto">escríbeme desde mi página</a> y la reviso.</p>
<p class="end small">Cifras al dólar y la UF del {day}-{month}-{year}. "Verificado" significa que la fuente citada dice esa cifra, no que la obra haya costado eso.</p>
<div class="tray in" id="tray" hidden><span id="trayText"></span><div><a href="#compare">Ver comparación</a><button type="button" class="chip" id="clearPicked">Quitar todas</button></div></div>
</main>
</div>
<script type="application/json" id="data">{payload}</script>
<script src="{PATH}app.js?v={ver["js"]}" defer></script>
</body>
</html>
'''
    out = public / PATH.strip("/")
    out.mkdir(parents=True, exist_ok=True)
    (out / "index.html").write_text(page, encoding="utf-8")
    (out / "styles.css").write_text(css, encoding="utf-8")
    (out / "app.js").write_text(js, encoding="utf-8")
