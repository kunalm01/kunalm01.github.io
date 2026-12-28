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

  /* ---------- text "decrypts" into place ---------- */
  // Each word turns transparent while a copy, hidden from screen readers, scrambles on top
  // of it. The words keep their real width so nothing moves, and the original text node
  // is put back afterwards.
  const GLYPHS = '01<>/\\{}[]#$%&*=+_?!ABCDEF';
  const WORD_MS = 420;
  const jobs = new Set();
  let loop = 0;
  let painted = 0;

  const noise = (n) => Array.from({ length: n }, () => GLYPHS[Math.floor(Math.random() * GLYPHS.length)]).join('');

  function finish(job) {
    if (!jobs.delete(job)) return;
    clearTimeout(job.timer);
    job.parts.forEach(({ node, pieces }) => {
      if (pieces[0].parentNode) pieces[0].parentNode.insertBefore(node, pieces[0]);
      pieces.forEach((piece) => piece.remove());
    });
  }

  function paint(job, now) {
    const t = now - job.start;
    if (t >= job.duration) return finish(job);
    const gap = job.words.length > 1 ? (job.duration - WORD_MS) / (job.words.length - 1) : 0;
    job.words.forEach((w, i) => {
      const fixed = Math.floor(clamp((t - i * gap) / WORD_MS, 0, 1) * w.text.length);
      w.done.textContent = w.text.slice(0, fixed);
      w.rest.textContent = noise(w.text.length - fixed);
    });
  }

  function step(now) {
    if (now - painted > 45) {
      painted = now;
      jobs.forEach((job) => paint(job, now));
    }
    loop = jobs.size ? requestAnimationFrame(step) : 0;
  }

  function decode(el) {
    if (document.hidden || !el.getClientRects().length) return;
    jobs.forEach((job) => { if (job.el.contains(el) || el.contains(job.el)) finish(job); });

    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    const nodes = [];
    while (walker.nextNode()) {
      const parent = walker.currentNode.parentElement;
      if (walker.currentNode.textContent.trim() && !parent.closest('[aria-hidden="true"], svg, button') && parent.getClientRects().length) {
        nodes.push(walker.currentNode);
      }
    }

    const job = { el, words: [], parts: [] };
    nodes.forEach((node) => {
      const color = getComputedStyle(node.parentElement).color;
      const clipped = color === 'rgba(0, 0, 0, 0)'; // the gradient name
      const fragment = document.createDocumentFragment();
      node.textContent.split(/(\s+)/).filter(Boolean).forEach((text) => {
        if (!text.trim()) { fragment.append(text); return; }
        const word = make('span', clipped ? 'fx-w fx-w-clip' : 'fx-w');
        const real = make('span', 'fx-w-real');
        const over = make('span', 'fx-w-over');
        const done = make('span', 'fx-w-done');
        const rest = make('span', 'fx-w-noise');
        real.textContent = text;
        over.setAttribute('aria-hidden', 'true');
        if (!clipped) done.style.color = color;
        rest.textContent = noise(text.length);
        over.append(done, rest);
        word.append(real, over);
        fragment.append(word);
        job.words.push({ text, done, rest });
      });
      const pieces = Array.from(fragment.childNodes);
      node.parentNode.replaceChild(fragment, node);
      job.parts.push({ node, pieces });
    });
    if (!job.words.length) return;

    job.duration = Math.min(1500, 500 + job.words.length * 22);
    job.start = performance.now();
    job.timer = setTimeout(() => finish(job), job.duration + 300); // in case frames are paused
    jobs.add(job);
    if (!loop) loop = requestAnimationFrame(step);
  }

  const TEXT = ['main h1 .line', '.eyebrow', '.lede', 'main h2', 'main h3', '.timeline .org', '.what li', '.card > p:not(.links)',
    '.arch-intro', '.about-grid p', '.contact .big', '.earlier li', '.certs li', '.section-note'].join(',');
  once($$(TEXT), { threshold: 0.2 }, decode);

  // Again when the wording changes: plain/technical, or a box in a diagram
  const onScreen = (el) => { const r = el.getBoundingClientRect(); return r.bottom > 0 && r.top < window.innerHeight; };
  window.addEventListener('lenschange', () => setTimeout(() => {
    $$(TEXT).filter((el) => el.querySelector('.lens-tech') && onScreen(el)).forEach(decode);
  }, 60));
  const arch = document.querySelector('[data-arch]');
  if (arch) {
    arch.addEventListener('click', (e) => {
      if (e.target.closest('.arch-tab')) decode(arch.querySelector('.arch-intro'));
      if (e.target.closest('.arch-node, .arch-arrow, .arch-tab')) decode(arch.querySelector('.arch-detail'));
    });
  }

  // And on hover
  if (mouse) {
    const hover = (selector, target) => $$(selector).forEach((el) => {
      el.addEventListener('pointerenter', () => {
        const goal = target ? el.querySelector(target) : el;
        if (goal && !Array.from(jobs).some((job) => job.el === goal)) decode(goal);
      });
    });
    hover('.nav nav a');
    hover('main h2');
    hover('.card', 'h3');
    hover('.skill', 'h3');
    hover('.what h3');
    hover('.earlier li');
  }

  const finishAll = () => Array.from(jobs).forEach(finish);
  document.addEventListener('visibilitychange', finishAll);
  window.addEventListener('beforeprint', finishAll);
})();
