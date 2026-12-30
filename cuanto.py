"""Writes public/cuanto-cuesta/: a quiet page, linked only from "Other projects".

It is left out of the menu, but it is in the sitemap and search engines may index it.
Data: data/cuanto.json, a copy of datos.json produced by the research (works, figures and their sources).
data/cuanto-notas.json rewords some notes in the author's voice; figures and quotes are never touched.
"""
import hashlib
import json
import re
from html import escape
from pathlib import Path

ROOT = Path(__file__).resolve().parent
PATH = "/cuanto-cuesta/"
TITLE = "¿Cuánto es un millón de dólares?"


def group(title: str, box: str, note: str = "") -> str:
    hint = f'<p class="hint-top">{note}</p>' if note else ""
    return (f'<details><summary>{title}<span class="picked" hidden></span></summary>'
            f'{hint}<div id="{box}"></div></details>')


def number(value: float, decimals: int) -> str:
    """Chilean format, as app.js writes it: 1.234,5"""
    return f"{value:,.{decimals}f}".translate(str.maketrans(",.", ".,"))


def money(value: float) -> str:
    return "US$" + number(value, 0 if value >= 100 else 1 if value >= 1 else 3) + " M"


def size_text(work: dict) -> str:
    size, unit = work["size"], work["unit"]
    if not size:
        return "tamaño no informado"
    plural = {"cama": "camas", "alumno": "alumnos", "niño": "niños", "vivienda": "viviendas", "plaza": "plazas", "metro": "metros"}
    decimals = 0 if float(size).is_integer() else 1 if float(size * 10).is_integer() else 2
    return number(size, decimals) + " " + (unit if size == 1 else plural.get(unit, unit))


def amount_kind(work: dict) -> str:
    return "Costo final" if work["amount_kind"] == "costo final" else "Monto " + work["amount_kind"]


def state_text(work: dict) -> str:
    return "Estado: " + work["state"] if work["state"] else "Estado no informado"


def card(work: dict) -> str:
    """One work as plain HTML, so it can be read without JavaScript. app.js redraws the list when it loads."""
    notes = "".join(f'<p class="note">{escape(n)}</p>' for n in work["notes"])
    links = "".join(f'<a href="{escape(s["url"])}" target="_blank" rel="noopener">[{s["ref"]}] {escape(s["title"])} ↗</a>' for s in work["sources"])
    times = 100 / work["usd_millions"]  # the page starts with US$ 100 million
    fits = "menos de 0,01" if times < 0.01 else number(times, 0 if times >= 10 else 1 if times >= 1 else 2)
    return (f'<article class="card open"><p class="kind">{escape(work["kind_of_work"])}</p><h3>{escape(work["name"])}</h3><p class="num">{money(work["usd_millions"])}</p>'
            f'<p class="times">Cabe <strong>{fits}</strong> veces</p>'
            f'<p class="meta">{escape(size_text(work)[:1].upper() + size_text(work)[1:])}. {amount_kind(work)}</p>'
            f'<p class="quote">"{escape(" ".join(work["quote"].split()), quote=False)}"</p><div class="more"><p>{escape(state_text(work))}</p>{notes}{links}</div></article>')


def markdown(data: dict, intro: str, disclaimer: str, domain: str) -> str:
    out = [f"# {TITLE}", "", intro, "", disclaimer, "", f"- Página: {domain}{PATH}", f"- Los mismos datos en JSON: {domain}{PATH}data.json", ""]
    for key, category in data["categories"].items():
        works = sorted((w for w in data["works"] if w["category"] == key), key=lambda w: w["usd_millions"])
        if not works:
            continue
        out += [f"## {category['title']}", ""]
        median = category.get("reference_usd_millions")
        if median:
            per = f"por {category['unit']}" if category.get("per_unit") else "por obra"
            out += [f"Mediana: {money(median)} {per}, con {category['cases']} obras.", ""]
        for w in works:
            sources = " ".join(f"[{s['title']}]({s['url']})" for s in w["sources"])
            quote = " ".join(w["quote"].split())
            out.append(f"- **{w['name']}**: {money(w['usd_millions'])}. {w['kind_of_work']}, {size_text(w)}. {amount_kind(w)}. "
                       f"{state_text(w)}. La fuente dice: \"{quote}\". Fuente: {sources}")
            out += [f"  - {n}" for n in w["notes"]]
        out.append("")
    return "\n".join(out)


