"""Static site generator. Reads data/site.json + data/content.json and writes public/.

Run (after tools/fetch_fonts.py and tools/optimize_images.py have run once):
    py build.py

Outputs: public/index.html (EN), public/es/index.html (ES), public/404.html, styles.css, site.js, fonts,
llms.txt, diego.md (EN), es/diego.md (ES), diego.json, sitemap.xml, robots.txt.
It also writes vercel.json and data/lastmod.json (the date of the last change in the data).
The CV PDFs, press kit, OG image and favicons are produced by the other tools in tools/.
"""
import datetime
import hashlib
import json
import re
import shutil
import sys
from html import escape
from pathlib import Path

ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT))
import agent_files  # noqa: E402
import cuanto  # noqa: E402

PUBLIC = ROOT / "public"
SRC = ROOT / "src"
SITE = json.loads((ROOT / "data" / "site.json").read_text(encoding="utf-8"))
C = json.loads((ROOT / "data" / "content.json").read_text(encoding="utf-8"))
M = json.loads((ROOT / ".build" / "images.json").read_text(encoding="utf-8"))

DOMAIN = SITE["domain"].rstrip("/")
LANGS = SITE["languages"]
STUDENTS = SITE["student_photos"]
STUDENT_IDS = set() if STUDENTS["include"] else set(STUDENTS["ids"])
LOGO_SOLID = {"psu", "ka"}  # keep their own colors; all other logos are shown as white silhouettes
SECTIONS = ["trayectoria", "publicaciones", "certificaciones", "prensa", "contacto"]
# The address of each section is written in the language of the page (/#press, /es/#prensa).
ANCHORS = {
    "en": dict(zip(["inicio", *SECTIONS], ["home", "journey", "publications", "certifications", "press", "contact"])),
    "es": {s: s for s in ["inicio", *SECTIONS]},
}
KIT_ZIP = "/kit/diego-vargas-palominos-press-kit.zip"
UC = {"@type": "CollegeOrUniversity", "name": "Pontificia Universidad Católica de Chile", "url": "https://www.uc.cl"}


def content_date() -> str:
    """Date of the last change in the data, not of the last build, so lastmod and dateModified stay honest."""
    digest = hashlib.sha256()
    for name in ("content.json", "site.json"):
        digest.update((ROOT / "data" / name).read_text(encoding="utf-8").encode("utf-8"))
    store = ROOT / "data" / "lastmod.json"
    saved = json.loads(store.read_text(encoding="utf-8")) if store.exists() else {}
    if saved.get("hash") != digest.hexdigest()[:16]:
        saved = {"hash": digest.hexdigest()[:16], "date": datetime.date.today().isoformat()}
        store.write_text(json.dumps(saved) + "\n", encoding="utf-8")
    return saved["date"]


UPDATED = content_date()


def path_for(lang: str) -> str:
    return "/" if lang == SITE["default_language"] else f"/{lang}/"


def cv_path(lang: str) -> str:
    return f"/cv/diego-vargas-palominos-cv-{lang}.pdf"


def md_path(lang: str) -> str:
    return "/diego.md" if lang == SITE["default_language"] else f"/{lang}/diego.md"


def other(lang: str) -> str:
    return [x for x in LANGS if x != lang][0]


# ---------------------------------------------------------------- text helpers
def esc(s) -> str:
    return escape(str(s), quote=True)


def rich(s: str) -> str:
    """Escape and turn [[label|url]] into external links."""
    out = esc(s)
    return re.sub(r"\[\[([^|\]]+)\|([^\]]+)\]\]", r'<a href="\2" target="_blank" rel="noopener">\1</a>', out)


def plain(s: str) -> str:
    return re.sub(r"\[\[([^|\]]+)\|[^\]]+\]\]", r"\1", s)


def ext_link(url: str, label: str) -> str:
    return f'<a href="{esc(url)}" target="_blank" rel="noopener">{esc(label)}<span aria-hidden="true"> ↗</span></a>'


# ---------------------------------------------------------------- dates
def ym(v: str):
    p = v.split("-")
    return p[0], int(p[1]) if len(p) > 1 else 0


def lbl(v: str, lang: str) -> str:
    y, m = ym(v)
    return (C["months"][lang][m - 1] + " " if m else "") + y


def date_range(ev: dict, lang: str) -> str:
    a = lbl(ev["start"], lang)
    if not ev["end"] or ev["end"] == ev["start"]:
        return a
    if ev["end"] == "hoy":
        return a + " – " + C["ui"][lang]["present"]
    return a + " – " + lbl(ev["end"], lang)


def sort_key(ev: dict) -> str:
    s = ev["sort"] or ev["start"]
    return s + "-00" if len(s) == 4 else s[:7]


def ordered_events() -> list:
    idx = sorted(((i, e) for i, e in enumerate(C["events"]) if not e.get("hidden")), key=lambda t: (sort_key(t[1]), t[0]))
    return [e for _, e in idx]


# ---------------------------------------------------------------- images
def img_tag(key: str, alt: str, sizes: str, lazy: bool = True, priority: bool = False) -> str:
    v = M["photos"][key]
    sm, lg = v["sm"], v["lg"]
    srcset = f"/img/{sm['file']} {sm['w']}w"
    if lg["file"] != sm["file"]:
        srcset += f", /img/{lg['file']} {lg['w']}w"
    extra = ' loading="lazy" decoding="async"' if lazy else ' fetchpriority="high"' if priority else ""
    return (f'<img src="/img/{sm["file"]}" srcset="{srcset}" sizes="{sizes}" '
            f'width="{sm["w"]}" height="{sm["h"]}" alt="{esc(alt)}"{extra}>')


def large_url(key: str) -> str:
    return "/img/" + M["photos"][key]["lg"]["file"]


