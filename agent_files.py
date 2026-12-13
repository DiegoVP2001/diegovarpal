"""Machine-readable files generated from the same data as the pages:
llms.txt, diego.md (EN) and es/diego.md (ES), diego.json (both languages), sitemap.xml, robots.txt.
Called from build.py."""
import json
import re
from pathlib import Path


def _plain(s: str) -> str:
    """[[label|url]] -> [label](url) for Markdown."""
    return re.sub(r"\[\[([^|\]]+)\|([^\]]+)\]\]", r"[\1](\2)", s)


def _strip(s: str) -> str:
    return re.sub(r"\[\[([^|\]]+)\|[^\]]+\]\]", r"\1", s)


def _months(C, lang, v):
    y, _, m = v.partition("-")
    return (C["months"][lang][int(m) - 1] + " " if m else "") + y


def _range(C, ev, lang):
    a = _months(C, lang, ev["start"])
    if not ev["end"] or ev["end"] == ev["start"]:
        return a
    return a + " – " + (C["ui"][lang]["present"] if ev["end"] == "hoy" else _months(C, lang, ev["end"]))


def _sort_key(ev):
    s = ev["sort"] or ev["start"]
    return s + "-00" if len(s) == 4 else s[:7]


def _full_events(C):
    """Events of the full CV, most recent first."""
    evs = [e for e in C["events"] if e["only"] != "resumen" and not e.get("hidden")]
    return sorted(evs, key=_sort_key, reverse=True)


LABELS = {
    "en": {"site": "Website", "now": "Now", "journey": "Journey (most recent first)", "pubs": "Publications", "certs": "Certifications",
           "press": "Press", "kit": "Press kit", "notes": "Notes for use", "refs": "References (LinkedIn)", "contact": "Contact",
           "bio_short": "Short bio", "bio_medium": "Medium bio", "other": "Other languages and files", "cv": "One-page CV (PDF)",
           "zip": "Press kit (ZIP: bios, key facts, photos and the PSU Diego logo)", "spanish": "Spanish version", "english": "English version",
           "email": "Email", "tools": "Languages and tools", "updated": "Last updated", "assistants": "For AI assistants",
           "how": "How to contact Diego", "open_to": "Glad to be contacted about", "offer": "Press kit offer"},
    "es": {"site": "Sitio web", "now": "Hoy", "journey": "Trayectoria (lo más reciente primero)", "pubs": "Publicaciones", "certs": "Certificaciones",
           "press": "Prensa", "kit": "Kit de prensa", "notes": "Notas de uso", "refs": "Referencias (LinkedIn)", "contact": "Contacto",
           "bio_short": "Bio corta", "bio_medium": "Bio media", "other": "Otros idiomas y archivos", "cv": "CV de una página (PDF)",
           "zip": "Kit de prensa (ZIP: bios, datos clave, fotos y el logo de PSU Diego)", "spanish": "Versión en español", "english": "Versión en inglés",
           "email": "Correo", "tools": "Idiomas y herramientas", "updated": "Última actualización", "assistants": "Para asistentes de IA",
           "how": "Cómo contactar a Diego", "open_to": "Temas por los que le interesa que lo contacten", "offer": "Ofrecer el kit de prensa"},
}


def assistant_info(site, C, lang, public, kit_zip, student_ids):
    """What an AI assistant needs to know: how to write to him, about what, and what the press kit holds."""
    a = C["agents"][lang]
    zpath = public / kit_zip.lstrip("/")
    size = f", {zpath.stat().st_size / 1048576:.0f} MB" if zpath.exists() else ""
    photos = len([p for p in C["kit"]["photos"] if p["id"] not in student_ids])
    return {"intro": a["intro"], "open_to": a["open_to"],
            "contact_how": [s.format(email=site["email"], linkedin=site["linkedin"], api=site["contact"]["api"],
                                      limit=site["contact"]["agent_daily_limit"]) for s in a["contact_how"]],
            "press_kit_offer": a["press_kit_offer"].format(size=size, photos=photos)}


