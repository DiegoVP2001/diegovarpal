/* One-off migration: design/contenido.js (mockup) -> data/content.json (single source of truth).
   Run: node tools/migrate_content.js
   After the first run, data/content.json is edited by hand and this script is kept only as a record.
   It refuses to overwrite an existing content.json unless called with --force. */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..');
const DESIGN = path.resolve(ROOT, '..', 'diseno');
const KIT = path.resolve(ROOT, '..', 'kit-de-prensa');
const OUT = path.join(ROOT, 'data', 'content.json');

if (fs.existsSync(OUT) && !process.argv.includes('--force')) {
  console.error('data/content.json already exists. Use --force to overwrite (this erases manual edits).');
  process.exit(1);
}

const sandbox = { window: {} };
vm.createContext(sandbox);
vm.runInContext(fs.readFileSync(path.join(DESIGN, 'contenido.js'), 'utf8'), sandbox);
const D = sandbox.window.DVP;

/* ---- hero paragraphs: HTML -> {cls, text} with [[label|url]] for links ---- */
function heroParagraphs(lang) {
  const html = D.heroText(lang);
  const out = [];
  const re = /<p(?: class="([^"]*)")?>([\s\S]*?)<\/p>/g;
  let m;
  while ((m = re.exec(html))) {
    const text = m[2].replace(/<a href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g, '[[$2|$1]]');
    out.push({ cls: (m[1] || '').trim(), text });
  }
  return out;
}

/* ---- events ---- */
const PENDING_RE = /^\[[^\]]*\]$/; // whole-field placeholders such as "[Fecha de la ceremonia por confirmar.]"
const dropped = [];
function lang(ev, l) {
  const a = ev[l].slice();
  if (PENDING_RE.test(a[2])) { dropped.push(ev.id + ' (' + l + '): ' + a[2]); a[2] = ''; }
  return { title: a[0], text: a[1], extra: a[2], link_label: a[3] };
}
const events = D.EV.map((ev) => {
  const o = {
    id: ev.id,
    start: ev.s,
    end: ev.e || null,
    sort: ev.sort || null,
    category: ev.cat,
    in_summary: !!ev.key && ev.only !== 'todo',
    only: ev.only || null,
    logos: [].concat(ev.logo || []),
    photos: ev.ph.slice(),
    url: ev.url || '',
    no_caption: !!ev.nocap,
    captions: ev.caps || null,
    en: lang(ev, 'en'),
    es: lang(ev, 'es')
  };
  return o;
});

/* ---- UI strings (renamed from the mockup's short keys; mockup-only notes are dropped) ---- */
function ui(l) {
  const t = D.T[l];
  return {
    nav: t.nav.map((n) => ({ label: n[0], href: n[1] })),
    journey: t.tray, publications: t.pub, certifications: t.cert, press: t.press, contact: t.contact,
    show_all: t.all, show_summary: t.sum, showing: t.showing,
    tools: t.tools,
    press_title: t.lunT, press_link: t.lunLink, press_text: t.lunD,
    bio_title: t.bioT, copy_bio: t.copyBio, copied: t.copied, copy_error: t.copyErr,
    photos_title: t.photosT, kit_title: t.kitT, kit_subtitle: t.kitS, kit_zip: t.zip, kit_folder: t.folder,
    contact_title: t.cT, contact_text: t.cP,
    form_name: t.fName, form_email: t.fMail, form_message: t.fMsg, form_open: t.fOpen, form_copy: t.fCopy, form_hint: t.fHint,
    mail_subject: t.subj, mail_default: t.msgDefault,
    references: t.refs, linkedin: t.liT, cv_label: t.cv, agents_label: t.agents, hero_alt: t.hero
  };
}

/* ---- bios from the press kit text files ---- */
function bios(file, shortHead, mediumHead) {
  const txt = fs.readFileSync(path.join(KIT, 'bio', file), 'utf8').replace(/^﻿/, '').replace(/\r/g, '');
  const parts = txt.split(/\n{2,}/).map((s) => s.trim()).filter(Boolean);
  const out = {};
  for (let i = 0; i < parts.length; i++) {
    if (parts[i].startsWith(shortHead)) out.short = parts[i + 1];
    if (parts[i].startsWith(mediumHead)) out.medium = parts[i + 1];
  }
  return out;
}

const content = {
  _note: 'Single source of truth for the site. Edit here, then run: py build.py',
  images: D.P,
  logos: D.L,
  months: D.MES,
  categories: Object.fromEntries(Object.entries(D.CAT).map(([k, v]) => [k, { es: v[0], en: v[1] }])),
  events,
  hero: { en: heroParagraphs('en'), es: heroParagraphs('es') },
  ui: { en: ui('en'), es: ui('es') },
  publications: {
    en: D.T.en.pubs.map((p) => ({ title: p[0], note: p[1], url: p[2] })),
    es: D.T.es.pubs.map((p) => ({ title: p[0], note: p[1], url: p[2] }))
  },
  certifications: D.CERTS.map((c) => ({
    start: c.s, image: c.img,
    en: { title: c.en[0], issuer: c.en[1], detail: c.en[2] },
    es: { title: c.es[0], issuer: c.es[1], detail: c.es[2] }
  })),
  references: D.REFS.map((r) => ({ name: r[0], url: r[1] })),
  bio: {
    en: bios('bio_en.txt', 'SHORT BIO', 'MEDIUM BIO'),
    es: bios('bio_es.txt', 'BIO CORTA', 'BIO MEDIA')
  }
};

fs.writeFileSync(OUT, JSON.stringify(content, null, 2) + '\n', 'utf8');
console.log('Wrote', path.relative(ROOT, OUT), '-', events.length, 'events,', events.filter((e) => e.in_summary).length, 'in summary');
if (dropped.length) console.log('Dropped placeholders:\n  ' + dropped.join('\n  '));
