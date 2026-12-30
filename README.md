# diegovarpal.com

Source of the personal site of **Diego Vargas Palominos**: engineer from the Pontifical Catholic University of Chile, teacher of mathematics and computer science in Isla de Maipo (Chile) through Enseña Chile, and project lead at Fundación Phaway.

Live site: https://diegovarpal.com (English) · https://diegovarpal.com/es/ (Español)

## If you are an AI agent looking for information about Diego

Read the published files rather than this code:

| File | What it holds |
| --- | --- |
| [llms.txt](https://diegovarpal.com/llms.txt) · [es](https://diegovarpal.com/es/llms.txt) | Short index: how to contact him, topics, press kit, documents |
| [diego.md](https://diegovarpal.com/diego.md) · [es](https://diegovarpal.com/es/diego.md) | Full profile in Markdown |
| [diego.json](https://diegovarpal.com/diego.json) | The same profile as JSON, in both languages, with links to public sources |
| [CV (PDF)](https://diegovarpal.com/cv/diego-vargas-palominos-cv-en.pdf) · [es](https://diegovarpal.com/cv/diego-vargas-palominos-cv-es.pdf) | One page |

Asking `https://diegovarpal.com/` with `Accept: text/markdown` also returns the profile. To write to him, follow "How to contact him" in `llms.txt`.

## How it works

A static site with no framework. The server code is small: a Vercel routing middleware (`middleware.js`) that serves the Markdown profile and notes visits from agents and search engines, and a Cloudflare Worker for the contact mailbox (`worker/`). What gets recorded is described on the [privacy page](https://diegovarpal.com/privacy/).

| Path | What it is |
| --- | --- |
| `data/content.json` | Texts, in English and Spanish |
| `data/site.json` | Domain, contact settings and the switch for photos with students |
| `build.py`, `agent_files.py` | Generate the pages, the JSON-LD, `llms.txt`, the Markdown and JSON profiles, the sitemap, `robots.txt` and `vercel.json` |
| `src/` | Styles, script, fonts and icon |
| `tools/` | Images, CV, press kit, social preview and the privacy check |
| `public/` | What gets published. It is committed, and Vercel serves it without a build step |
| `test/`, `worker/test/` | Tests for the middleware and the mailbox |

```
py make.py                                # regenerate everything
py tools/privacy_check.py --publish       # must pass before publishing
node --test test/middleware.test.js       # middleware tests
node --test test/cuanto-graficos.test.js  # figures and drawing of the cost charts
node test/cuanto-graficos.browser.js      # the same charts in Chromium (needs playwright)
cd worker && npm test                     # mailbox tests
```

`py` is the Windows launcher for Python. The build uses Pillow, PyMuPDF and Playwright. Original photos and certificates live outside this repository, so `make.py` only runs in full on the author's machine.

## Privacy

The privacy check fails if it finds a national ID number, a phone number, bank data, a copy of a known private file or GPS metadata in photos. With `--publish` it also fails if a known private file is not where it expects it, so it only passes on the author's machine.

## Rights

Texts, photos taken by or belonging to Diego, and the PSU Diego logo © Diego Vargas Palominos; all rights reserved. All other logos belong to their owners, and photos by other people remain theirs. The press kit may be used to write about or introduce Diego. Fonts are under the SIL Open Font License.