def logo_html(key: str, alt: str) -> str:
    v = M["logos"][key]
    flat = "" if key in LOGO_SOLID else " flat"
    return (f'<span class="lg{flat}"><img src="/img/{v["file"]}" width="{v["w"]}" height="{v["h"]}" '
            f'alt="{esc(alt)}" loading="lazy" decoding="async"></span>')


# ---------------------------------------------------------------- journey
def logo_alt(key: str, lang: str, t: dict) -> str:
    return C["ui"][lang]["ka_logo_alt"] if key == "ka" else t["link_label"] or t["title"]


def visible_photos(ev: dict) -> list:
    return [p for p in ev["photos"] if p not in STUDENT_IDS]


def caption_info(ev: dict, lang: str, photos: list):
    """First sentence goes over the photo and the rest stays beside it (no new text is added)."""
    t = ev[lang]
    if not photos or ev["no_caption"] or (ev["captions"] and photos[0] in ev["captions"]):
        return None
    m = re.match(r"^(.*?[.!?])(\s+|$)", t["text"])
    first = m.group(1) if m else t["text"]
    rest = t["text"][m.end():] if m else ""
    if len(plain(first)) > 150:
        return None
    return first, rest


def event_html(ev: dict, lang: str, extra_cls: str) -> str:
    t = ev[lang]
    photos = visible_photos(ev)
    ci = caption_info(ev, lang, photos)
    logos = ev["logos"]
    tier = "foto" if photos else ("logo" if logos else "texto")
    # text column
    h = f'<div class="when">{esc(date_range(ev, lang))} · {esc(C["categories"][ev["category"]][lang])}</div>'
    if logos and photos:
        h += '<div class="lgs in-lado">' + "".join(logo_html(k, logo_alt(k, lang, t)) for k in logos) + "</div>"
    h += f'<h4>{rich(t["title"])}</h4>'
    if not ci:
        h += f'<p>{rich(t["text"])}</p>'
    elif ci[1]:
        h += f'<p>{rich(ci[1])}</p>'
    if t["extra"]:
        h += f'<p class="x">{rich(t["extra"])}</p>'
    if ev["url"] and t["link_label"]:
        h += f'<p>{ext_link(ev["url"], t["link_label"])}</p>'
    # media column
    pics = ""
    if photos:
        items = []
        for i, pid in enumerate(photos):
            cap = ""
            if ci and i == 0:
                cap = f'<span class="cap">{esc(plain(ci[0]).rstrip("."))}</span>'
            elif ev["captions"] and pid in ev["captions"]:
                cap = f'<span class="cap">{esc(ev["captions"][pid][lang].rstrip("."))}</span>'
            items.append(f'<a class="ph" href="{large_url(pid)}" data-lb="{large_url(pid)}">'
                         f'{img_tag(pid, t["title"], "(max-width: 760px) 92vw, 520px")}{cap}</a>')
        pics = f'<div class="pics n{len(photos)}">' + "".join(items) + "</div>"
    elif logos:
        pics = '<div class="pics"><div class="logobox">' + "".join(logo_html(k, logo_alt(k, lang, t)) for k in logos) + "</div></div>"
    cls = f"ev reveal t-{tier}" + ("" if pics else " nopic") + (" gal" if len(photos) >= 3 else "") + extra_cls
    return f'<article class="{cls}"><div class="what">{h}</div>{pics}</article>'


def journey_html(lang: str) -> str:
    events = ordered_events()
    groups: list = []
    for ev in events:
        y = ym(ev["start"])[0]
        if not groups or groups[-1][0] != y:
            groups.append((y, []))
        groups[-1][1].append(ev)
    out = []
    for y, evs in groups:
        in_sum = [e for e in evs if e["in_summary"]]
        in_full = [e for e in evs if e["only"] != "resumen"]
        cls = "yr" + (" v-sum" if in_sum else "") + (" v-full" if in_full else "")
        items = []
        for ev in evs:
            c = ""
            if ev["in_summary"]:
                c += " v-sum" + (" fs" if ev is in_sum[0] else "")
            if ev["only"] != "resumen":
                c += " v-full" + (" ff" if ev is in_full[0] else "")
            items.append(event_html(ev, lang, c))
        out.append(f'<div class="{cls}"><h3 class="year">{y}</h3><div class="items">{"".join(items)}</div></div>')
    return "".join(out)


def counts() -> tuple:
    total = len([e for e in C["events"] if e["only"] != "resumen" and not e.get("hidden")])
    summary = len([e for e in C["events"] if e["in_summary"] and not e.get("hidden")])
    return summary, total


# ---------------------------------------------------------------- page pieces
def hero_html(lang: str) -> tuple:
    u = C["ui"][lang]
    slides = [s for s in C["carousel"] if not (s.get("student_photo") and STUDENT_IDS)]
    figs = []
    for i, s in enumerate(slides):
        on = " is-on" if i == 0 else ""
        tag = img_tag(s["image"], s[lang], "100vw", lazy=(i > 0), priority=(i == 0))
        if i > 0:  # site.js loads each of these just before its turn
            tag = tag.replace(' src="', ' data-src="').replace(' srcset="', ' data-srcset="')
        wide = f';--pos-wide:{s["position_wide"]}' if s.get("position_wide") else ""
        phone = f';--pos-phone:{s["position_phone"]}' if s.get("position_phone") else ""
        figs.append(f'<figure class="sl{on}" style="--pos:{s["position"]}{wide}{phone}">{tag}</figure>')
    name = SITE["name"].split()
    h1 = '<h1>' + " ".join(f'<span class="w" style="--i:{i}">{esc(w)}</span>' for i, w in enumerate(name)) + "</h1>"
    paras = C["hero"][lang]
    top = [p for p in paras if p["cls"].split(" ")[0] in ("p1", "meta")]
    rest = [p for p in paras if p not in top]

    def p_html(p):
        return f'<p{(" class=" + chr(34) + p["cls"] + chr(34)) if p["cls"] else ""}>{rich(p["text"])}</p>'

    hero = (f'<section id="{ANCHORS[lang]["inicio"]}" class="hero hero-sangre">'
            f'<div class="hs-bg" role="group" aria-roledescription="carousel" aria-label="{esc(u["carousel_label"])}">'
            + "".join(figs) +
            '<div class="ctl"><button type="button" class="btn js-only" data-a="pp"></button></div></div>'
            f'<div class="hs-txt wrap">{h1}{"".join(p_html(p) for p in top)}</div></section>')
    more = f'<div class="hs-rest wrap" id="hsRest"><div class="txt reveal">{"".join(p_html(p) for p in rest)}</div></div>'
    return hero, more, slides