def write(public: Path, site: dict) -> None:
    domain = site["domain"].rstrip("/")
    data = json.loads((ROOT / "data" / "cuanto.json").read_text(encoding="utf-8"))
    css = (ROOT / "src" / "fonts" / "fonts.css").read_text(encoding="utf-8") + "\n" + (ROOT / "src" / "cuanto.css").read_text(encoding="utf-8")
    js = "\n".join((ROOT / "src" / name).read_text(encoding="utf-8") for name in ("cuanto-graficos.js", "cuanto.js"))
    presets = json.loads((ROOT / "data" / "cuanto-graficos.json").read_text(encoding="utf-8"))  # charts used in the article
    ver = {k: hashlib.sha1(v.encode()).hexdigest()[:8] for k, v in (("css", css), ("js", js))}
    rewrites = json.loads((ROOT / "data" / "cuanto-notas.json").read_text(encoding="utf-8"))
    used = set()
    for work in data["works"]:
        for i, note in enumerate(work["notes"]):
            text, ref = re.match(r"(.*?)((?:\s*\[\d+\])*)$", note, re.S).groups()
            if text in rewrites:
                used.add(text)
                work["notes"][i] = rewrites[text] + ref
    if used != set(rewrites):
        raise SystemExit(f"cuanto-notas.json: these notes are no longer in the data: {set(rewrites) - used}")
    payload = json.dumps(data, ensure_ascii=False, separators=(",", ":"))
    data_version = hashlib.sha1(payload.encode()).hexdigest()[:8]
    cards = "".join(card(w) for w in sorted(data["works"], key=lambda w: w["usd_millions"]))
    year, month, day = data["date"].split("-")
    total = len(data["works"])
    intro = f"Junté {total} obras públicas de Chile para aterrizar la plata en cosas que uno se puede imaginar. Cada cifra viene con la frase de su fuente, para que la puedas revisar."
    disclaimer = (f"Pasé las cifras a dólares con el dólar y la UF del {day}-{month}-{year}. "
                  "Ojo: revisé que la fuente diga esa cifra, no que la obra haya costado eso.")
    page = f'''<!DOCTYPE html>
<html lang="es-CL">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{TITLE} · {escape(site["name"])}</title>
<meta name="description" content="{escape(intro)}">
<meta name="theme-color" content="#0e1013">
<link rel="canonical" href="{domain}{PATH}">
<link rel="alternate" type="text/markdown" href="{PATH}index.md" title="{TITLE} (Markdown)">
<meta property="og:type" content="website">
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
<h1 class="ask">¿Cuánto equivalen <span>US$</span>
<span class="combo"><input id="amount" inputmode="decimal" value="100" autocomplete="off" aria-label="Monto en millones de dólares" aria-describedby="hint"><span class="pick"><select id="budget" aria-label="Elegir un presupuesto 2026"><option value="">Elige un presupuesto 2026</option></select></span></span>
millones?</h1>
<p class="hint" id="hint">Escribe un monto, o elige un presupuesto 2026 en la flecha.</p>
<p class="lead">{intro} Llévate los datos: <a href="{PATH}index.md">en texto (.md)</a> o <a href="{PATH}data.json">en JSON</a>.</p>
</div>
<noscript><p style="padding:20px">Sin JavaScript no funcionan los filtros ni la comparación; abajo están todas las obras.</p></noscript>
<button type="button" class="chip" id="toggleSide" aria-expanded="false" aria-controls="side">Filtros</button>
<div class="wrap">
<aside class="side" id="side" aria-label="Filtros">
<label for="search">¿Qué quieres mirar?</label>
<input id="search" class="field" type="search" placeholder="Busca: Arica, puente" autocomplete="off">
{group("Tipo de obra", "optCat")}
{group("Qué significa el monto", "optTipo")}
{group("Cómo iba la obra", "optState", "Según la fuente, cuando la publicó.")}
</aside>
<main>
<div class="bar">
<div><h2 id="count" aria-live="polite">{total} obras</h2><span id="views" role="group" aria-label="Cómo verlas" hidden><button type="button" class="chip" data-view="lista">Lista</button><button type="button" class="chip" data-view="graficos">Gráficos</button></span><button type="button" class="chip" id="reset" hidden>Limpiar filtros</button></div>
<div class="right">
<div class="range" role="group" aria-label="Costo de la obra, en millones de dólares"><span>Costo de la obra</span>
<label>mín US$ <input id="min" class="field" inputmode="decimal" autocomplete="off"></label>
<label>máx US$ <input id="max" class="field" inputmode="decimal" autocomplete="off"></label><span>millones</span></div>
<div id="sorts"><button type="button" class="chip" data-desc="0">De menor a mayor</button><button type="button" class="chip" data-desc="1">De mayor a menor</button></div>
</div>
</div>
<section class="charts" id="charts" aria-label="Gráficos" hidden>
<p class="row" id="presets" role="group" aria-label="Gráficos del artículo"><span>Los del artículo</span></p>
<p class="row" id="types" role="group" aria-label="Tipo de gráfico"><span>Arma el tuyo</span></p>
<div class="row" id="options">
<label data-for="obras caben cuadros">Agregar obra <input id="addWork" class="field" list="workNames" placeholder="Escribe un nombre" autocomplete="off"></label><datalist id="workNames"></datalist>
<button type="button" class="chip" id="useFiltered" data-for="obras"></button>
<label data-for="unidad">Tipo de obra <select id="unitCat" class="field"></select></label>
<label data-for="caben">Medir con <select id="base" class="field"><option value="tipo">la mediana de cada tipo</option><option value="obras">las obras que elija</option></select></label>
<label data-for="cuadros">Otros montos, separados por ; <input id="amount2" class="field" autocomplete="off" size="16" placeholder="180; 1.000"></label>
<label data-for="obras caben unidad">Escala <select id="scale" class="field"><option value="">normal</option><option value="log">por diez (logarítmica)</option></select></label>
<label data-for="obras puntos"><input id="showAmount" type="checkbox"> Marcar el monto de arriba</label>
</div>
<ul class="row" id="chosen" aria-label="Obras del gráfico"></ul>
<p class="hint-top" id="chartHint"></p>
<div class="plot"><div id="plot"></div><div id="tip" role="status" hidden></div></div>
<div class="row" id="take">
<label>Título <input id="chartTitle" class="field" autocomplete="off" maxlength="120"></label>
<label>Fondo <select id="theme" class="field"><option value="claro">claro</option><option value="oscuro">oscuro</option></select></label>
<button type="button" class="chip" id="savePng">Descargar imagen</button><button type="button" class="chip" id="copyLink">Copiar enlace</button><span id="taken" role="status"></span>
</div>
<details><summary>Ver los datos en una tabla</summary><div class="scroll"><table id="chartTable"></table></div></details>
</section>
<section class="fits in" id="fits" aria-label="Cuántas caben" hidden><p id="fitsTitle"></p><ul id="fitsList"></ul></section>
<p id="empty" hidden>Con esos filtros no aparece nada. Prueba sacando alguno.</p>
<div class="grid" id="grid">{cards}</div>
<button type="button" class="chip" id="more" style="margin-top:12px" hidden></button>
<section class="compare in" id="compare" hidden><h2>Compara</h2><p id="pickHint"></p><div class="cols" id="cols"></div></section>
<p class="end">Si ves una cifra que no calza, <a href="/es/#contacto">escríbeme desde mi página</a> y la reviso.</p>
<p class="end small">{disclaimer}</p>
<div class="tray in" id="tray" hidden><span id="trayText"></span><div><a href="#compare">Ver comparación</a><button type="button" class="chip" id="clearPicked">Quitar todas</button></div></div>
</main>
</div>
<script src="{PATH}app.js?v={ver["js"]}" data-data="{PATH}data.json?v={data_version}" data-presets="{escape(json.dumps(presets, ensure_ascii=False, separators=(",", ":")))}" defer></script>
</body>
</html>
'''
    out = public / PATH.strip("/")
    out.mkdir(parents=True, exist_ok=True)
    (out / "index.html").write_text(page, encoding="utf-8")
    (out / "styles.css").write_text(css, encoding="utf-8")
    (out / "app.js").write_text(js, encoding="utf-8")
    (out / "data.json").write_text(payload, encoding="utf-8")
    (out / "index.md").write_text(markdown(data, intro, disclaimer, domain), encoding="utf-8")
