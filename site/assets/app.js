(function () {
  'use strict';

  const root = document.documentElement;
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => Array.from(el.querySelectorAll(s));

  function toggleTheme() {
    root.dataset.theme = root.dataset.theme === 'light' ? 'dark' : 'light';
    try { localStorage.setItem('theme', root.dataset.theme); } catch (e) { /* storage blocked */ }
    window.dispatchEvent(new Event('themechange'));
  }
  window.portfolio = { toggleTheme };
  $('[data-theme-toggle]').addEventListener('click', toggleTheme);
  $('[data-year]').textContent = String(new Date().getFullYear());

  // Scroll progress
  const bar = $('.progress span');
  function onScroll() {
    const max = root.scrollHeight - window.innerHeight;
    bar.style.transform = 'scaleX(' + (max > 0 ? Math.min(1, window.scrollY / max) : 0) + ')';
  }
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  // Reveal on scroll, and count up the stats the first time they show
  function countUp(el) {
    const target = Number(el.dataset.count);
    const start = performance.now();
    function step(now) {
      const t = Math.max(0, Math.min(1, (now - start) / 1100));
      el.textContent = Math.round(target * (1 - Math.pow(1 - t, 3))) + '%';
      if (t < 1) requestAnimationFrame(step);
    }
    requestAnimationFrame(step);
  }
  const revealables = $$('.reveal');
  root.classList.add('reveal-ready');
  if ('IntersectionObserver' in window) {
    const io = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        entry.target.classList.add('in');
        const stat = entry.target.querySelector('[data-count]');
        if (stat && !reduced) countUp(stat);
        io.unobserve(entry.target);
      });
    }, { threshold: 0.08 });
    revealables.forEach((el) => io.observe(el));

    // Highlight the section being read in the nav
    const links = $$('.nav nav a');
    const spy = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        links.forEach((a) => a.setAttribute('aria-current', String(a.hash === '#' + entry.target.id)));
      });
    }, { rootMargin: '-45% 0px -50% 0px' });
    $$('main section[id]').forEach((s) => spy.observe(s));
  } else {
    revealables.forEach((el) => el.classList.add('in'));
  }

  // Typed headline
  const typed = $('[data-typed]');
  const phrases = ['backend services', 'data pipelines', 'MCP integrations', 'AWS infrastructure', 'developer tools'];
  if (!reduced) {
    let phrase = 0;
    let length = phrases[0].length;
    let deleting = true;
    const tick = () => {
      const text = phrases[phrase];
      length += deleting ? -1 : 1;
      typed.textContent = text.slice(0, length);
      let wait = deleting ? 35 : 70;
      if (!deleting && length === text.length) { deleting = true; wait = 1900; }
      else if (deleting && length === 0) { deleting = false; phrase = (phrase + 1) % phrases.length; wait = 250; }
      // Stop after one full cycle so nothing keeps moving next to the text being read
      if (!deleting && phrase === 0 && length === text.length) return;
      setTimeout(tick, wait);
    };
    setTimeout(tick, 1900);
  }

  // Card spotlight and tilt (mouse only)
  if (!reduced && window.matchMedia('(hover: hover) and (pointer: fine)').matches) {
    $$('[data-tilt]').forEach((card) => {
      card.addEventListener('pointermove', (e) => {
        const r = card.getBoundingClientRect();
        const x = (e.clientX - r.left) / r.width;
        const y = (e.clientY - r.top) / r.height;
        card.style.setProperty('--mx', x * 100 + '%');
        card.style.setProperty('--my', y * 100 + '%');
        card.style.setProperty('--rx', (0.5 - y) * 4 + 'deg');
        card.style.setProperty('--ry', (x - 0.5) * 4 + 'deg');
      });
      card.addEventListener('pointerleave', () => {
        card.style.setProperty('--rx', '0deg');
        card.style.setProperty('--ry', '0deg');
      });
    });
  }

  // Command palette
  const dialog = $('.palette');
  const input = $('input', dialog);
  const list = $('ul', dialog);
  const go = (id) => () => {
    const el = document.getElementById(id);
    if (location.hash === '#' + id) el.scrollIntoView(); else location.hash = id;
    el.tabIndex = -1;
    el.focus({ preventScroll: true });
  };
  const open = (url) => () => { window.open(url, '_blank', 'noopener'); };
  const commands = [
    ['Go to experience', go('work')],
    ['Go to projects', go('projects')],
    ['Go to skills and certifications', go('skills')],
    ['Go to about', go('about')],
    ['Go to contact', go('contact')],
    ['Download resume', () => $('a[download]').click()],
    ['Switch theme', toggleTheme],
    ['Open LinkedIn', open('https://www.linkedin.com/in/kunal-madan-a0643a1ba/')],
    ['Open GitHub', open('https://github.com/kunalm01')],
    ['Open ballast', open('https://github.com/kunalm01/ballast')],
    ['Open shushot', open('https://kunalm01.github.io/shushot/')],
    ['Open overlap', open('https://kunalm01.github.io/overlap/')],
    ['Open cloud-janitor', open('https://github.com/kunalm01/cloud-janitor')],
  ];
  let matches = commands;
  let selected = 0;

  function render() {
    list.textContent = '';
    matches.forEach((cmd, i) => {
      const li = document.createElement('li');
      li.id = 'cmd-' + i;
      li.textContent = cmd[0];
      li.setAttribute('role', 'option');
      li.setAttribute('aria-selected', String(i === selected));
      li.addEventListener('click', () => run(i));
      list.appendChild(li);
    });
    const active = list.children[selected];
    if (active) {
      input.setAttribute('aria-activedescendant', active.id);
      active.scrollIntoView({ block: 'nearest' });
    } else {
      input.removeAttribute('aria-activedescendant');
    }
  }
  function run(i) {
    const cmd = matches[i];
    if (!cmd) return;
    dialog.close();
    cmd[1]();
  }
  function showPalette() {
    if (typeof dialog.showModal !== 'function' || dialog.open) return;
    input.value = '';
    matches = commands;
    selected = 0;
    render();
    dialog.showModal();
    input.focus();
  }
  input.addEventListener('input', () => {
    const q = input.value.trim().toLowerCase();
    matches = commands.filter((c) => c[0].toLowerCase().includes(q));
    selected = 0;
    render();
  });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const n = matches.length || 1;
      selected = (selected + (e.key === 'ArrowDown' ? 1 : n - 1)) % n;
      render();
    } else if (e.key === 'Enter') {
      e.preventDefault();
      run(selected);
    }
  });
  dialog.addEventListener('click', (e) => { if (e.target === dialog) dialog.close(); });
  $('[data-open-palette]').addEventListener('click', showPalette);
  document.addEventListener('keydown', (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      if (dialog.open) dialog.close(); else showPalette();
    }
  });
  if (/Mac|iPhone|iPad/.test(navigator.platform)) $('[data-modkey]').textContent = '⌘';
})();