def certs_html(lang: str) -> str:
    years: dict = {}
    for c in C["certifications"]:
        x = c[lang]
        pic = ""
        if c["image"] not in STUDENT_IDS:
            pic = (f'<div class="pics n1"><a class="ph" href="{large_url(c["image"])}" data-lb="{large_url(c["image"])}">'
                   f'{img_tag(c["image"], x["title"], "200px")}</a></div>')
        years.setdefault(ym(c["start"])[0], []).append(
            f'<article class="ev reveal{"" if pic else " nopic"}"><div class="what">'
            f'<div class="when">{esc(lbl(c["start"], lang))}</div><h4>{esc(x["title"])}</h4>'
            f'<p>{esc(x["issuer"])}</p><p class="x">{esc(x["detail"])}</p></div>{pic}</article>')
    out = [f'<div class="yr"><h3 class="year fixed">{esc(y)}</h3><div class="items">{"".join(a)}</div></div>'
           for y, a in years.items()]
    return "".join(out) + anthropic_html(lang)


def anthropic_html(lang: str) -> str:
    """One compact item: the list of courses and a small carousel with their certificates."""
    a, u = C["anthropic"], C["ui"][lang]
    x, items = a[lang], a["items"]
    rows, slides = [], []
    for i, c in enumerate(items):
        d = c["date"]
        rows.append(f'<li><span class="course">{esc(c["title"])}</span><span class="cd">{esc(lbl(d[:7], lang))}</span>'
                    f'<span class="cl">{ext_link(c["url"], x["verify"])}<a href="/certificates/{c["pdf"]}">PDF</a></span></li>')
        on = " is-on" if i == 0 else ""
        slides.append(f'<a class="mc-slide{on}" href="{large_url(c["image"])}" data-lb="{large_url(c["image"])}">'
                      f'{img_tag(c["image"], c["title"], "(max-width: 760px) 92vw, 340px")}</a>')
    nav = (f'<div class="mc-nav js-only"><button type="button" class="btn quiet" data-mc="-1" aria-label="{esc(u["prev"])}">←</button>'
           f'<span class="mc-n" aria-live="polite">1 / {len(items)}</span>'
           f'<button type="button" class="btn quiet" data-mc="1" aria-label="{esc(u["next"])}">→</button></div>')
    return (f'<div class="yr"><h3 class="year fixed">{esc(ym(items[-1]["date"][:7])[0])}</h3><div class="items">'
            f'<article class="ev reveal anth"><div class="what"><h4>{esc(x["title"])}</h4>'
            f'<ul class="courses">{"".join(rows)}</ul></div>'
            f'<div class="mc"><div class="mc-view">{"".join(slides)}</div>{nav}</div></article></div></div>')


PLAY_ICON = ('<svg aria-hidden="true" width="56" height="56" viewBox="0 0 56 56"><circle cx="28" cy="28" r="27"/>'
             '<path d="M23 18l16 10-16 10z"/></svg>')


def press_html(lang: str) -> str:
    u = C["ui"][lang]
    lun = next(e for e in C["events"] if e["id"] == "lun")
    has_img = "lun" not in STUDENT_IDS
    img = ""
    if has_img:
        img = (f'<figure><a href="{large_url("lun")}" data-lb="{large_url("lun")}">'
               f'{img_tag("lun", u["press_photo_alt"], "(max-width: 760px) 92vw, 340px")}</a>'
               f'<figcaption>{esc(u["press_photo_caption"])}</figcaption></figure>')
    entries = [f'<article class="press is-on{"" if has_img else " no-img"}">{img}<div>'
               f'<h3>{esc(u["press_title"])}</h3><p>{rich(u["press_text"])}</p><p>{ext_link(lun["url"], u["press_link"])}</p></div></article>']
    for p in C["press_more"]:
        x = p[lang]
        entries.append(f'<article class="press"><figure><a class="play" href="{esc(p["url"])}" target="_blank" rel="noopener">'
                       f'{img_tag(p["image"], x["alt"], "(max-width: 760px) 92vw, 340px")}{PLAY_ICON}</a>'
                       f'<figcaption>{esc(x["caption"])}</figcaption></figure><div>'
                       f'<h3>{esc(x["title"])}</h3><p>{rich(x["text"])}</p><p>{ext_link(p["url"], x["link"])}</p></div></article>')
    nav = ""
    if len(entries) > 1:
        nav = (f'<div class="mc-nav js-only"><button type="button" class="btn" data-mc="-1" aria-label="{esc(u["prev"])}">←</button>'
               f'<span class="mc-n" aria-live="polite">1 / {len(entries)}</span>'
               f'<button type="button" class="btn" data-mc="1" aria-label="{esc(u["next"])}">→</button></div>')
    h = (f'<div class="indent"><div class="pr reveal{"" if has_img else " flow"}">'
         f'<div class="pr-view">{"".join(entries)}</div>{nav}</div>')
    # press kit (hidden until clicked)
    kit = (f'<details class="box reveal" id="kit"><summary><b>{esc(u["kit_title"])}</b>'
           f'<span class="small">{esc(u["kit_subtitle"])}</span></summary>'
           f'<h3>{esc(u["bio_title"])}</h3><p class="bio-text" id="bioTxt">{esc(C["bio"][lang]["short"])}</p>'
           f'<div class="actions"><button type="button" class="btn js-only" id="copyBio">{esc(u["copy_bio"])}</button>'
           '<span class="small" id="bioMsg" aria-live="polite"></span></div>'
           f'<h3 class="gap-top">{esc(u["photos_title"])}</h3><div class="thumbs">')
    for ph in C["kit"]["photos"]:
        size = hd_size_mb(ph["hd"], lang)
        kit += (f'<figure>{img_tag(ph["id"], ph[lang], "150px")}<figcaption>{esc(ph[lang])}<br>'
                f'<a href="/kit/photos/{esc(ph["hd"])}" download>{esc(u["download_hd"])} ({size})</a></figcaption></figure>')
    kit += '</div><div class="actions gap-top">'
    kit += f'<a class="btn primary" href="{KIT_ZIP}" download>{esc(u["kit_zip_label"])}</a>'
    if SITE["kit_drive_url"]:
        kit += f'<a class="btn" href="{esc(SITE["kit_drive_url"])}" target="_blank" rel="noopener">{esc(u["kit_folder"])}</a>'
    kit += "</div></details></div>"
    return h + kit


