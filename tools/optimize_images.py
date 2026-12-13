"""Build web-sized images into public/img/ and write .build/images.json (file names + dimensions).

Run: py tools/optimize_images.py
Sources: ../diseno/img/ (approved design assets). Photos get a small (800 px wide) and a large
(up to 1920 px) JPEG; logos are copied (large ones are shrunk). Photos with students are skipped when
data/site.json has student_photos.include = false, so they never reach public/.
"""
import json
import re
import shutil
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT.parent / "diseno" / "img"
OUT = ROOT / "public" / "img"
BUILD = ROOT / ".build"

SMALL_W = 800
LARGE_MAX_W = 1920
QUALITY = 80
MAX_BYTES = 560 * 1024

# Logos that come with a white background have a transparent version made in the design session.
LOGO_TRANSPARENT = {
    "logo_programa-sostenibilidad-corporativa.jpg": "logo_programa-sostenibilidad-corporativa_sf.png",
    "logo_trabajos-de-invierno-cai.jpg": "logo_trabajos-de-invierno-cai_sf.png",
    "logo_tutores-ingenieria-uc.png": "logo_tutores-ingenieria-uc_sf.png",
}
# Web copies only (the source files are never changed): areas that are covered before publishing, as fractions
# (left, top, right, bottom). The UC certificate has a validation QR that may encode the holder's RUT.
REDACT = {"2023-10_uc-derecho_certificado-sostenibilidad-corporativa_sin-rut.jpg": [(0.05, 0.85, 0.14, 0.92)]}
# Logos that need shrinking (pixels, not bytes: a 5210 px wide logo costs memory to decode).
LOGO_MAX_W = {"logo_ensena-chile.png": 600, "logo_conectado-aprendo.png": 420, "logo_psu-diego.jpg": 480}


def save_jpeg(im: Image.Image, path: Path) -> None:
    q = QUALITY
    while True:
        im.save(path, "JPEG", quality=q, optimize=True, progressive=True, subsampling="4:2:0")
        if path.stat().st_size <= MAX_BYTES or q <= 55:
            return
        q -= 5


def resized(im: Image.Image, width: int) -> Image.Image:
    if im.width <= width:
        return im.copy()
    return im.resize((width, round(im.height * width / im.width)), Image.LANCZOS)


def flat_rgb(im: Image.Image) -> Image.Image:
    if im.mode in ("RGBA", "LA", "P"):
        im = im.convert("RGBA")
        bg = Image.new("RGB", im.size, (255, 255, 255))
        bg.paste(im, mask=im.split()[3])
        return bg
    return im.convert("RGB")


def svg_size(path: Path) -> tuple[int, int]:
    head = path.read_text(encoding="utf-8", errors="ignore")[:2000]
    m = re.search(r'viewBox="[\d.\-]+\s+[\d.\-]+\s+([\d.]+)\s+([\d.]+)"', head)
    if m:
        return round(float(m.group(1))), round(float(m.group(2)))
    w = re.search(r'width="([\d.]+)', head)
    h = re.search(r'height="([\d.]+)', head)
    return (round(float(w.group(1))), round(float(h.group(1)))) if w and h else (100, 100)


def main() -> None:
    content = json.loads((ROOT / "data" / "content.json").read_text(encoding="utf-8"))
    site = json.loads((ROOT / "data" / "site.json").read_text(encoding="utf-8"))
    students = site["student_photos"]
    skip_ids = set() if students["include"] else set(students["ids"])

    photos: dict[str, str] = {}  # key -> file name
    for key, fname in content["images"].items():
        if key not in skip_ids:
            photos[key] = fname
    for slide in content["carousel"]:
        if slide["image"].startswith("hd:"):
            photos[slide["image"]] = slide["image"][3:]

    if OUT.exists():
        shutil.rmtree(OUT)
    OUT.mkdir(parents=True)
    BUILD.mkdir(exist_ok=True)
    manifest: dict[str, dict] = {"photos": {}, "logos": {}}

    for key, fname in photos.items():
        im = flat_rgb(Image.open(SRC / fname))
        for l, t, r, b in REDACT.get(fname, []):
            im.paste((255, 255, 255), (round(l * im.width), round(t * im.height), round(r * im.width), round(b * im.height)))
        stem = Path(fname).stem.replace("_sin-rut", "")  # keep "rut" out of published file names
        variants = {}
        small = resized(im, SMALL_W)
        sm_name = f"{stem}-{small.width}.jpg"
        save_jpeg(small, OUT / sm_name)
        variants["sm"] = {"file": sm_name, "w": small.width, "h": small.height}
        if im.width > SMALL_W + 100:
            large = resized(im, LARGE_MAX_W)
            lg_name = f"{stem}-{large.width}.jpg"
            save_jpeg(large, OUT / lg_name)
            variants["lg"] = {"file": lg_name, "w": large.width, "h": large.height}
        else:
            variants["lg"] = variants["sm"]
        manifest["photos"][key] = variants

    for key, fname in content["logos"].items():
        use = LOGO_TRANSPARENT.get(fname, fname)
        src = SRC / use
        if use.endswith(".svg"):
            w, h = svg_size(src)
            shutil.copyfile(src, OUT / use)
            manifest["logos"][key] = {"file": use, "w": w, "h": h}
            continue
        im = Image.open(src)
        max_w = LOGO_MAX_W.get(fname)
        if max_w and im.width > max_w:
            im = resized(im.convert("RGBA") if im.mode == "P" else im, max_w)
            out_name = use
            if use.endswith(".jpg"):
                save_jpeg(im.convert("RGB"), OUT / out_name)
            else:
                im.save(OUT / out_name, optimize=True)
            manifest["logos"][key] = {"file": out_name, "w": im.width, "h": im.height}
        else:
            shutil.copyfile(src, OUT / use)
            manifest["logos"][key] = {"file": use, "w": im.width, "h": im.height}

    (BUILD / "images.json").write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    total = sum(f.stat().st_size for f in OUT.iterdir())
    biggest = max(OUT.iterdir(), key=lambda f: f.stat().st_size)
    print(f"{len(list(OUT.iterdir()))} files, {total // 1024} KB total; biggest: {biggest.name} ({biggest.stat().st_size // 1024} KB)")


if __name__ == "__main__":
    main()
