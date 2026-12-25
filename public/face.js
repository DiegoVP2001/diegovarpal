/* The ":D" face in the footer: its eyes follow the pointer anywhere on the page, and a click makes it wink.
   Loaded by every page that has the footer. */
(function () {
  'use strict';
  var face = document.getElementById('face');
  if (!face) return;
  var eyes = face.querySelector('.eyes'), winking = face.querySelector('.eye');
  var calm = window.matchMedia('(prefers-reduced-motion: reduce)');
  var x = null, y = 0, frame = 0, timer = 0;

  function look() {
    frame = 0;
    if (x === null || calm.matches) { eyes.removeAttribute('transform'); return; }
    var r = face.getBoundingClientRect();
    var dx = x - r.left - r.width / 2, dy = y - r.top - r.height / 2, d = Math.hypot(dx, dy) || 1;
    var k = Math.min(1, d / 220) * 4; /* at most 4 units of the 64 unit drawing */
    eyes.setAttribute('transform', 'translate(' + (dx / d * k).toFixed(2) + ' ' + (dy / d * k).toFixed(2) + ')');
  }
  function queue() { if (!frame) frame = requestAnimationFrame(look); }

  document.addEventListener('pointermove', function (e) { x = e.clientX; y = e.clientY; queue(); }, { passive: true });
  document.addEventListener('pointerdown', function (e) { x = e.clientX; y = e.clientY; queue(); }, { passive: true });
  window.addEventListener('scroll', queue, { passive: true });
  document.documentElement.addEventListener('pointerleave', function (e) { if (e.pointerType === 'mouse') { x = null; queue(); } });
  face.addEventListener('click', function () {
    winking.classList.add('shut');
    clearTimeout(timer);
    timer = setTimeout(function () { winking.classList.remove('shut'); }, 350);
  });
})();