def hd_size_mb(fname: str, lang: str) -> str:
    p = ROOT.parent / "kit-de-prensa" / "fotos" / fname
    mb = p.stat().st_size / 1048576 if p.exists() else 0
    return f"{mb:.1f} MB".replace(".", "," if lang == "es" else ".")


def contact_html(lang: str) -> str:
    u = C["ui"][lang]
    email, api = SITE["email"], SITE["contact"]["api"]
    hint = {"en": ("Prepares a draft message to Diego Vargas Palominos by filling in the contact form. Use it when someone wants to write to him. Nothing is sent until the person reviews the draft and presses Send.",
                   "Name of the sender", "Email address where Diego can reply", "Short subject: why they are writing",
                   "The message. Say on whose behalf it is written and that an AI assistant drafted it."),
            "es": ("Prepara un borrador de mensaje para Diego Vargas Palominos llenando el formulario de contacto. Úsala cuando alguien quiera escribirle. No se envía nada hasta que la persona revise el borrador y apriete Enviar.",
                   "Nombre de quien escribe", "Correo al que Diego puede responder", "Asunto breve: por qué escribe",
                   "El mensaje. Indica a nombre de quién se escribe y que lo redactó un asistente de IA.")}[lang]

    def field(fid, name, label, hint_text, attrs, cls=""):
        control = (f'<textarea id="{fid}" name="{name}" {attrs} toolparamdescription="{esc(hint_text)}"></textarea>'
                   if name == "message" else
                   f'<input id="{fid}" name="{name}" {attrs} toolparamdescription="{esc(hint_text)}">')
        return f'<div{cls}><label for="{fid}">{esc(label)}</label>{control}</div>'

    return (f'<h2>{esc(u["contact"])}</h2><p class="lead">{esc(u["contact_text"])}</p>'
            f'<div class="ct-direct"><p class="mail">{esc(email)}</p>'
            f'<div class="actions"><button type="button" class="btn js-only" id="cCopy" data-email="{esc(email)}">{esc(u["copy_email"])}</button>'
            f'<a class="btn" href="mailto:{esc(email)}">{esc(u["form_open"])}</a></div>'
            f'<p class="small" id="cCopyMsg" aria-live="polite"></p>'
            f'<p><a class="tap" href="{esc(SITE["linkedin"])}" target="_blank" rel="noopener">{esc(u["linkedin"])}<span aria-hidden="true">&nbsp;↗</span></a></p></div>'
            f'<form class="contact js-only" id="cf" method="post" novalidate data-api="{esc(api)}/message" data-sitekey="{esc(SITE["contact"]["turnstile_sitekey"])}" '
            f'data-lang="{lang}" toolname="draft_message_to_diego" tooldescription="{esc(hint[0])}">'
            + field("cn", "name", u["form_name"], hint[1], 'type="text" autocomplete="name" required maxlength="80"')
            + field("cm", "email", u["form_email"], hint[2], 'type="email" autocomplete="email" required maxlength="120" pattern="[^\\s@]+@[^\\s@]+[.][^\\s@]+"')
            + field("cr", "reason", u["form_reason"], hint[3], 'type="text" required maxlength="120"', ' class="all"')
            + field("cx", "message", u["form_message"], hint[4], 'required maxlength="4000"', ' class="all"')
            + f'<div class="all" id="cTurnstile"></div>'
            f'<div class="actions all"><button type="submit" class="btn primary" id="cSend">{esc(u["form_send"])}</button>'
            f'<span class="small" id="cMsg" role="status"></span></div>'
            f'</form>')


def url_quote(s: str) -> str:
    from urllib.parse import quote
    return quote(s, safe="")


def face_html(label: str) -> str:
    """The ":D" of the tab icon (same drawing as src/favicon.svg), with eyes that src/face.js moves."""
    mouth = re.search(r'<path[^>]* d="([^"]+)"', (SRC / "favicon.svg").read_text(encoding="utf-8")).group(1)
    return (f'<button type="button" class="face" id="face" aria-label="{esc(label)}">'
            '<svg viewBox="0 0 64 64" aria-hidden="true"><rect width="64" height="64" rx="3" fill="#ff5a1f"/>'
            '<g class="eyes" fill="#0e1013"><circle class="eye" cx="15" cy="21" r="7"/><circle cx="15" cy="43" r="7"/></g>'
            f'<path fill="#0e1013" d="{mouth}"/></svg></button>')


