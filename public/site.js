/* Site behaviour. The content is already in the HTML; this file only adds interaction:
   hero carousel, photo viewer, journey summary/full toggle, reveal on scroll, header state,
   language link that keeps the current section, contact mailto and copy buttons.
   Strings come from <script type="application/json" id="i18n"> (built from data/content.json). */
(function () {
  'use strict';
  var root = document.documentElement;
  var I = {};
  try { I = JSON.parse(document.getElementById('i18n').textContent); } catch (e) { I = {}; }
  var REDUCED = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  function $(id) { return document.getElementById(id); }
  function all(sel, ctx) { return Array.prototype.slice.call((ctx || document).querySelectorAll(sel)); }

  /* ---------- Hero carousel: first change at 7 s, then every 4.5 s; pause button; still with reduced motion ---------- */
  (function carousel() {
    var box = document.querySelector('.hs-bg');
    if (!box) return;
    var figs = all('.sl', box), n = figs.length;
    var pp = box.querySelector('[data-a="pp"]');
    if (n < 2) { if (pp) pp.hidden = true; return; }
    var cur = 0, playing = !REDUCED, visible = true, held = false;
    function sync() {
      figs.forEach(function (f, i) { f.setAttribute('aria-hidden', i === cur ? 'false' : 'true'); });
      if (pp) { pp.textContent = playing ? '❚❚' : '▶'; pp.setAttribute('aria-label', playing ? I.pause : I.play); }
    }
    function go(i) { figs[cur].classList.remove('is-on'); cur = (i + n) % n; figs[cur].classList.add('is-on'); sync(); }
    if (pp) pp.onclick = function () { playing = !playing; sync(); };
    box.addEventListener('focusin', function () { held = true; });
    box.addEventListener('focusout', function () { held = false; });
    if ('IntersectionObserver' in window) {
      new IntersectionObserver(function (es) { visible = es[0].isIntersecting; }, { threshold: 0.25 }).observe(box);
    }
    function tick() { if (playing && visible && !held && !document.hidden) go(cur + 1); }
    setTimeout(function () { tick(); setInterval(tick, 4500); }, 7000);
    sync();
  })();

  /* ---------- Photo viewer ---------- */
  var lb = $('lb'), lbBox = $('lbbox'), lbX = $('lbx'), lastFocus = null;
  function setInert(on) {
    all('header.top, main, footer').forEach(function (el) { if (on) el.setAttribute('inert', ''); else el.removeAttribute('inert'); });
  }
  function openLb(src) {
    if (!lb) return;
    lastFocus = document.activeElement;
    var img = document.createElement('img');
    img.src = src; img.alt = I.photo_alt || '';
    lbBox.innerHTML = ''; lbBox.appendChild(img);
    lb.classList.add('open'); setInert(true); lbX.focus();
  }
  function closeLb() {
    lb.classList.remove('open'); lbBox.innerHTML = ''; setInert(false);
    if (lastFocus && lastFocus.focus) lastFocus.focus();
  }
  if (lb) {
    lbX.onclick = closeLb;
    lb.onclick = function (e) { if (e.target === lb) closeLb(); };
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && lb.classList.contains('open')) closeLb(); });
    document.addEventListener('click', function (e) {
      var a = e.target.closest ? e.target.closest('a[data-lb]') : null;
      if (!a || e.metaKey || e.ctrlKey || e.shiftKey) return;
      e.preventDefault(); openLb(a.getAttribute('data-lb'));
    });
  }

  /* ---------- Certificate mini carousel: arrows only, it never moves by itself ---------- */
  all('.mc').forEach(function (mc) {
    var slides = all('.mc-slide', mc), out = mc.querySelector('.mc-n'), cur = 0;
    function go(i) {
      slides[cur].classList.remove('is-on');
      cur = (i + slides.length) % slides.length;
      slides[cur].classList.add('is-on');
      slides[cur].querySelector('img').loading = 'eager';
      if (out) out.textContent = (cur + 1) + ' / ' + slides.length;
    }
    all('[data-mc]', mc).forEach(function (b) { b.onclick = function () { go(cur + Number(b.getAttribute('data-mc'))); }; });
    mc.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowLeft') go(cur - 1);
      else if (e.key === 'ArrowRight') go(cur + 1);
    });
  });

  /* ---------- Journey: summary <-> full CV ---------- */
  (function journey() {
    var tl = $('tl'), btn = $('toggleView');
    if (!tl || !btn) return;
    function render() {
      var full = tl.getAttribute('data-view') === 'full';
      btn.textContent = full ? I.show_summary : I.show_all;
    }
    btn.onclick = function () { tl.setAttribute('data-view', tl.getAttribute('data-view') === 'full' ? 'summary' : 'full'); render(); };
    render();
  })();

  /* ---------- Reveal on scroll ---------- */
  (function reveal() {
    var els = all('.reveal');
    if (REDUCED || !('IntersectionObserver' in window)) { els.forEach(function (el) { el.classList.add('in'); }); return; }
    var io = new IntersectionObserver(function (es) {
      es.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } });
    }, { threshold: 0.14, rootMargin: '0px 0px -6% 0px' });
    els.forEach(function (el) { io.observe(el); });
  })();

  /* ---------- Header state, current section and language link that keeps the section ---------- */
  var header = document.querySelector('header.top');
  var navLinks = all('#nav a');
  var langBtn = $('langBtn');
  var langBase = langBtn ? langBtn.getAttribute('href').split('#')[0] : '';
  var sections = ['trayectoria', 'publicaciones', 'certificaciones', 'prensa', 'contacto'];
  function spy() {
    if (header) header.classList.toggle('scrolled', window.scrollY > 40);
    var cur = '';
    sections.forEach(function (id) { var s = $(id); if (s && s.getBoundingClientRect().top <= (parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 120) + 8) cur = id; });
    navLinks.forEach(function (a) { if (a.getAttribute('href') === '#' + cur) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current'); });
    if (langBtn) langBtn.setAttribute('href', langBase + (cur ? '#' + cur : ''));
  }
  var ticking = false;
  window.addEventListener('scroll', function () { if (!ticking) { ticking = true; requestAnimationFrame(function () { spy(); ticking = false; }); } }, { passive: true });
  spy();

  /* ---------- Copy helpers ---------- */
  function copy(text, out) {
    function ok() { out.textContent = I.copied; }
    function bad() { out.textContent = I.copy_error; }
    try { navigator.clipboard.writeText(text).then(ok, bad); } catch (e) { bad(); }
  }
  var copyBio = $('copyBio');
  if (copyBio) copyBio.onclick = function () { copy($('bioTxt').textContent, $('bioMsg')); };

  /* ---------- Contact: opens the email app with the message already written ---------- */
  var cf = $('cf');
  if (cf) {
    var email = cf.getAttribute('data-email'), subject = cf.getAttribute('data-subject');
    var compose = function () {
      var n = $('cn').value.trim(), m = $('cm').value.trim(), x = $('cx').value;
      var body = x + (n || m ? '\n\n' + (n || '') + (m ? '\n' + m : '') : '');
      $('cOpen').href = 'mailto:' + email + '?subject=' + encodeURIComponent(subject) + '&body=' + encodeURIComponent(body);
      return body;
    };
    ['cn', 'cm', 'cx'].forEach(function (id) { $(id).oninput = compose; });
    $('cCopy').onclick = function () { copy(email + '\n' + subject + '\n\n' + compose(), $('cMsg')); };
    $('cOpen').onclick = compose;
    cf.addEventListener('submit', function (e) { e.preventDefault(); });
    compose();
  }
})();
