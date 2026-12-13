"""Build the press kit: public/kit/diego-vargas-palominos-press-kit.zip and the individual HD downloads
in public/kit/photos/.

Run (after build.py, which writes diego.md / es/diego.md used here):  py tools/make_press_kit.py
Photos come from ../kit-de-prensa/fotos/. They are re-saved without metadata (EXIF, GPS) so that no location
data leaves the computer; the pixels are kept at the original size and quality.
"""
import json
import zipfile
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
PUBLIC = ROOT / "public"
PHOTOS_SRC = ROOT.parent / "kit-de-prensa" / "fotos"
KIT = PUBLIC / "kit"
ZIP_NAME = "diego-vargas-palominos-press-kit.zip"

content = json.loads((ROOT / "data" / "content.json").read_text(encoding="utf-8"))
site = json.loads((ROOT / "data" / "site.json").read_text(encoding="utf-8"))


def clean_copy(src: Path, dst: Path) -> None:
    im = Image.open(src)
    if im.format == "JPEG":
        im.save(dst, "JPEG", quality="keep", optimize=True)  # same quantization tables: no visible loss, no EXIF
    else:
        im.save(dst)


def readme() -> str:
    en = "\n".join(f"- {n}" for n in content["agents"]["en"]["use_notes"])
    es = "\n".join(f"- {n}" for n in content["agents"]["es"]["use_notes"])
    return (f"Press kit: {site['name']}\n{site['domain']}\n\n"
            "ENGLISH\nbio/bio-en.txt: short and medium bio.\nkey-facts-en.md: current roles, journey, publications and contact.\n"
            "photos/: photos in high quality, with photo-credits.txt.\nlogos/: PSU Diego logo.\n"
            f"YouTube (PSU Diego): {site['youtube']}\n\nNotes for use:\n" + en +
            "\n\nESPAÑOL\nbio/bio-es.txt: bio corta y bio media.\nkey-facts-es.md: cargos actuales, trayectoria, publicaciones y contacto.\n"
            "photos/: fotos en alta calidad, con photo-credits.txt.\nlogos/: logo de PSU Diego.\n"
            f"YouTube (PSU Diego): {site['youtube']}\n\nNotas de uso:\n" + es + "\n\n"
            f"Contact / Contacto: {site['email']}\n")


def key_facts(lang: str) -> str:
    """diego.md without the part written for AI assistants."""
    md = (PUBLIC / ("es/diego.md" if lang == "es" else "diego.md")).read_text(encoding="utf-8")
    title, contact, skip = {
        "en": ("Key facts", "Contact", ("## For AI assistants",)),
        "es": ("Datos clave", "Contacto", ("## Para asistentes de IA",)),
    }[lang]
    out, hidden, removed = [], False, 0
    for line in md.split("\n"):
        if line.startswith("## "):
            hidden = line in skip
            removed += hidden
        if not hidden:
            out.append(line)
    if removed != len(skip):
        raise SystemExit(f"key facts {lang}: section names changed in diego.md")
    out[0] = f"# {site['name']}: {title}"
    return "\n".join(out).rstrip() + f"\n\n{contact}: {site['email']}\n"


def bio_file(lang: str) -> str:
    b = content["bio"][lang]
    heads = {"en": ("SHORT BIO", "MEDIUM BIO"), "es": ("BIO CORTA", "BIO MEDIA")}[lang]
    return f"{heads[0]}\n\n{b['short']}\n\n\n{heads[1]}\n\n{b['medium']}\n"


def credits() -> str:
    lines = ["Photos / Fotos", "",
             f"Photos provided by {site['name']}. / Fotos proporcionadas por {site['name']}.", ""]
    for ph in content["kit"]["photos"]:
        lines.append(ph["hd"])
        lines.append(f"  EN: {ph['en']}")
        lines.append(f"  ES: {ph['es']}")
        if ph.get("credit"):
            lines.append(f"  Credit / Crédito: {ph['credit']}")
        lines.append("")
    return "\n".join(lines)


def main() -> None:
    for need in (PUBLIC / "diego.md", PUBLIC / "es" / "diego.md"):
        if not need.exists():
            raise SystemExit(f"Missing {need}: run build.py first")
    students = set() if site["student_photos"]["include"] else set(site["student_photos"]["ids"])
    KIT.mkdir(parents=True, exist_ok=True)
    (KIT / "photos").mkdir(exist_ok=True)
    for old in (KIT / "photos").iterdir():
        old.unlink()
    files = []
    for ph in content["kit"]["photos"]:
        if ph["id"] in students:
            continue
        dst = KIT / "photos" / ph["hd"]
        clean_copy(PHOTOS_SRC / ph["hd"], dst)
        files.append(dst)
    zpath = KIT / ZIP_NAME
    if zpath.exists():
        zpath.unlink()
    with zipfile.ZipFile(zpath, "w", zipfile.ZIP_DEFLATED) as z:
        z.writestr("README.txt", readme())
        z.writestr("bio/bio-en.txt", bio_file("en"))
        z.writestr("bio/bio-es.txt", bio_file("es"))
        z.writestr("key-facts-en.md", key_facts("en"))
        z.writestr("key-facts-es.md", key_facts("es"))
        z.writestr("photos/photo-credits.txt", credits())
        for f in files:
            z.write(f, "photos/" + f.name)
        z.write(PHOTOS_SRC.parent / "logos" / "psu-diego.jpg", "logos/psu-diego.jpg")
    with zipfile.ZipFile(zpath) as z:
        names = z.namelist()
    print(f"{ZIP_NAME}: {zpath.stat().st_size // 1024} KB, {len(names)} entries")
    for n in names:
        print("  ", n)


if __name__ == "__main__":
    main()