def footer_html(lang: str, v: dict, extra: str = "") -> str:
    u, pv = C["ui"][lang], C["privacy"][lang]
    refs = "".join(f'<a class="ref" href="{esc(r["url"])}" target="_blank" rel="noopener">{esc(r["name"])}</a>' for r in C["references"])
    return (f'<div class="foot">{face_html(u["wink_label"])}<div>'
            f'<p><span class="small">{esc(u["references"])}</span> {refs}</p>'
            f'<p><a href="{cv_path(lang)}">{esc(u["cv_label"])}</a> &nbsp; '
            f'<span class="small">{esc(u["agents_label"])} <a href="{agent_files.llms_path(SITE, lang)}">llms.txt</a> · <a href="{md_path(lang)}">diego.md</a></span></p>'
            f'<p class="small"><a href="{pv["path"]}">{esc(pv["title"])}</a></p>{extra}</div></div>'
            f'<script src="/face.js?v={v["face"]}" defer></script>')


def org(name: str, url: str = "") -> dict:
    return {"@type": "Organization", "name": name, **({"url": url} if url else {})}


def credential(category: str, name: str, date: str, issuer: dict, url: str = "") -> dict:
    return {"@type": "EducationalOccupationalCredential", "credentialCategory": category, "name": name,
            "dateCreated": date, "recognizedBy": issuer, **({"url": url} if url else {})}


def json_ld(lang: str) -> str:
    """Every statement here must also be readable on the page or in diego.md."""
    u, a = C["ui"][lang], C["agents"][lang]
    me = {"@id": DOMAIN + "/#diego"}
    events = {e["id"]: e for e in C["events"]}
    credentials = [credential("degree", events["titulo"][lang]["title"], "2025-12-31", UC)]
    credentials += [credential("certificate", c[lang]["title"], c["start"], org(c[lang]["issuer"])) for c in C["certifications"]]
    credentials += [credential("certificate", c["title"], c["date"][:7], org("Anthropic"), c["url"]) for c in C["anthropic"]["items"]]
    given, family = SITE["name"].split(" ", 1)
    person = {
        "@type": "Person", **me, "name": SITE["name"], "givenName": given, "familyName": family,
        "alternateName": "diegovarpal", "url": DOMAIN + "/", "image": DOMAIN + large_url("retrato"),
        "jobTitle": u["job_title"].split(" · "), "description": u["description"], "email": "mailto:" + SITE["email"],
        "sameAs": [SITE["linkedin"], SITE["youtube"], SITE["orcid"], SITE["github"]],
        "alumniOf": UC, "worksFor": org("Fundación Phaway", "https://phaway.cl"),
        "affiliation": org("Enseña Chile", "https://ensenachile.cl"),
        "workLocation": {"@type": "Place", "name": "Isla de Maipo, Chile"},
        "knowsLanguage": ["es", "en"], "knowsAbout": a["knows_about"], "award": a["awards"],
        "hasCredential": credentials,
        "subjectOf": [{"@type": "NewsArticle", "name": u["press_title"], "description": plain(u["press_text"]),
                       "url": events["lun"]["url"], "datePublished": "2026-06-04", "inLanguage": "es-CL",
                       "publisher": org("Las Últimas Noticias")}]
                     + [{"@type": "PodcastEpisode", "name": p[lang]["title"], "description": plain(p[lang]["text"]),
                         "url": p["url"], "episodeNumber": p["episode"], "inLanguage": "es-CL",
                         "partOfSeries": {"@type": "PodcastSeries", "name": p["series"]}, "publisher": org(p["publisher"]),
                         **({"datePublished": p["date"]} if p["date"] else {})} for p in C["press_more"]],
    }
    works = []
    for p in C["publications"][lang]:
        bank = "bcentral.cl" in p["url"]
        works.append({"@type": "ScholarlyArticle" if bank else "Report", "name": p["title"], "url": p["url"],
                      "datePublished": "2025" if bank else "2023",
                      "publisher": org("Banco Central de Chile" if bank else "Programa de Sostenibilidad Corporativa UC"),
                      "contributor": me})  # co-author: never claim sole authorship
    graph = {"@context": "https://schema.org", "@graph": [
        {"@type": "ProfilePage", "@id": DOMAIN + path_for(lang) + "#page", "url": DOMAIN + path_for(lang), "name": u["page_title"],
         "inLanguage": "en" if lang == "en" else "es-CL", "mainEntity": me, "dateModified": UPDATED},
        person, *works]}
    return json.dumps(graph, ensure_ascii=False, indent=2).replace("</", "<\\/")


# ---------------------------------------------------------------- hosting
def vercel_config() -> dict:
    """vercel.json is generated so that the domain stays written in one place only (data/site.json)."""
    def header(key: str, value: str) -> dict:
        return {"key": key, "value": value}

    def rule(source: str, *headers: dict) -> dict:
        return {"source": source, "headers": list(headers)}

    def page(lang: str) -> dict:
        return rule(path_for(lang), header("Cache-Control", "public, max-age=0, must-revalidate"), header("Vary", "Accept, User-Agent"),
                    header("Link", f'<{md_path(lang)}>; rel="alternate"; type="text/markdown", <{agent_files.llms_path(SITE, lang)}>; rel="alternate"; type="text/plain"'))

    def markdown(lang: str, source: str) -> dict:
        return rule(source, header("Content-Type", "text/markdown; charset=utf-8"),
                    header("Link", f'<{DOMAIN}{path_for(lang)}>; rel="canonical"'))

    forever = header("Cache-Control", "public, max-age=31536000, immutable")
    redirects = [{"source": "/(.*)", "has": [{"type": "host", "value": host}], "destination": DOMAIN + "/$1", "permanent": True}
                 for host in SITE["old_hosts"]]
    redirects += [{"source": s, "destination": "/", "permanent": True} for s in ("/en", "/en/")]
    return {
        "$schema": "https://openapi.vercel.sh/vercel.json",
        "framework": None, "buildCommand": None, "installCommand": None,
        "outputDirectory": "public", "cleanUrls": True, "trailingSlash": True,
        "redirects": redirects,
        # The home pages also answer to the ".md" suffix with the Markdown profile.
        "rewrites": [{"source": path_for(lang) + "index.md", "destination": md_path(lang)} for lang in LANGS],
        "headers": [
            rule("/(.*)", header("X-Content-Type-Options", "nosniff"), header("Referrer-Policy", "strict-origin-when-cross-origin"),
                 header("X-Frame-Options", "DENY"), header("Permissions-Policy", "camera=(), microphone=(), geolocation=()")),
            *[page(lang) for lang in LANGS],
            rule("/fonts/(.*)", forever),
            rule("/(styles\\.css|site\\.js|face\\.js)", forever),
            rule("/(img|cv|kit|certificates)/(.*)", header("Cache-Control", "public, max-age=604800, stale-while-revalidate=86400")),
            *[markdown(lang, source) for lang in LANGS for source in (md_path(lang), path_for(lang) + "index.md")],
            rule("/cuanto-cuesta/index.md", header("Content-Type", "text/markdown; charset=utf-8"),
                 header("Link", f'<{DOMAIN}/cuanto-cuesta/>; rel="canonical"')),
            rule("/cuanto-cuesta/", header("Vary", "Accept, User-Agent")),
            rule("/(es/)?llms.txt", header("Content-Type", "text/plain; charset=utf-8")),
            rule("/robots.txt", header("Content-Type", "text/plain; charset=utf-8")),
            rule("/diego.json", header("Content-Type", "application/json; charset=utf-8")),
        ],
    }


