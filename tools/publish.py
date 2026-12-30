"""Check that the site is ready and publish it.

    py tools/publish.py                 checks only
    py tools/publish.py --push dev      checks, then push the preview branch
    py tools/publish.py --push main     checks, push, then compare the live site with public/

Commit first: the script never commits. Pushing main publishes the site, so it needs the owner's OK.
The checks need Playwright with Chromium.
"""
import argparse
import functools
import http.server
import json
import re
import subprocess
import sys
import threading
import time
import urllib.request
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
PUBLIC = ROOT / "public"
DOMAIN = json.loads((ROOT / "data" / "site.json").read_text(encoding="utf-8"))["domain"]
VIEWPORTS = ((1280, 550), (375, 700))


def run(*command: str) -> str:
    done = subprocess.run(command, cwd=ROOT, capture_output=True, text=True, encoding="utf-8", errors="replace")
    if done.returncode:
        raise SystemExit(f"FAIL: {' '.join(command)}\n{done.stdout[-3000:]}{done.stderr[-3000:]}")
    return done.stdout.strip()


def pages() -> list[str]:
    """Paths of the HTML pages listed in the sitemap."""
    sitemap = (PUBLIC / "sitemap.xml").read_text(encoding="utf-8")
    paths = [loc.removeprefix(DOMAIN) for loc in re.findall(r"<loc>(.*?)</loc>", sitemap)]
    return [p for p in paths if p.endswith("/")]


class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


# Pages of the site that have their own layout, without the shared footer.
NO_FOOTER = {"/cuanto-cuesta/"}
# Footer links and the face that something else sits on top of (checked at the centre of each one).
COVERED = """[...document.querySelectorAll('footer a, footer .face')].filter((el) => {
  el.scrollIntoView({block: 'center', behavior: 'instant'});
  const box = el.getClientRects()[0];
  const top = box && document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
  return !(top && el.contains(top));
}).map((el) => el.textContent || el.id)"""


def footer_problems(page, path: str, references: int) -> list[str]:
    if path in NO_FOOTER:
        return []
    found = []
    if page.locator("footer a.ref").count() != references:
        found.append(f"footer does not list the {references} references")
    if page.locator("footer .face").count() != 1:
        found.append("footer has no face")
    covered = page.evaluate(COVERED)
    if covered:
        found.append(f"footer elements are covered: {covered}")
    return found


def check_in_browser() -> list[str]:
    """No sideways scroll, no script errors, a complete footer, and readable without JavaScript."""
    server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(QuietHandler, directory=str(PUBLIC)))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    base = f"http://127.0.0.1:{server.server_address[1]}"
    problems = []
    references = len(json.loads((ROOT / "data" / "content.json").read_text(encoding="utf-8"))["references"])
    with sync_playwright() as p:
        browser = p.chromium.launch()
        for path in pages() + ["/404.html"]:
            for width, height in VIEWPORTS:
                page = browser.new_page(viewport={"width": width, "height": height})
                errors = []
                page.on("pageerror", lambda error: errors.append(str(error)))
                page.goto(base + path)
                page.wait_for_timeout(800)
                extra = page.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth")
                if extra > 0:
                    problems.append(f"{path} at {width}px scrolls sideways by {extra}px")
                problems += [f"{path} at {width}px: {e}" for e in errors + footer_problems(page, path, references)]
                page.close()
            page = browser.new_page(java_script_enabled=False)
            page.goto(base + path)
            if len(page.inner_text("body")) < 200 or page.locator("h1").count() == 0:
                problems.append(f"{path} is nearly empty without JavaScript")
            page.close()
        browser.close()
    server.shutdown()
    return problems


def live_differences() -> list[str]:
    different = []
    for path in pages():
        local = (PUBLIC / path.strip("/") / "index.html").read_bytes().replace(b"\r\n", b"\n")
        request = urllib.request.Request(DOMAIN + path, headers={"Accept": "text/html", "User-Agent": "publish-check"})
        try:
            with urllib.request.urlopen(request, timeout=20) as response:
                if response.read().replace(b"\r\n", b"\n") != local:
                    different.append(path)
        except OSError as error:
            different.append(f"{path} ({error})")
    return different


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8")
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--push", choices=("dev", "main"))
    args = parser.parse_args()

    if run("git", "branch", "--show-current") != "dev":
        raise SystemExit("FAIL: work on the dev branch")
    run(sys.executable, "build.py")
    changed = run("git", "status", "--porcelain", "--", "public", "vercel.json")
    if changed:
        raise SystemExit(f"FAIL: the build differs from what is committed. Review and commit:\n{changed}")
    print("ok  public/ matches the sources")
    run("node", "--test", "test/middleware.test.js", "test/cuanto-graficos.test.js")
    print("ok  tests")
    run(sys.executable, "tools/privacy_check.py", "--publish")
    print("ok  privacy")
    problems = check_in_browser()
    if problems:
        raise SystemExit("FAIL:\n" + "\n".join(problems))
    print(f"ok  {len(pages())} pages: desktop, phone and without JavaScript")
    left_out = run("git", "status", "--porcelain")
    if left_out:
        print(f"note: not committed, so not published:\n{left_out}")

    print("\nBy hand, before calling a page done:\n"
          "  - the owner reviewed its texts\n"
          "  - agents can get its content (Markdown or JSON) and it is in llms.txt and the sitemap")

    if not args.push:
        return
    run("git", "push", "origin", "dev")
    print("ok  pushed dev")
    if args.push == "dev":
        return
    run("git", "checkout", "main")
    try:
        run("git", "merge", "--ff-only", "dev")
        run("git", "push", "origin", "main")
    finally:
        run("git", "checkout", "dev")
    print("ok  pushed main, waiting for the deploy")
    for _ in range(12):
        time.sleep(15)
        different = live_differences()
        if not different:
            print(f"ok  {DOMAIN} matches public/")
            return
    raise SystemExit("FAIL: the live site still differs on: " + ", ".join(different))


if __name__ == "__main__":
    main()
