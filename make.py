"""Run the whole pipeline in order:  py make.py
(Fonts are downloaded only once, with  py tools/fetch_fonts.py ; they are kept in src/fonts/.)"""
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent
STEPS = [
    ["tools/optimize_images.py"],
    ["build.py"],
    ["tools/make_press_kit.py"],
    ["tools/make_cv.py"],
    ["tools/make_social_assets.py"],
    ["tools/privacy_check.py"],
]

for step in STEPS:
    print("\n==", " ".join(step))
    r = subprocess.run([sys.executable, "-I", *step], cwd=ROOT)
    if r.returncode != 0:
        sys.exit(r.returncode)
print("\nAll steps finished.")
