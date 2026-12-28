// Shared movement: a highlight that glides between tabs, boxes that resize smoothly when
// their contents change, and fade-ins for new contents. Everything here is decoration.
(function () {
  'use strict';

  const calm = window.matchMedia('(prefers-reduced-motion: reduce)');
  const EASE = 'cubic-bezier(.22, .8, .24, 1)';
  const $$ = (s, el = document) => Array.from(el.querySelectorAll(s));

  /* ---------- the gliding highlight ---------- */
  function glide(box, selector, kind) {
    const mark = document.createElement('span');
    mark.className = 'glider glider-' + kind;
    mark.setAttribute('aria-hidden', 'true');
    box.classList.add('has-glider');
    let placed = false;
    function place() {
      if (!mark.isConnected) box.prepend(mark);
      const on = box.querySelector(selector);
      if (!on || !on.offsetWidth) {
        mark.style.opacity = '0';
        placed = false;
        return;
      }
      // Arrive in place the first time, glide afterwards
      mark.classList.toggle('glider-move', placed);
      const under = kind === 'line';
      mark.style.opacity = '1';
      mark.style.width = on.offsetWidth + 'px';
      mark.style.height = (under ? 2 : on.offsetHeight) + 'px';
      mark.style.transform = 'translate(' + on.offsetLeft + 'px,' + (under ? on.offsetTop + on.offsetHeight + 3 : on.offsetTop) + 'px)';
      placed = true;
    }
    new MutationObserver(place).observe(box, { subtree: true, attributes: true, attributeFilter: ['aria-selected', 'aria-pressed', 'aria-current'] });
    if ('ResizeObserver' in window) new ResizeObserver(place).observe(box);
    window.addEventListener('resize', place);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(place);
    place();
  }

  /* ---------- boxes that grow and shrink instead of jumping ---------- */
  function smoothHeight(box) {
    if (!box || !('ResizeObserver' in window) || !box.animate) return;
    let from = box.offsetHeight;
    let running = null;
    new ResizeObserver(() => { if (!running) from = box.offsetHeight; }).observe(box);
    new MutationObserver(() => {
      const start = running ? box.offsetHeight : from;
      if (running) running.cancel();
      running = null;
      const to = box.offsetHeight;
      from = to;
      if (calm.matches || !start || !to || Math.abs(to - start) < 3) return;
      running = box.animate(
        [{ height: start + 'px', minHeight: 0, overflow: 'clip' }, { height: to + 'px', minHeight: 0, overflow: 'clip' }],
        { duration: 340, easing: EASE },
      );
      running.onfinish = () => { running = null; };
    }).observe(box, { childList: true, subtree: true });
  }

  /* ---------- new contents fade up ---------- */
  function fadeIn(box, selector) {
    if (!box || !box.animate) return;
    new MutationObserver(() => {
      if (calm.matches) return;
      $$(selector, box).forEach((el, i) => el.animate(
        [{ opacity: 0, translate: '0 7px' }, { opacity: 1, translate: '0 0' }],
        { duration: 260, delay: Math.min(i * 30, 150), easing: EASE, fill: 'backwards' },
      ));
    }).observe(box, { childList: true });
  }

  $$('.arch-tabs').forEach((el) => glide(el, '[aria-selected="true"]', 'pill'));
  $$('.lens-switch').forEach((el) => glide(el, '[aria-pressed="true"]', 'pill'));
  $$('.ed-tabs').forEach((el) => glide(el, '[aria-selected="true"]', 'tab'));
  $$('.nav nav').forEach((el) => glide(el, 'a[aria-current="true"]', 'line'));

  $$('.arch-view, .arch-detail, .ed-code, .evidence, .palette ul').forEach(smoothHeight);

  const detail = document.querySelector('.arch-detail');
  if (detail) {
    fadeIn(detail.querySelector('h4'), 'h4');
    fadeIn(detail.lastElementChild, ':scope > *');
  }
})();
