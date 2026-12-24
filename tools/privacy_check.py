"""Privacy gate for everything that would be published (public/).

Run:  py tools/privacy_check.py            (local check: warnings do not fail)
      py tools/privacy_check.py --publish  (strict: also fails while student-photo consent is
                                             unconfirmed or a known private file is missing)

Checks text files, the text inside PDFs and ZIPs, file names, byte-for-byte copies of known private
files, GPS metadata in photos, local paths, and placeholder markers such as "to be confirmed".
Exit code 1 when something fails.
"""
import hashlib
import io
import json
import re
import sys
import zipfile
from pathlib import Path

import pymupdf  # never "import fitz"
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
PUBLIC = ROOT / "public"
PROJECT = ROOT.parent.parent  # pagina-cv/
STRICT = "--publish" in sys.argv

TEXT_EXT = {".html", ".css", ".js", ".md", ".txt", ".json", ".xml", ".svg", ".csv"}
PATTERNS = {
    "RUT (Chilean ID)": re.compile(r"\b\d{1,2}\.?\d{3}\.?\d{3}-[\dkK]\b"),
    "phone number": re.compile(r"(\+?\s?56\s?9[\s-]?\d{4}[\s-]?\d{4})|\b9[\s-]\d{4}[\s-]\d{4}\b"),
    "signature file": re.compile(r"firma\.png|firma manuscrita|handwritten signature", re.I),
    "bank data": re.compile(r"cuenta\s+(corriente|vista|rut|de ahorro)|n[uú]mero de cuenta|\bIBAN\b|\bSWIFT\b|transferencia bancaria", re.I),
    "placeholder marker": re.compile(r"por confirmar|to be confirmed|\bpendiente\b|\blogo pendiente|(?-i:TODO|FIXME)|\[[^\]\n]{0,60}(confirm|pendiente)[^\]\n]*\]", re.I),
    "local path": re.compile(r"[A-Z]:\\\\?(Users|Otros)|Mi port[aá]til|/Users/|localhost:\d+", re.I),
}
BAD_NAMES = re.compile(r"firma|\brut\b|cv ech|cv - diego|certificado sustent", re.I)

failures: list[str] = []
warnings: list[str] = []


def fail(msg: str) -> None:
    failures.append(msg)


def scan_text(label: str, text: str) -> None:
    for name, rx in PATTERNS.items():
        m = rx.search(text)
        if m:
            fail(f"{label}: {name} -> {m.group(0)[:60]!r}")


PRIVATE_DIR = PROJECT / "privado"
# Private files that must exist on the author's machine. If one is moved or renamed, strict mode fails
# instead of passing without protecting it. Anything else placed in privado/ is protected too.
KNOWN_PRIVATE = [
    PRIVATE_DIR / "firma.png",
    PRIVATE_DIR / "CV - Diego Vargas Palominos (english).pdf",
    PRIVATE_DIR / "CV eCh 2026 - Diego Vargas Palominos (english).docx",
    PRIVATE_DIR / "CV eCh 2026 - Diego Vargas Palominos (esp).docx",
    PRIVATE_DIR / "2023-10_uc-derecho_certificado-sostenibilidad-corporativa_con-rut.jpg",
    PROJECT / "pagina_personal" / "CV - Diego Vargas Palominos (english).pdf",
]


def private_hashes() -> dict[str, str]:
    cands = KNOWN_PRIVATE + [p for p in sorted(PRIVATE_DIR.rglob("*")) if p.is_file()]
    return {hashlib.sha256(p.read_bytes()).hexdigest(): p.name for p in cands if p.is_file()}


PRIVATE = private_hashes()


def check_bytes(label: str, data: bytes) -> None:
    h = hashlib.sha256(data).hexdigest()
    if h in PRIVATE:
        fail(f"{label}: identical to private file {PRIVATE[h]}")


def check_image(label: str, data: bytes) -> None:
    try:
        im = Image.open(io.BytesIO(data))
        exif = im.getexif()
        if exif and exif.get_ifd(0x8825):  # GPS IFD
            fail(f"{label}: contains GPS location metadata")
    except Exception:
        pass


def check_pdf(label: str, data: bytes) -> None:
    doc = pymupdf.open(stream=data, filetype="pdf")
    text = "".join(page.get_text() for page in doc)
    scan_text(label, text)
    meta = " ".join(str(v) for v in (doc.metadata or {}).values() if v)
    scan_text(label + " (metadata)", meta)


def check_file(label: str, data: bytes, suffix: str) -> None:
    check_bytes(label, data)
    if BAD_NAMES.search(label):
        fail(f"{label}: suspicious file name")
    if suffix in TEXT_EXT:
        scan_text(label, data.decode("utf-8", errors="replace"))
    elif suffix == ".pdf":
        check_pdf(label, data)
    elif suffix in (".jpg", ".jpeg", ".png"):
        check_image(label, data)
    elif suffix == ".zip":
        with zipfile.ZipFile(io.BytesIO(data)) as z:
            for n in z.namelist():
                check_file(f"{label}!{n}", z.read(n), Path(n).suffix.lower())


def scan_sources() -> int:
    """The folder that goes into the public repo is more than public/: scan data, src and tools too."""
    n = 0
    skip = {".build", "__pycache__", "public", "fonts", ".vercel", "node_modules"}
    for f in sorted(ROOT.rglob("*")):
        if not f.is_file() or any(part in skip for part in f.relative_to(ROOT).parts) or f.suffix.lower() not in TEXT_EXT | {".py"}:
            continue
        if f.name == "privacy_check.py":
            continue  # it contains the patterns themselves
        n += 1
        text = f.read_text(encoding="utf-8", errors="replace")
        for name in ("RUT (Chilean ID)", "phone number", "bank data"):
            m = PATTERNS[name].search(text)
            if m:
                fail(f"source {f.relative_to(ROOT).as_posix()}: {name} -> {m.group(0)[:40]!r}")
    return n


def main() -> None:
    if not PUBLIC.exists():
        raise SystemExit("public/ does not exist: run build.py first")
    count = 0
    for f in sorted(PUBLIC.rglob("*")):
        if f.is_file():
            count += 1
            check_file(str(f.relative_to(PUBLIC)).replace("\\", "/"), f.read_bytes(), f.suffix.lower())
    site = json.loads((ROOT / "data" / "site.json").read_text(encoding="utf-8"))
    sp = site["student_photos"]
    if sp["include"] and not sp["consent_confirmed"]:
        warnings.append("Photos with students are INCLUDED but consent is NOT confirmed (data/site.json: student_photos). "
                        "Do not publish until Diego confirms photo by photo. Photos: " + ", ".join(sp["ids"]))
        if STRICT:
            fail("student photos included without confirmed consent (strict mode)")
    missing = [p.relative_to(PROJECT).as_posix() for p in KNOWN_PRIVATE if not p.is_file()]
    if missing:
        msg = "private files not found, so their copies cannot be detected: " + ", ".join(missing)
        warnings.append(msg)
        if STRICT:
            fail(msg)
    sources = scan_sources()
    print(f"Checked {count} files in public/ and {sources} source files.")
    for w in warnings:
        print("WARNING:", w)
    if failures:
        print("FAIL:")
        for m in failures:
            print("  -", m)
        sys.exit(1)
    print("PASS: no RUT, phone, signature, bank data, private-file copies, GPS metadata or placeholder markers.")


if __name__ == "__main__":
    main()