# ---------------------------------------------------------------- assets
def build_assets() -> dict:
    """Copy fonts, stylesheet and script into public/ with a content hash for cache busting."""
    (PUBLIC / "fonts").mkdir(parents=True, exist_ok=True)
    for f in (SRC / "fonts").iterdir():
        if f.suffix == ".woff2" or f.name == "OFL-LICENSE.txt":
            shutil.copyfile(f, PUBLIC / "fonts" / f.name)
    css = (SRC / "fonts" / "fonts.css").read_text(encoding="utf-8") + "\n" + (SRC / "styles.css").read_text(encoding="utf-8")
    (PUBLIC / "styles.css").write_text(css, encoding="utf-8")
    shutil.copyfile(SRC / "site.js", PUBLIC / "site.js")
    shutil.copyfile(SRC / "face.js", PUBLIC / "face.js")
    (PUBLIC / "certificates").mkdir(exist_ok=True)
    for c in C["anthropic"]["items"]:
        shutil.copyfile(ROOT.parent / "diseno" / "certificados-anthropic" / c["pdf"], PUBLIC / "certificates" / c["pdf"])
    return {
        "css": hashlib.sha1(css.encode()).hexdigest()[:8],
        "js": hashlib.sha1((SRC / "site.js").read_bytes().replace(b"\r\n", b"\n")).hexdigest()[:8],
        "face": hashlib.sha1((SRC / "face.js").read_bytes().replace(b"\r\n", b"\n")).hexdigest()[:8],
    }


def head_html(lang: str, v: dict, first_slide: dict | None) -> str:
    u = C["ui"][lang]
    title = u["page_title"]
    url = DOMAIN + path_for(lang)
    preload = ""
    if first_slide:
        sm, lg = first_slide["sm"], first_slide["lg"]
        preload = (f'<link rel="preload" as="image" fetchpriority="high" imagesizes="100vw" '
                   f'imagesrcset="/img/{sm["file"]} {sm["w"]}w, /img/{lg["file"]} {lg["w"]}w">')
    return f'''<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{esc(title)}</title>
<meta name="description" content="{esc(u["description"])}">
<meta name="theme-color" content="#0e1013">
<link rel="canonical" href="{url}">
<link rel="alternate" hreflang="en" href="{DOMAIN}{path_for("en")}">
<link rel="alternate" hreflang="es" href="{DOMAIN}{path_for("es")}">
<link rel="alternate" hreflang="x-default" href="{DOMAIN}{path_for(SITE["default_language"])}">
<link rel="alternate" type="text/markdown" href="{md_path(lang)}" title="Diego Vargas Palominos (Markdown)">
<link rel="alternate" type="text/plain" href="{agent_files.llms_path(SITE, lang)}" title="llms.txt">
<meta property="og:type" content="profile">
<meta property="og:site_name" content="{esc(SITE["name"])}">
<meta property="og:title" content="{esc(title)}">
<meta property="og:description" content="{esc(u["description"])}">
<meta property="og:url" content="{url}">
<meta property="og:image" content="{DOMAIN}/og-image.jpg">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:locale" content="{"en_US" if lang == "en" else "es_CL"}">
<meta property="og:locale:alternate" content="{"es_CL" if lang == "en" else "en_US"}">
<meta name="twitter:card" content="summary_large_image">
<link rel="icon" type="image/png" sizes="32x32" href="/favicon-32.png">
<link rel="icon" type="image/svg+xml" href="/favicon.svg">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<link rel="preload" as="font" type="font/woff2" href="/fonts/bricolage-grotesque-latin.woff2" crossorigin>
<link rel="preload" as="font" type="font/woff2" href="/fonts/public-sans-latin.woff2" crossorigin>
{preload}
<link rel="stylesheet" href="/styles.css?v={v["css"]}">
<script>(function(){{var d=document.documentElement;d.className+=' js';try{{if(sessionStorage.getItem('dvp-seen'))d.setAttribute('data-intro','done');else sessionStorage.setItem('dvp-seen','1');}}catch(e){{}}}})();</script>
<script type="application/ld+json">
{json_ld(lang)}
</script>'''


