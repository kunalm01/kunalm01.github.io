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
  const themeButton = $('[data-theme-toggle]');
  themeButton.addEventListener('click', () => {
    if (!document.startViewTransition || reduced) { toggleTheme(); return; }
    const spot = themeButton.getBoundingClientRect();
    const x = spot.left + spot.width / 2;
    const y = spot.top + spot.height / 2;
    const reach = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y));
    root.classList.add('theme-wipe');
    const change = document.startViewTransition(toggleTheme);
    change.ready.then(() => root.animate(
      { clipPath: ['circle(0px at ' + x + 'px ' + y + 'px)', 'circle(' + reach + 'px at ' + x + 'px ' + y + 'px)'] },
      { duration: 420, easing: 'cubic-bezier(.4, 0, .2, 1)', pseudoElement: '::view-transition-new(root)' },
    )).catch(() => { /* skipped: the theme has still changed */ });
    change.finished.finally(() => root.classList.remove('theme-wipe'));
  });
  $('[data-year]').textContent = String(new Date().getFullYear());

  // Section menu on narrow screens
  const header = $('.nav');
  const menu = $('.menu-button');
  const setMenu = (open) => {
    header.classList.toggle('open', open);
    menu.setAttribute('aria-expanded', String(open));
  };
  menu.addEventListener('click', () => setMenu(!header.classList.contains('open')));
  $('#site-nav').addEventListener('click', (e) => { if (e.target.closest('a')) setMenu(false); });
  document.addEventListener('pointerdown', (e) => { if (!header.contains(e.target)) setMenu(false); });
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || !header.classList.contains('open')) return;
    setMenu(false);
    menu.focus({ preventScroll: true });
  });

  // Scroll progress
  const bar = $('.progress span');
  function onScroll() {
    const max = root.scrollHeight - window.innerHeight;
    bar.style.transform = 'scaleX(' + (max > 0 ? Math.min(1, window.scrollY / max) : 0) + ')';
  }
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  const revealables = $$('.reveal');
  root.classList.add('reveal-ready');
  if ('IntersectionObserver' in window) {
    const io = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        entry.target.classList.add('in');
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
  const open = (url) => () => { window.open(url, '_blank', 'noopener,noreferrer'); };
  const commands = [
    ['30-second summary', () => window.portfolio.openSummary()],
    ['Explain in plain English', () => window.portfolio.setLens('plain')],
    ['Explain technically', () => window.portfolio.setLens('tech')],
    ['Under the hood (live page stats)', () => window.portfolio.toggleHud()],
    ['Go to AI engineering', go('ai')],
    ['Go to architecture', go('lab')],
    ['Go to experience', go('work')],
    ['Go to projects', go('projects')],
    ['Go to skills and certifications', go('skills')],
    ['Go to about', go('about')],
    ['Go to contact', go('contact')],
    ['Download resume', () => $('a[download]').click()],
    ['Switch light / dark', () => $('[data-theme-toggle]').click()],
    ['Open LinkedIn', open('https://www.linkedin.com/in/kunal-madan/')],
    ['Open GitHub', open('https://github.com/kunalm01')],
    ['Open knowyourcode', open('https://knowyourcode.pages.dev')],
    ['Open Redmargin', open('https://kunalm01.github.io/redmargin/')],
    ['Open Ballast', open('https://github.com/kunalm01/ballast')],
    ['Open Shushot', open('https://kunalm01.github.io/shushot/')],
    ['Open Overlap', open('https://kunalm01.github.io/overlap/')],
    ['Open Cloud Janitor', open('https://github.com/kunalm01/cloud-janitor')],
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
    document.querySelectorAll('dialog[open]').forEach((d) => d.close());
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
