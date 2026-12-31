/* Site behaviour. The content is already in the HTML; this file only adds interaction:
   hero carousel, photo viewer, journey summary/full toggle, reveal on scroll, header state,
   language link that keeps the current section, contact form and copy buttons.
   Strings come from <script type="application/json" id="i18n"> (built from data/content.json). */
(function () {
  'use strict';
  var root = document.documentElement;
  var I = {};
  try { I = JSON.parse(document.getElementById('i18n').textContent); } catch (e) { I = {}; }
  var REDUCED = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  function $(id) { return document.getElementById(id); }
  function all(sel, ctx) { return Array.prototype.slice.call((ctx || document).querySelectorAll(sel)); }

  /* Swipe with a finger: left shows the next one, right the previous one. Vertical movement stays with the
     browser (touch-action in styles.css), which then cancels the pointer. */
  function onSwipe(el, step) {
    var x = 0, y = 0, id = null;
    el.addEventListener('pointerdown', function (e) { if (e.pointerType !== 'mouse' && e.isPrimary) { id = e.pointerId; x = e.clientX; y = e.clientY; } });
    el.addEventListener('pointercancel', function () { id = null; });
    el.addEventListener('pointerup', function (e) {
      if (e.pointerId !== id) return;
      id = null;
      var dx = e.clientX - x, dy = e.clientY - y;
      if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) * 1.5) step(dx < 0 ? 1 : -1);
    });
  }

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
    /* only the first photo comes with the page; each of the others is requested shortly before its turn */
    function load(i) {
      var img = figs[(i + n) % n].querySelector('img');
      if (img.dataset.src) {
        img.srcset = img.dataset.srcset; img.src = img.dataset.src;
        img.removeAttribute('data-src'); img.removeAttribute('data-srcset');
      }
      return img;
    }
    function go(i) { figs[cur].classList.remove('is-on'); cur = (i + n) % n; wanted = cur; figs[cur].classList.add('is-on'); load(cur + 1); sync(); }
    /* the click also leaves the focus on the button: that must not keep the photos held */
    if (pp) pp.onclick = function () { playing = !playing; held = false; sync(); };
    box.addEventListener('focusin', function () { held = true; });
    box.addEventListener('focusout', function () { held = false; });
    if ('IntersectionObserver' in window) {
      new IntersectionObserver(function (es) { visible = es[0].isIntersecting; }, { threshold: 0.25 }).observe(box);
    }
    /* a swipe asks for a photo that may not be downloaded yet: show it once it arrives */
    var wanted = 0, swiped = 0;
    onSwipe(box.closest('.hero'), function (d) {
      wanted = (wanted + d + n) % n;
      swiped = Date.now();
      var target = wanted, img = load(target);
      function show() { if (target === wanted && target !== cur) go(target); }
      if (img.complete && img.naturalWidth) show(); else img.addEventListener('load', show, { once: true });
    });
    function tick() {
      /* after a swipe the chosen photo stays for a full turn */
      if (!playing || !visible || held || document.hidden || Date.now() - swiped < 4500) return;
      var next = load(cur + 1);
      if (next.complete && next.naturalWidth) go(cur + 1); /* on a slow network, wait for the next round */
    }
    if (playing) setTimeout(function () { load(1); }, 3500);
    setTimeout(function () { tick(); setInterval(tick, 4500); }, 7000);
    sync();
  })();

  /* ---------- Photo viewer ---------- */
  var lb = $('lb'), lbBox = $('lbbox'), lbX = $('lbx'), lastFocus = null;
  function setInert(on) {
    all('.skip, header.top, main, footer').forEach(function (el) { if (on) el.setAttribute('inert', ''); else el.removeAttribute('inert'); });
  }
  function openLb(src, alt) {
    if (!lb) return;
    lastFocus = document.activeElement;
    var img = document.createElement('img');
    img.src = src; img.alt = alt || I.photo_alt || '';
    lbBox.innerHTML = ''; lbBox.appendChild(img);
    lb.classList.add('open'); setInert(true); root.classList.add('lb-open'); lbX.focus({ preventScroll: true });
    /* one history entry, so that "back" closes the photo instead of leaving the page */
    if (!(history.state && history.state.lb)) history.pushState({ lb: true }, '');
  }
  var closing = false;
  function dismissLb() {
    if (closing) return;
    if (history.state && history.state.lb) { closing = true; history.back(); }
    else closeLb();
  }
  function closeLb() {
    lb.classList.remove('open'); lbBox.innerHTML = ''; setInert(false); root.classList.remove('lb-open');
    if (lastFocus && lastFocus.focus) lastFocus.focus({ preventScroll: true });
  }
  if (lb) {
    lbX.onclick = dismissLb;
    lb.onclick = function (e) { if (e.target === lb) dismissLb(); };
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && lb.classList.contains('open')) dismissLb(); });
    window.addEventListener('popstate', function () { closing = false; if (lb.classList.contains('open')) closeLb(); });
    document.addEventListener('click', function (e) {
      var a = e.target.closest ? e.target.closest('a[data-lb]') : null;
      if (!a || e.metaKey || e.ctrlKey || e.shiftKey) return;
      var thumb = a.querySelector('img');
      e.preventDefault(); openLb(a.getAttribute('data-lb'), thumb && thumb.alt);
    });
  }

  /* ---------- Certificates and press entries: arrows only, they never move by themselves ---------- */
  all('.mc, .pr').forEach(function (mc) {
    var slides = all('.mc-slide, .press', mc), out = mc.querySelector('.mc-n'), cur = 0;
    function go(i) {
      slides[cur].classList.remove('is-on');
      cur = (i + slides.length) % slides.length;
      slides[cur].classList.add('is-on');
      var img = slides[cur].querySelector('img');
      if (img) img.loading = 'eager';
      if (out) out.textContent = (cur + 1) + ' / ' + slides.length;
    }
    onSwipe(mc, function (d) { go(cur + d); });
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
    function watch(threshold) {
      var io = new IntersectionObserver(function (es) {
        es.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } });
      }, { threshold: threshold, rootMargin: '0px 0px -6% 0px' });
      return io;
    }
    var normal = watch(0.14), tall = watch(0);
    els.forEach(function (el) { (el.offsetHeight > window.innerHeight * 0.6 ? tall : normal).observe(el); });
  })();

  /* ---------- Header state, current section and language link that keeps the section ---------- */
  var header = document.querySelector('header.top');
  var navLinks = all('#nav a');
  var langBtn = $('langBtn');
  var langBase = langBtn ? langBtn.getAttribute('href').split('#')[0] : '';
  /* section addresses follow the language of the page */
  var anchors = {
    en: ['journey', 'publications', 'certifications', 'press', 'contact'],
    es: ['trayectoria', 'publicaciones', 'certificaciones', 'prensa', 'contacto']
  };
  var here = document.documentElement.lang === 'en' ? 'en' : 'es';
  var there = here === 'en' ? 'es' : 'en';
  var sections = anchors[here];
  /* a link written with the other language's name (old links such as /#prensa) still arrives */
  var other = anchors[there].indexOf(location.hash.slice(1));
  if (other > -1) {
    history.replaceState(null, '', '#' + sections[other]);
    $(sections[other]).scrollIntoView();
  }
  function spy() {
    if (header) header.classList.toggle('scrolled', window.scrollY > 40);
    var cur = '';
    sections.forEach(function (id) { var s = $(id); if (s && s.getBoundingClientRect().top <= (parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 120) + 8) cur = id; });
    navLinks.forEach(function (a) { if (a.getAttribute('href') === '#' + cur) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current'); });
    if (langBtn) langBtn.setAttribute('href', langBase + (cur ? '#' + anchors[there][sections.indexOf(cur)] : ''));
  }
  var ticking = false;
  window.addEventListener('scroll', function () { if (!ticking) { ticking = true; requestAnimationFrame(function () { spy(); ticking = false; }); } }, { passive: true });
  spy();

  /* ---------- Phone and tablet menu ---------- */
  (function menu() {
    var b = $('menuBtn');
    if (!b) return;
    function set(open) { header.classList.toggle('menu-open', open); b.setAttribute('aria-expanded', open ? 'true' : 'false'); }
    function isOpen() { return header.classList.contains('menu-open'); }
    b.onclick = function () { set(!isOpen()); };
    /* pointerdown for «outside»: Safari on iPhone does not always send a click from non-interactive areas */
    document.addEventListener('pointerdown', function (e) { if (isOpen() && !header.contains(e.target)) set(false); });
    header.addEventListener('click', function (e) { if (e.target.closest('#nav a, .name')) set(false); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && isOpen()) { set(false); b.focus(); } });
    header.addEventListener('focusout', function (e) { if (isOpen() && e.relatedTarget && !header.contains(e.relatedTarget)) set(false); });
  })();

  /* ---------- Change of language: same milestone, same view, same draft ----------
     Both pages are built from the same data, so the n-th block in one is the n-th block in the other.
     The state lives in this tab only and is erased as soon as it is read. */
  (function keepPlace() {
    var KEY = 'lang-switch';
    var BLOCKS = 'main > section, .hs-rest, .ev, .row, .pr, #kit, .ct, footer';
    var FIELDS = ['name', 'email', 'reason', 'message'];
    function offset() { return header ? header.getBoundingClientRect().bottom : 0; }
    if (langBtn) langBtn.addEventListener('click', function (e) {
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.button) return;
      var blocks = all(BLOCKS), at = -1, share = 0, line = offset() + 1;
      for (var i = 0; i < blocks.length; i++) {
        var r = blocks[i].getBoundingClientRect();
        /* the last one that starts above the header line and is still on screen */
        if (r.height && r.top <= line && r.bottom > line) { at = i; share = (line - r.top) / r.height; }
      }
      var tl = $('tl'), kit = $('kit'), form = $('cf');
      var state = {
        to: langBase, at: window.scrollY > 40 ? at : -1, share: share,
        view: tl && tl.getAttribute('data-view'), kit: !!(kit && kit.open),
        fields: form ? FIELDS.map(function (k) { return form.elements[k].value; }) : []
      };
      try { sessionStorage.setItem(KEY, JSON.stringify(state)); } catch (x) { return; /* the plain link still works */ }
      e.preventDefault();
      location.href = langBtn.getAttribute('href').split('#')[0];
    });
    var saved = null;
    try { saved = JSON.parse(sessionStorage.getItem(KEY)); sessionStorage.removeItem(KEY); } catch (x) { saved = null; }
    if (!saved || saved.to !== location.pathname) return;
    var tl = $('tl'), kit = $('kit'), form = $('cf');
    if (tl && saved.view === 'full') $('toggleView').click();
    if (kit && saved.kit) kit.open = true;
    if (form) FIELDS.forEach(function (k, i) { if (saved.fields[i]) form.elements[k].value = saved.fields[i]; });
    if (saved.at < 0) return;
    var block = all(BLOCKS)[saved.at];
    if (!block) return;
    /* what is already on screen appears at once */
    block.classList.add('in');
    function place() {
      var r = block.getBoundingClientRect();
      window.scrollTo({ top: Math.max(0, window.scrollY + r.top + saved.share * r.height - offset() - 1), behavior: 'instant' });
      spy();
    }
    place();
    /* once more when fonts and images have settled, unless the person has already moved */
    var moved = false;
    ['wheel', 'touchstart', 'keydown'].forEach(function (n) { window.addEventListener(n, function () { moved = true; }, { once: true, passive: true }); });
    window.addEventListener('load', function () { if (!moved) requestAnimationFrame(place); });
  })();

  /* ---------- Copy helpers ---------- */
  function copy(text, out) {
    function ok() { out.textContent = I.copied; }
    function bad() { out.textContent = I.copy_error; }
    try { navigator.clipboard.writeText(text).then(ok, bad); } catch (e) { bad(); }
  }
  var copyBio = $('copyBio');
  if (copyBio) copyBio.onclick = function () { copy($('bioTxt').textContent, $('bioMsg')); };

  /* ---------- Contact: copy the address, and a form that sends through the mailbox Worker ---------- */
  var cCopy = $('cCopy');
  if (cCopy) cCopy.onclick = function () { copy(cCopy.getAttribute('data-email'), $('cCopyMsg')); };

  var cf = $('cf');
  if (cf) {
    var msg = $('cMsg'), btn = $('cSend'), widget = null, loading = null;
    var mail = cCopy.getAttribute('data-email');
    var token = '', waiting = null;
    var FIELDS = ['name', 'email', 'reason', 'message'];
    var toolName = cf.getAttribute('toolname');
    /* what the agent last caused to appear in the status line, so only that note is cleared when it stops */
    var agentNote = false;
    var showAgent = function (text) { agentNote = true; msg.textContent = text; };
    var clearAgent = function () { if (agentNote) { agentNote = false; msg.textContent = ''; } };
    cf.addEventListener('reset', clearAgent);

    /* The anti-bot script is only requested once somebody starts using the form. */
    var loadCheck = function () {
      if (loading) return loading;
      loading = new Promise(function (resolve, reject) {
        var sc = document.createElement('script');
        sc.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
        sc.onload = function () {
          widget = window.turnstile.render('#cTurnstile', {
            sitekey: cf.getAttribute('data-sitekey'), theme: 'dark', appearance: 'interaction-only',
            language: cf.getAttribute('data-lang'),
            callback: function (t) { token = t; if (waiting) waiting(t); },
            'expired-callback': function () { token = ''; },
            'error-callback': function () { if (waiting) waiting(''); }
          });
          resolve();
        };
        sc.onerror = function () { loading = null; reject(new Error('blocked')); };
        document.head.appendChild(sc);
      });
      return loading;
    };
    var getToken = function () {
      return loadCheck().then(function () {
        if (token) return token;
        return new Promise(function (resolve) {
          var timer = setTimeout(function () { waiting = null; resolve(''); }, 60000);
          waiting = function (t) { clearTimeout(timer); waiting = null; resolve(t); };
        });
      });
    };
    cf.addEventListener('focusin', function () { loadCheck().catch(function () {}); });

    /* Field by field, what is missing or wrong. Used for the agent's answer and for the note the person sees. */
    var problems = function () {
      var list = [];
      FIELDS.forEach(function (k) {
        var f = cf.elements[k], v = f.value.trim(), why = null;
        if (!v) why = I.field_required;
        else if (v.length > f.maxLength) why = I.field_too_long;
        else if (!f.checkValidity()) why = I.field_invalid;
        /* a field is wrong whenever one of the checks failed, even if its text is missing from the page */
        if (why !== null) list.push({ field: k, value: f.value.slice(0, 80), message: why || '' });
      });
      return list;
    };
    var labelsOf = function (list) {
      return list.map(function (p) {
        var l = cf.elements[p.field].labels;
        return l && l[0] ? l[0].textContent.trim().toLowerCase().replace(/^(tu|your) /, '') : p.field;
      }).join(', ');
    };

    /* Every outcome that reaches an agent is a resolved object, never a rejection or a bare string. */
    /* The form has novalidate so that a submit by an agent always reaches the handler below and gets field-level
       answers; a person still gets the browser's own messages through reportValidity(). */
    var deliver = function () {
      var data = {};
      FIELDS.forEach(function (k) { data[k] = cf.elements[k].value; });
      btn.disabled = true;
      msg.textContent = token ? I.sending : I.check_wait;
      return getToken().then(function (t) {
        if (!t) throw { code: 'CHECK_FAILED', retryable: true };
        data.token = t;
        msg.textContent = I.sending;
        return fetch(cf.getAttribute('data-api'), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
      }).then(function (res) {
        if (!res.ok) {
          throw { code: res.status === 403 ? 'CHECK_FAILED' : res.status === 400 ? 'INVALID_FIELDS' : 'SEND_FAILED', retryable: res.status !== 400 };
        }
        agentNote = false;
        msg.textContent = I.sent;
        /* Resetting at once would count as the agent cancelling (AbortError) before it got the answer. */
        setTimeout(function () { cf.reset(); }, 150);
        return { status: 'sent', message: I.sent };
      }).catch(function (err) {
        var link = document.createElement('a');
        link.href = 'mailto:' + mail; link.textContent = mail;
        msg.textContent = I.send_error + ' ';
        msg.appendChild(link); msg.appendChild(document.createTextNode('.'));
        agentNote = false;
        var code = err && err.code ? err.code : (err && err.message === 'blocked' ? 'CHECK_UNAVAILABLE' : 'NETWORK');
        return { error: I.send_error + ' ' + mail + '.', code: code, retryable: err && err.retryable === false ? false : true, alternative: mail };
      }).then(function (result) {
        btn.disabled = false;
        token = '';
        if (widget !== null && window.turnstile) window.turnstile.reset(widget);
        msg.scrollIntoView({ block: 'nearest' });
        return result;
      });
    };
    cf.addEventListener('submit', function (e) {
      e.preventDefault();
      /* WebMCP: when an agent submitted the form, answer it with a resolved result (field errors included) */
      var agent = e.agentInvoked && e.respondWith;
      FIELDS.forEach(function (k) { cf.elements[k].value = cf.elements[k].value.trim(); });
      if (btn.disabled) {
        if (agent) e.respondWith(Promise.resolve({ error: I.busy, code: 'BUSY', retryable: true }));
        return;
      }
      if (agent) {
        var errors = problems();
        if (errors.length) {
          showAgent(I.agent_missing + ' ' + labelsOf(errors) + '.');
          e.respondWith(Promise.resolve(errors));
          return;
        }
        e.respondWith(deliver());
        return;
      }
      if (!cf.reportValidity()) return;
      deliver();
    });

    /* WebMCP (draft). A browser that reads the form's toolname/tooldescription attributes (it adds agentInvoked to
       submit events) already makes the tool from the form, waits for the person to press Send and answers the agent
       through the submit handler above. Registering the same name from script as well would let whichever ran first
       win, so the script version is only for browsers that offer registerTool without the form support.
       Both only fill the form: the person reviews it and presses Send. */
    var context = document.modelContext || navigator.modelContext;
    var readsFormAttributes = typeof SubmitEvent !== 'undefined' && 'agentInvoked' in SubmitEvent.prototype;
    if (context && context.registerTool && !readsFormAttributes) {
      var properties = {};
      FIELDS.forEach(function (k) {
        var field = cf.elements[k];
        properties[k] = { type: 'string', description: field.getAttribute('toolparamdescription'), maxLength: field.maxLength };
      });
      try {
        var registered = context.registerTool({
          name: toolName,
          description: cf.getAttribute('tooldescription'),
          inputSchema: { type: 'object', properties: properties, required: FIELDS },
          execute: function (input) {
            try {
              /* only the fields that came with text are written; what the person typed stays */
              var given = input && typeof input === 'object' ? input : {};
              FIELDS.forEach(function (k) {
                var field = cf.elements[k], value = given[k];
                if (typeof value === 'string' && value.trim()) field.value = value.trim().slice(0, field.maxLength);
              });
              var errors = problems();
              loadCheck().catch(function () {});
              cf.scrollIntoView();
              if (errors.length) {
                var text = I.agent_missing + ' ' + labelsOf(errors) + '.';
                showAgent(text);
                return { error: text, code: 'FIELDS_INCOMPLETE', retryable: true, fields: errors };
              }
              showAgent(I.agent_filled);
              return { status: 'requires_user_action', message: I.agent_filled };
            } catch (err) {
              return { error: I.agent_failed, code: 'INTERNAL', retryable: false };
            }
          }
        });
        /* a refused or already-taken name must not surface as an unhandled rejection */
        if (registered && registered.catch) registered.catch(function () {});
      } catch (e) { /* same case, thrown directly */ }
    }

    /* WebMCP lifecycle: tell the person when an agent starts or stops working on the form.
       Chrome 156 fires these on document.modelContext; earlier builds fired them on window. */
    var events = context && 'ontoolactivated' in context ? context : window;
    var mine = function (e) { return !e.toolName || e.toolName === toolName; };
    events.addEventListener('toolactivated', function (e) { if (mine(e)) showAgent(I.agent_active); });
    events.addEventListener('toolcancel', function (e) { if (mine(e)) clearAgent(); });
  }
})();