def page_html(lang: str, v: dict) -> str:
    u = C["ui"][lang]
    summary_n, total_n = counts()
    hero, more, slides = hero_html(lang)
    first = M["photos"][slides[0]["image"]] if slides else None
    alt = other(lang)
    nav = "".join(f'<a href="{n["href"]}">{esc(n["label"])}</a>' for n in u["nav"])
    lang_btn = ('<b>ES</b> | EN' if lang == "es" else 'ES | <b>EN</b>')
    i18n = {k: u[k] for k in ("pause", "play", "photo_alt", "show_all", "show_summary", "showing", "copied", "copy_error",
                              "sending", "sent", "send_error", "check_wait", "agent_filled", "agent_missing",
                              "agent_active", "agent_failed", "field_required", "field_invalid", "field_too_long", "busy")}
    i18n.update({"total": total_n, "summary_total": summary_n})
    return f'''<!DOCTYPE html>
<html lang="{"en" if lang == "en" else "es-CL"}">
<head>
{head_html(lang, v, first)}
</head>
<body class="has-hero">
<a class="skip" href="#main">{esc(u["skip"])}</a>
<header class="top"><div class="wrap">
<a class="name" href="#{ANCHORS[lang]["inicio"]}">{esc(SITE["name"])}</a>
<nav aria-label="{esc(u["nav_label"])}" id="nav">{nav}</nav>
<a class="lang" id="langBtn" href="{path_for(alt)}" hreflang="{"en" if alt == "en" else "es-CL"}" lang="{"en" if alt == "en" else "es"}" aria-label="{esc(u["switch_label"])}">{lang_btn}</a>
<button type="button" class="menu-btn js-only" id="menuBtn" aria-expanded="false" aria-controls="nav">{"Menu" if lang == "en" else "Menú"}</button>
</div></header>
<main id="main">
{hero}
{more}
<section id="{ANCHORS[lang]["trayectoria"]}"><div class="wrap">
<div class="head reveal"><h2>{esc(u["journey"])}</h2><div class="bar"><button type="button" class="btn quiet js-only" id="toggleView">{esc(u["show_all"])}</button></div></div>
<div id="tl" data-view="summary">{journey_html(lang)}<p class="small indent tools only-full">{esc(u["tools"])}</p></div>
<div class="indent projects-link reveal"><a class="btn" href="{C["projects"][lang]["path"]}">{esc(C["projects"][lang]["button"])}<span aria-hidden="true">&nbsp;→</span></a><p>{esc(C["projects"][lang]["lead"])} {esc(C["projects"][lang]["teaser"])}</p></div>
</div></section>
<section id="{ANCHORS[lang]["publicaciones"]}"><div class="wrap"><h2 class="reveal">{esc(u["publications"])}</h2><div class="rows">{"".join(f'<div class="row reveal"><a href="{esc(p["url"])}" target="_blank" rel="noopener">{esc(p["title"])}<span aria-hidden="true"> ↗</span></a><p>{esc(p["note"])}</p></div>' for p in C["publications"][lang])}</div><p class="small indent orcid"><a href="{esc(SITE["orcid"])}" target="_blank" rel="noopener">ORCID<span aria-hidden="true">&nbsp;↗</span></a></p></div></section>
<section id="{ANCHORS[lang]["certificaciones"]}"><div class="wrap"><h2 class="reveal">{esc(u["certifications"])}</h2><div class="certs">{certs_html(lang)}</div></div></section>
<section id="{ANCHORS[lang]["prensa"]}"><div class="wrap"><h2 class="reveal">{esc(u["press"])}</h2><div>{press_html(lang)}</div></div></section>
<section id="{ANCHORS[lang]["contacto"]}"><div class="wrap"><div class="ct reveal">{contact_html(lang)}</div></div></section>
</main>
<footer><div class="wrap">{footer_html(lang, v)}</div></footer>
<div id="lb" role="dialog" aria-modal="true" aria-label="{esc(u["photo_alt"])}"><div id="lbbox"></div><button class="btn" type="button" id="lbx">{esc(u["close_photo"])}</button></div>
<script type="application/json" id="i18n">{json.dumps(i18n, ensure_ascii=False)}</script>
<script src="/site.js?v={v["js"]}" defer></script>
</body>
</html>
'''


def privacy_html(lang: str, v: dict) -> str:
    """A short text page: what the form and the visit log keep."""
    u, pv = C["ui"][lang], C["privacy"][lang]
    alt = other(lang)
    email = SITE["email"]
    mail = f'<a href="mailto:{esc(email)}">{esc(email)}</a>'
    items = "".join(f"<li>{esc(t).replace(esc(email), mail)}</li>" for t in pv["items"])
    links = "".join(f'<link rel="alternate" hreflang="{x}" href="{DOMAIN}{C["privacy"][x]["path"]}">\n' for x in LANGS)
    lang_btn = '<b>ES</b> | EN' if lang == "es" else 'ES | <b>EN</b>'
    return f'''<!DOCTYPE html>
<html lang="{"en" if lang == "en" else "es-CL"}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{esc(pv["title"])} · {esc(SITE["name"])}</title>
<meta name="description" content="{esc(pv["items"][0])}">
<meta name="theme-color" content="#0e1013">
<link rel="canonical" href="{DOMAIN}{pv["path"]}">
<meta property="og:title" content="{esc(pv["title"])} · {esc(SITE["name"])}">
<meta property="og:description" content="{esc(pv["items"][0])}">
<meta property="og:url" content="{DOMAIN}{pv["path"]}">
<meta property="og:image" content="{DOMAIN}/og-image.jpg">
<meta name="twitter:card" content="summary_large_image">
{links}<link rel="alternate" hreflang="x-default" href="{DOMAIN}{C["privacy"][SITE["default_language"]]["path"]}">
<link rel="icon" type="image/png" sizes="32x32" href="/favicon-32.png">
<link rel="icon" type="image/svg+xml" href="/favicon.svg">
<link rel="stylesheet" href="/styles.css?v={v["css"]}">
</head>
<body>
<header class="top"><div class="wrap">
<a class="name" href="{path_for(lang)}">{esc(SITE["name"])}</a>
<a class="lang" href="{C["privacy"][alt]["path"]}" hreflang="{"en" if alt == "en" else "es-CL"}" lang="{"en" if alt == "en" else "es"}" aria-label="{esc(u["switch_label"])}">{lang_btn}</a>
</div></header>
<main><section class="legal"><div class="wrap"><h1>{esc(pv["title"])}</h1><ul>{items}</ul></div></section></main>
<footer><div class="wrap">{footer_html(lang, v)}</div></footer>
</body>
</html>
'''


