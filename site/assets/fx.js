// Small interaction details. Each one is optional: without it the page reads the same.
(function () {
  'use strict';

  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  const mouse = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
  const observes = 'IntersectionObserver' in window;
  const $$ = (s) => Array.from(document.querySelectorAll(s));
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

  function make(tag, className) {
    const el = document.createElement(tag);
    el.className = className;
    return el;
  }

  /* ---------- magnetic primary buttons and cursor glow (mouse only) ---------- */
  if (mouse) {
    const PAD = 28;
    const magnets = $$('.btn:not(.btn-ghost)').map((el) => ({ el, x: 0, y: 0 }));
    magnets.forEach((m) => m.el.classList.add('fx-magnet'));

    const glow = make('div', 'fx-glow');
    glow.setAttribute('aria-hidden', 'true');
    document.body.appendChild(glow);

    let px = 0;
    let py = 0;
    let gx = 0;
    let gy = 0;
    let frame = 0;
    let shown = false;
    let moved = false;

    const release = (m) => {
      if (!m.x && !m.y) return;
      m.x = 0;
      m.y = 0;
      m.el.style.translate = '';
    };

    const pull = () => {
      magnets.forEach((m) => {
        const r = m.el.getBoundingClientRect();
        if (!r.width) return;
        // Measure from where the button rests, not where it has been pulled to
        const cx = r.left + r.width / 2 - m.x;
        const cy = r.top + r.height / 2 - m.y;
        const dx = px - cx;
        const dy = py - cy;
        if (Math.abs(dx) > r.width / 2 + PAD || Math.abs(dy) > r.height / 2 + PAD) return release(m);
        const max = m.el.classList.contains('btn-small') ? 3 : 6;
        m.x = clamp(dx * 0.16, -max, max);
        m.y = clamp(dy * 0.28, -max, max);
        m.el.style.translate = m.x.toFixed(1) + 'px ' + m.y.toFixed(1) + 'px';
      });
    };

    const tick = () => {
      if (moved) {
        moved = false;
        pull();
      }
      gx += (px - gx) * 0.14;
      gy += (py - gy) * 0.14;
      glow.style.transform = 'translate3d(' + gx.toFixed(1) + 'px,' + gy.toFixed(1) + 'px,0)';
      frame = Math.abs(px - gx) + Math.abs(py - gy) > 0.5 ? requestAnimationFrame(tick) : 0;
    };

    window.addEventListener('pointermove', (e) => {
      if (e.pointerType !== 'mouse') return;
      px = e.clientX;
      py = e.clientY;
      moved = true;
      if (!shown) {
        shown = true;
        gx = px;
        gy = py;
        glow.classList.add('on');
      }
      if (!frame) frame = requestAnimationFrame(tick);
    }, { passive: true });

    const leave = () => {
      shown = false;
      moved = false;
      glow.classList.remove('on');
      magnets.forEach(release);
    };
    document.documentElement.addEventListener('pointerleave', leave);
    window.addEventListener('blur', leave);
    window.addEventListener('scroll', () => magnets.forEach(release), { passive: true });
  }

  /* ---------- experience line fills as you scroll ---------- */
  const timeline = document.querySelector('.timeline');
  if (timeline) {
    const parts = Array.from(timeline.querySelectorAll('.what'));
    timeline.classList.add('fx-timeline');
    let queued = 0;
    const fill = () => {
      queued = 0;
      const line = window.innerHeight * 0.65;
      const rects = parts.map((p) => p.getBoundingClientRect());
      parts.forEach((part, i) => {
        const r = rects[i];
        const done = r.height ? clamp((line - r.top) / r.height, 0, 1) : 0;
        part.style.setProperty('--fx-fill', done.toFixed(3));
        part.classList.toggle('fx-reached', line >= r.top + 12);
      });
    };
    const queue = () => { if (!queued) queued = requestAnimationFrame(fill); };
    window.addEventListener('scroll', queue, { passive: true });
    window.addEventListener('resize', queue);
    timeline.addEventListener('transitionend', queue); // entries move while they fade in
    queue();
  }

  if (!observes) return;

  function once(elements, options, run) {
    const io = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        io.unobserve(entry.target);
        run(entry.target);
      });
    }, options);
    elements.forEach((el) => io.observe(el));
  }

  /* ---------- tags arrive one after another ---------- */
  const tagLists = $$('.tags');
  tagLists.forEach((list) => list.classList.add('fx-tags'));
  once(tagLists, { threshold: 0.2 }, (list) => {
    const items = Array.from(list.children);
    items.forEach((li, i) => { li.style.transitionDelay = 120 + i * 45 + 'ms'; });
    list.classList.add('fx-tags-in');
    setTimeout(() => {
      list.classList.remove('fx-tags', 'fx-tags-in');
      items.forEach((li) => { li.style.transitionDelay = ''; });
    }, 120 + items.length * 45 + 600);
  });

  /* ---------- section headings "decode" ---------- */
  // The real text never changes: it turns transparent and a hidden-from-screen-readers
  // copy scrambles on top of it, then the copy is removed and the original node put back.
  const GLYPHS = 'abcdeghknopqrsuvxyz0123456789<>/_#*';
  const running = new Set();

  function decode(heading) {
    const node = Array.from(heading.childNodes).find((n) => n.nodeType === Node.TEXT_NODE && n.textContent.trim());
    if (!node) return;
    const word = node.textContent.trim();
    const box = make('span', 'fx-decode');
    const real = make('span', 'fx-decode-real');
    const over = make('span', 'fx-decode-over');
    over.setAttribute('aria-hidden', 'true');
    heading.replaceChild(box, node);
    real.appendChild(node);
    box.append(real, over);

    const DURATION = 700;
    const start = performance.now();
    let frame = 0;
    let painted = 0;
    let timer = 0;
    const finish = () => {
      cancelAnimationFrame(frame);
      clearTimeout(timer);
      running.delete(finish);
      if (box.parentNode) box.parentNode.replaceChild(node, box);
    };
    const step = (now) => {
      const t = (now - start) / DURATION;
      if (t >= 1) return finish();
      if (now - painted > 45) {
        painted = now;
        const fixed = Math.floor(clamp(t, 0, 1) * word.length);
        let text = word.slice(0, fixed);
        for (let i = fixed; i < word.length; i++) {
          text += word[i] === ' ' ? ' ' : GLYPHS[Math.floor(Math.random() * GLYPHS.length)];
        }
        over.textContent = text;
      }
      frame = requestAnimationFrame(step);
    };
    running.add(finish);
    timer = setTimeout(finish, DURATION + 300); // in case animation frames are paused
    step(start);
  }

  once($$('main h2'), { threshold: 0.6 }, decode);
  const finishAll = () => Array.from(running).forEach((finish) => finish());
  document.addEventListener('visibilitychange', finishAll);
  window.addEventListener('beforeprint', finishAll);
})();