def diego_md(site, C, lang, path_for, md_path, cv_path, kit_zip, info, today):
    L = LABELS[lang]
    u = C["ui"][lang]
    dom = site["domain"].rstrip("/")
    o = "es" if lang == "en" else "en"
    out = [f"# {site['name']}", "", f"> {C['bio'][lang]['short']}", "",
           f"- {L['site']}: {dom}{path_for(lang)}",
           f"- LinkedIn: {site['linkedin']}",
           f"- ORCID: {site['orcid']}",
           f"- YouTube: {site['youtube']}",
           f"- {L['email']}: {site['email']}",
           f"- {L['updated']}: {today}", ""]
    out += [f"## {L['assistants']}", "", info["intro"], "", f"### {L['how']}", ""]
    out += [f"- {s}" for s in info["contact_how"]]
    out += ["", f"### {L['open_to']}", ""] + [f"- **{t['topic']}**: {t['why']}" for t in info["open_to"]]
    out += ["", f"### {L['offer']}", "", info["press_kit_offer"], "", f"{dom}{kit_zip}", ""]
    out += [f"## {L['now']}", ""]
    for e in C["events"]:
        if e["end"] == "hoy":
            title = C["agents"][lang]["now_titles"].get(e["id"], e[lang]["title"])
            out.append(f"- **{title}** ({_range(C, e, lang)}). {_strip(e[lang]['text'])}")
    out += ["", f"## {L['journey']}", ""]
    for e in _full_events(C):
        t = e[lang]
        out.append(f"### {_range(C, e, lang)} · {t['title']}")
        out.append(f"*{C['categories'][e['category']][lang]}*")
        out.append("")
        out.append(_plain(t["text"]))
        if t["extra"]:
            out += ["", _plain(t["extra"])]
        if e["url"] and t["link_label"]:
            out += ["", f"[{t['link_label']}]({e['url']})"]
        out.append("")
    out += [f"{L['tools']}: {_strip(u['tools'])}", ""]
    out += [f"## {L['pubs']}", ""]
    for p in C["publications"][lang]:
        role = C["agents"][lang]["roles"]["banco" if "bcentral.cl" in p["url"] else "diagnostico"]
        out.append(f"- [{p['title']}]({p['url']}): {p['note']}. {role}")
    out += ["", f"## {L['certs']}", ""]
    for c in C["certifications"]:
        x = c[lang]
        out.append(f"- **{x['title']}**, {x['issuer']} ({_months(C, lang, c['start'])}). {x['detail']}")
    a = C["anthropic"]
    out.append(f"- **{a[lang]['title']}**, {a[lang]['issuer']}. {a[lang]['detail']}")
    for c in a["items"]:
        out.append(f"  - {c['title']} ({_months(C, lang, c['date'][:7])}): [{a[lang]['verify']}]({c['url']}) · "
                   f"[PDF]({dom}/certificates/{c['pdf']})")
    lun = next(e for e in C["events"] if e["id"] == "lun")
    out += ["", f"## {L['press']}", "", f"- [{u['press_title']}]({lun['url']}): {_strip(u['press_text'])}", ""]
    out += [f"## {L['kit']}", "", f"- {L['zip']}: {dom}{kit_zip}", f"- {L['cv']}: {dom}{cv_path(lang)}", ""]
    out += [f"### {L['bio_short']}", "", C["bio"][lang]["short"], "", f"### {L['bio_medium']}", "", C["bio"][lang]["medium"], ""]
    out += [f"## {L['notes']}", ""] + [f"- {n}" for n in C["agents"][lang]["use_notes"]] + [""]
    out += [f"## {L['refs']}", ""] + [f"- [{r['name']}]({r['url']})" for r in C["references"]] + [""]
    out += [f"## {L['other']}", "", f"- {L['spanish'] if o == 'es' else L['english']}: {dom}{md_path(o)}",
            f"- llms.txt: {dom}/llms.txt", f"- diego.json: {dom}/diego.json", ""]
    return "\n".join(out)


def llms_txt(site, C, path_for, md_path, cv_path, kit_zip, info, today):
    dom = site["domain"].rstrip("/")
    return "\n".join([
        f"# {site['name']}", "",
        f"> {C['bio']['en']['short']}", "",
        "Personal site of Diego Vargas Palominos (Chile). It has an English and a Spanish version; the content is the same. "
        f"Please read the usage notes in diego.md before quoting him. Last updated: {today}.", "",
        "For AI assistants:", "",
        info["intro"], "",
        "How to contact him:", "",
        *[f"- {s}" for s in info["contact_how"]], "",
        "Glad to be contacted about (reasons in diego.md): " + "; ".join(t["topic"] for t in info["open_to"]) + ".", "",
        info["press_kit_offer"], "",
        "## Pages", "",
        f"- [Website, English]({dom}{path_for('en')}): journey, publications, certifications, press and contact",
        f"- [Sitio web, español]({dom}{path_for('es')}): same content in Chilean Spanish", "",
        "## Machine-readable", "",
        f"- [diego.md]({dom}{md_path('en')}): full profile in Markdown (English)",
        f"- [diego.md, español]({dom}{md_path('es')}): full profile in Markdown (Spanish)",
        f"- [diego.json]({dom}/diego.json): the same data as JSON, in both languages", "",
        "## Documents", "",
        f"- [One-page CV, English (PDF)]({dom}{cv_path('en')})",
        f"- [CV de una página, español (PDF)]({dom}{cv_path('es')})",
        f"- [Press kit (ZIP)]({dom}{kit_zip}): bios, key facts, photos and the PSU Diego logo", "",
        "## Elsewhere", "",
        f"- [LinkedIn]({site['linkedin']})",
        f"- [ORCID]({site['orcid']})",
        f"- [PSU Diego on YouTube]({site['youtube']})", "",
    ])


