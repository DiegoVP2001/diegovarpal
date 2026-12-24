# Working on this repository

Source of the personal site of Diego Vargas Palominos. To learn about him, read https://diegovarpal.com/llms.txt instead of the code. See `README.md` for the layout.

## Rules

- Change texts in `data/content.json`, settings in `data/site.json`, and design code in `src/`. Do not hand-edit `public/` or `vercel.json`: both are generated.
- Regenerate with `py make.py`. It needs source files that are not in this repository; if it cannot run, say so instead of editing the output.
- Run `py tools/privacy_check.py --publish` before any commit. Never add a national ID number, phone number, signature, bank data or student names.
- Publish with `py tools/publish.py` (checks only; `--push dev` or `--push main`). Commit first. Pushing `main` needs the owner's OK.
- Work on `dev`. A push to `main` publishes the site and needs Diego's approval.
- The mailbox in `worker/` is deployed separately from the site (`worker/README.md`), and only with Diego's approval.
- When testing, do not submit the contact form or send valid messages to `contact.diegovarpal.com`: they reach his inbox.
- Voice: first person on the page, warm and sober, no exclamation marks or superlatives. One figure per claim, and none for Fundación Phaway. Do not claim his teaching method improves learning, and do not speak for Enseña Chile or Phaway.
- The visual design is approved. Do not change it unless Diego asks.
- Every statement in the structured data must also be readable on the page or in `diego.md`.