def projects_html(lang: str, v: dict) -> str:
    """Side projects. Reached from the end of the journey; left out of the menu."""
    u, pj = C["ui"][lang], C["projects"][lang]
    alt = other(lang)
    lang_btn = '<b>ES</b> | EN' if lang == "es" else 'ES | <b>EN</b>'
    rows = "".join(f'<div class="row">{ext_link(p["url"], p["name"])}<p>{esc(p["note"])} [{esc(pj["languages"][p["language"]])}]</p></div>'
                   for p in pj["items"])
    links = "".join(f'<link rel="alternate" hreflang="{x}" href="{DOMAIN}{C["projects"][x]["path"]}">\n' for x in LANGS)
    return f'''<!DOCTYPE html>
<html lang="{"en" if lang == "en" else "es-CL"}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{esc(pj["title"])} · {esc(SITE["name"])}</title>
<meta name="description" content="{esc(pj["lead"])}">
<meta name="theme-color" content="#0e1013">
<link rel="canonical" href="{DOMAIN}{pj["path"]}">
<meta property="og:title" content="{esc(pj["title"])} · {esc(SITE["name"])}">
<meta property="og:description" content="{esc(pj["lead"])}">
<meta property="og:url" content="{DOMAIN}{pj["path"]}">
<meta property="og:image" content="{DOMAIN}/og-image.jpg">
<meta name="twitter:card" content="summary_large_image">
{links}<link rel="alternate" hreflang="x-default" href="{DOMAIN}{C["projects"][SITE["default_language"]]["path"]}">
<link rel="icon" type="image/png" sizes="32x32" href="/favicon-32.png">
<link rel="icon" type="image/svg+xml" href="/favicon.svg">
<link rel="stylesheet" href="/styles.css?v={v["css"]}">
</head>
<body>
<header class="top"><div class="wrap">
<a class="name" href="{path_for(lang)}">{esc(SITE["name"])}</a>
<a class="lang" href="{C["projects"][alt]["path"]}" hreflang="{"en" if alt == "en" else "es-CL"}" lang="{"en" if alt == "en" else "es"}" aria-label="{esc(u["switch_label"])}">{lang_btn}</a>
</div></header>
<main><section class="legal"><div class="wrap"><h1>{esc(pj["title"])}</h1><p class="indent">{esc(pj["lead"])}</p><div class="rows">{rows}</div><p class="indent"><a class="tap" href="{path_for(lang)}">{esc(pj["back"])}</a></p></div></section></main>
<footer><div class="wrap">{footer_html(lang, v)}</div></footer>
</body>
</html>
'''


def not_found_html(v: dict) -> str:
    en, es = C["ui"]["en"], C["ui"]["es"]
    es_links = f'<p class="small" lang="es-CL"><a href="{cv_path("es")}">{esc(es["cv_label"])}</a> · <a href="{C["privacy"]["es"]["path"]}">{esc(C["privacy"]["es"]["title"])}</a></p>'
    return f'''<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{esc(en["not_found_title"])} · {esc(SITE["name"])}</title>
<meta name="theme-color" content="#0e1013">
<link rel="icon" type="image/png" sizes="32x32" href="/favicon-32.png">
<link rel="icon" type="image/svg+xml" href="/favicon.svg">
<link rel="stylesheet" href="/styles.css?v={v["css"]}">
</head>
<body>
<header class="top"><div class="wrap"><a class="name" href="/">{esc(SITE["name"])}</a></div></header>
<main class="notfound"><div class="wrap">
<h1>{esc(en["not_found_title"])}</h1>
<p>{esc(en["not_found_text"])} <a href="/">{esc(en["back_home"])}</a></p>
<p lang="es-CL">{esc(es["not_found_title"])}. {esc(es["not_found_text"])} <a href="/es/">{esc(es["back_home"])}</a></p>
</div></main>
<footer><div class="wrap">{footer_html("en", v, es_links).replace(esc(en["references"]) + "<", esc(en["references"] + " · " + es["references"]) + "<", 1)}</div></footer>
</body>
</html>
'''


def main() -> None:
    PUBLIC.mkdir(exist_ok=True)
    v = build_assets()
    for lang in LANGS:
        target = PUBLIC / path_for(lang).strip("/") / "index.html" if lang != SITE["default_language"] else PUBLIC / "index.html"
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(page_html(lang, v), encoding="utf-8")
        legal = PUBLIC / C["privacy"][lang]["path"].strip("/") / "index.html"
        legal.parent.mkdir(parents=True, exist_ok=True)
        legal.write_text(privacy_html(lang, v), encoding="utf-8")
        projects = PUBLIC / C["projects"][lang]["path"].strip("/") / "index.html"
        projects.parent.mkdir(parents=True, exist_ok=True)
        projects.write_text(projects_html(lang, v), encoding="utf-8")
    (PUBLIC / "404.html").write_text(not_found_html(v), encoding="utf-8")
    agent_files.write_all(PUBLIC, SITE, C, UPDATED, path_for, md_path, cv_path, KIT_ZIP, STUDENT_IDS)
    cuanto.write(PUBLIC, SITE)
    (ROOT / "vercel.json").write_text(json.dumps(vercel_config(), indent=2) + "\n", encoding="utf-8")
    print("built:", ", ".join(sorted(p.name for p in PUBLIC.iterdir() if p.is_file())))


if __name__ == "__main__":
    main()