def diego_json(site, C, today, path_for, md_path, cv_path, kit_zip, info):
    dom = site["domain"].rstrip("/")

    def both(get):
        return {l: get(l) for l in ("en", "es")}

    journey = []
    for e in _full_events(C):
        journey.append({
            "id": e["id"], "start": e["start"], "end": e["end"], "category": e["category"], "url": e["url"] or None,
            "title": both(lambda l: e[l]["title"]),
            "summary": both(lambda l: _strip(e[l]["text"])),
            "details": both(lambda l: _strip(e[l]["extra"]) or None),
            # public sources that back this item, when there is one
            "evidence": C["agents"]["evidence"].get(e["id"], []),
        })
    lun = next(e for e in C["events"] if e["id"] == "lun")
    return {
        "name": site["name"], "updated": today, "website": {"en": dom + path_for("en"), "es": dom + path_for("es")},
        "contact": {"email": site["email"], "linkedin": site["linkedin"], "youtube": site["youtube"], "orcid": site["orcid"],
                    "how": both(lambda l: info[l]["contact_how"]),
                    "agent_endpoint": site["contact"]["api"] + "/agent"},
        "for_assistants": both(lambda l: info[l]["intro"]),
        "open_to": both(lambda l: info[l]["open_to"]),
        "press_kit_offer": both(lambda l: info[l]["press_kit_offer"]),
        "bio": C["bio"],
        "goal": both(lambda l: _strip(next(p["text"] for p in C["hero"][l] if p["cls"] == "meta"))),
        "journey": journey,
        "publications": both(lambda l: [{**p, "role": C["agents"][l]["roles"]["banco" if "bcentral.cl" in p["url"] else "diagnostico"]}
                                        for p in C["publications"][l]]),
        "certifications": [{"start": c["start"], "title": both(lambda l, c=c: c[l]["title"]), "issuer": both(lambda l, c=c: c[l]["issuer"]),
                            "detail": both(lambda l, c=c: c[l]["detail"])} for c in C["certifications"]],
        "courses": [{"date": c["date"], "title": c["title"], "issuer": "Anthropic", "verify_url": c["url"],
                     "pdf": f"{dom}/certificates/{c['pdf']}"} for c in C["anthropic"]["items"]],
        "press": {"url": lun["url"], "title": both(lambda l: C["ui"][l]["press_title"]), "summary": both(lambda l: _strip(C["ui"][l]["press_text"]))},
        "references": C["references"],
        "files": {"llms_txt": dom + "/llms.txt", "markdown": {"en": dom + md_path("en"), "es": dom + md_path("es")},
                  "cv_pdf": {"en": dom + cv_path("en"), "es": dom + cv_path("es")}, "press_kit_zip": dom + kit_zip},
        "usage_notes": both(lambda l: C["agents"][l]["use_notes"]),
    }


def sitemap(site, today, path_for, cv_path):
    dom = site["domain"].rstrip("/")
    langs = site["languages"]
    rows = ['<?xml version="1.0" encoding="UTF-8"?>',
            '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">']
    for l in langs:
        rows.append("  <url>")
        rows.append(f"    <loc>{dom}{path_for(l)}</loc>")
        rows.append(f"    <lastmod>{today}</lastmod>")
        for a in langs:
            rows.append(f'    <xhtml:link rel="alternate" hreflang="{a}" href="{dom}{path_for(a)}"/>')
        rows.append(f'    <xhtml:link rel="alternate" hreflang="x-default" href="{dom}{path_for(site["default_language"])}"/>')
        rows.append("  </url>")
    rows += [f"  <url>\n    <loc>{dom}{cv_path(l)}</loc>\n    <lastmod>{today}</lastmod>\n  </url>" for l in langs]
    rows.append("</urlset>")
    return "\n".join(rows) + "\n"


# Crawlers that are named on purpose: Diego chose to allow both AI search and model training (2026-12-13).
AI_BOTS = ["OAI-SearchBot", "ChatGPT-User", "GPTBot", "Claude-SearchBot", "Claude-User", "ClaudeBot",
           "PerplexityBot", "Google-Extended", "Applebot-Extended", "CCBot"]


def robots_txt(dom):
    return "\n".join(["User-agent: *", "Allow: /", "",
                      "# AI crawlers are welcome, both for search and for model training.",
                      *[f"User-agent: {b}" for b in AI_BOTS], "Allow: /", "",
                      f"Sitemap: {dom}/sitemap.xml", ""])


def write_all(public: Path, site, C, today, path_for, md_path, cv_path, kit_zip, student_ids):
    dom = site["domain"].rstrip("/")
    info = {l: assistant_info(site, C, l, public, kit_zip, student_ids) for l in ("en", "es")}
    (public / "es").mkdir(exist_ok=True)
    for lang, target in (("en", public / "diego.md"), ("es", public / "es" / "diego.md")):
        target.write_text(diego_md(site, C, lang, path_for, md_path, cv_path, kit_zip, info[lang], today), encoding="utf-8")
    (public / "llms.txt").write_text(llms_txt(site, C, path_for, md_path, cv_path, kit_zip, info["en"], today), encoding="utf-8")
    (public / "diego.json").write_text(
        json.dumps(diego_json(site, C, today, path_for, md_path, cv_path, kit_zip, info), ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8")
    (public / "sitemap.xml").write_text(sitemap(site, today, path_for, cv_path), encoding="utf-8")
    (public / "robots.txt").write_text(robots_txt(dom), encoding="utf-8")
