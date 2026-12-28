// Developer-flavoured extras: status bar, file labels, profile-as-code viewer and shortcuts.
(function () {
  'use strict';

  const root = document.documentElement;
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => Array.from(el.querySelectorAll(s));
  const make = (tag, className, text) => {
    const el = document.createElement(tag);
    if (className) el.className = className;
    if (text !== undefined) el.textContent = text;
    return el;
  };
  const store = {
    get(key) { try { return localStorage.getItem(key); } catch (e) { return null; } },
    set(key, value) { try { localStorage.setItem(key, value); } catch (e) { /* storage blocked */ } },
  };

  /* Light / dark switch state */
  const themeSwitch = $('[data-theme-toggle]');
  function syncSwitch() {
    const light = root.dataset.theme === 'light';
    themeSwitch.setAttribute('aria-checked', String(light));
    const bar = $('meta[name="theme-color"]');
    if (bar) bar.content = light ? '#faf7f2' : '#0f0d0a';
  }
  window.addEventListener('themechange', () => { syncSwitch(); drawStatus(); });
  syncSwitch();

  /* File-name labels above each section heading */
  const files = { ai: 'agents.md', work: 'experience.ts', lab: 'architecture.drawio', projects: 'projects/', skills: 'skills.yaml', about: 'about.md', contact: 'contact.sh' };
  Object.keys(files).forEach((id) => {
    const heading = document.querySelector('#' + id + ' h2');
    if (!heading) return;
    const tag = make('p', 'filetag', '// ' + files[id]);
    tag.setAttribute('aria-hidden', 'true');
    heading.before(tag);
  });

  /* Profile as code */
  const sources = {
    'profile.ts': [
      '// Same facts as the rest of the page, in my native format.',
      'export const kunal = {',
      "  role: 'Software Development Engineer 2',",
      "  company: 'Kickdrum',",
      "  location: 'Bengaluru, India',",
      "  since: '2024-07',",
      "  focus: ['backend', 'cloud', 'full-stack', 'AI'],",
      "  education: { degree: 'B.E. Computer Engineering', cgpa: 8.6 },",
      "  certified: ['AWS ML Engineer Associate', 'AWS AI Practitioner'],",
      '} as const;',
    ],
    'stack.yaml': [
      '# What I work with',
      'languages: [Python, TypeScript, JavaScript, Java, SQL, C++]',
      'cloud:     [AWS, Azure, AWS CDK, Terraform, Docker]',
      'delivery:  [GitHub Actions, CI/CD]',
      'backend:   [Node.js, FastAPI, Spring Boot, OAuth 2.0]',
      'data:      [PostgreSQL, MySQL]',
      'ai:        [LLM integrations, MCP, prompt engineering]',
    ],
    'hire.sh': [
      '#!/bin/sh',
      '# Three steps to get in touch',
      'curl -O https://kunalm01.github.io/assets/Kunal-Madan-Resume.pdf',
      'open "https://www.linkedin.com/in/kunal-madan-a0643a1ba/"',
      'echo "Say hello, and tell me what you are building."',
    ],
  };
  const pattern = /((?:^|\s)\/\/.*|^#.*)|('[^']*'|"[^"]*"|`[^`]*`)|\b(export|const|as|string|curl|open|echo)\b|\b(\d+(?:\.\d+)?)\b|([A-Za-z_]\w*)(?=\s*:(?!\/\/))/g;
  const kinds = ['c-comment', 'c-string', 'c-keyword', 'c-number', 'c-key'];

  function highlight(line, into) {
    let last = 0;
    line.replace(pattern, (...args) => {
      const match = args[0];
      const offset = args[args.length - 2];
      const kind = args.slice(1, 6).findIndex((g) => g !== undefined);
      into.append(line.slice(last, offset), make('span', kinds[kind], match));
      last = offset + match.length;
      return match;
    });
    into.append(line.slice(last));
  }

  const editor = $('[data-editor]');
  if (editor) {
    const tabs = make('div', 'ed-tabs');
    tabs.setAttribute('role', 'tablist');
    tabs.setAttribute('aria-label', 'Profile files');
    const copy = make('button', 'ed-copy', 'copy');
    copy.type = 'button';
    const code = make('ol', 'ed-code');
    code.id = 'ed-panel';
    code.setAttribute('role', 'tabpanel');
    code.tabIndex = 0;
    let current = 'profile.ts';
    const buttons = Object.keys(sources).map((name, i) => {
      const b = make('button', '', name);
      b.type = 'button';
      b.id = 'ed-tab-' + i;
      b.setAttribute('role', 'tab');
      b.setAttribute('aria-controls', 'ed-panel');
      b.addEventListener('click', () => select(name));
      tabs.appendChild(b);
      return b;
    });
    function select(name) {
      current = name;
      copy.textContent = 'copy';
      buttons.forEach((b) => {
        const on = b.textContent === name;
        b.setAttribute('aria-selected', String(on));
        b.tabIndex = on ? 0 : -1;
        if (on) code.setAttribute('aria-labelledby', b.id);
      });
      code.textContent = '';
      sources[name].forEach((line, i) => {
        const li = make('li');
        li.style.animationDelay = i * 35 + 'ms';
        const text = make('code');
        highlight(line, text);
        li.appendChild(text);
        code.appendChild(li);
      });
    }
    tabs.addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      const i = buttons.findIndex((b) => b.textContent === current);
      const next = buttons[(i + (e.key === 'ArrowRight' ? 1 : buttons.length - 1)) % buttons.length];
      select(next.textContent);
      next.focus();
    });
    copy.addEventListener('click', () => {
      if (!navigator.clipboard) { copy.textContent = 'unavailable'; return; }
      navigator.clipboard.writeText(sources[current].join('\n')).then(
        () => { copy.textContent = 'copied ✓'; setTimeout(() => { copy.textContent = 'copy'; }, 2000); },
        () => { copy.textContent = 'blocked'; },
      );
    });
    const bar = make('div', 'ed-bar');
    bar.append(tabs, copy);
    editor.append(bar, code);
    select(current);
  }

  /* Status bar */
  const bar = make('div', 'statusbar js-only');
  const item = (text, label, action) => {
    const el = make(action ? 'button' : 'span', 'sb', text);
    if (action) {
      el.type = 'button';
      el.title = label;
      el.addEventListener('click', action);
    }
    bar.appendChild(el);
    return el;
  };
  item('⎇ main');
  const fileItem = item('~/home');
  bar.appendChild(make('span', 'sb-space'));
  const lineItem = item('Ln 1');
  const lensItem = item('', 'Switch between plain English and technical (L)', () => toggleLens());
  const themeItem = item('', 'Switch light or dark (T)', () => themeSwitch.click());
  item('? shortcuts', 'Keyboard shortcuts', () => openKeys());
  document.body.appendChild(bar);

  let currentFile = '~/home';
  function drawStatus() {
    lineItem.textContent = 'Ln ' + (1 + Math.round(window.scrollY / 24));
    lensItem.textContent = root.dataset.lens === 'plain' ? 'Plain English' : 'Technical';
    themeItem.textContent = root.dataset.theme === 'light' ? '☀ light' : '☾ dark';
    fileItem.textContent = currentFile;
  }
  window.addEventListener('scroll', () => {
    const past = $$('main section[id]').filter((s) => s.getBoundingClientRect().top < window.innerHeight * 0.45).pop();
    currentFile = past && files[past.id] ? '~/' + files[past.id] : '~/home';
    drawStatus();
  }, { passive: true });
  window.addEventListener('lenschange', drawStatus);
  drawStatus();

  function toggleLens() {
    window.portfolio.setLens(root.dataset.lens === 'plain' ? 'tech' : 'plain');
  }

  /* Keyboard shortcuts */
  const keys = $('.keys');
  const enabled = $('[data-keys-enabled]');
  enabled.checked = store.get('shortcuts') !== 'off';
  enabled.addEventListener('change', () => store.set('shortcuts', enabled.checked ? 'on' : 'off'));
  function openKeys() {
    if (typeof keys.showModal === 'function' && !keys.open) keys.showModal();
  }
  keys.addEventListener('click', (e) => {
    const r = keys.getBoundingClientRect(); const outside = e.target === keys && (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom);
    if (outside || e.target.closest('[data-close]')) keys.close();
  });

  const actions = {
    t: () => themeSwitch.click(),
    l: toggleLens,
    s: () => window.portfolio.openSummary(),
    h: () => window.portfolio.toggleHud && window.portfolio.toggleHud(),
    '?': openKeys,
    '/': () => {
      const input = $('#term-input');
      input.scrollIntoView({ block: 'center' });
      input.focus({ preventScroll: true });
    },
  };
  document.addEventListener('keydown', (e) => {
    if (!enabled.checked || e.metaKey || e.ctrlKey || e.altKey || e.repeat) return;
    const target = e.target;
    if (target.closest && target.closest('input, textarea, select, [contenteditable], dialog')) return;
    if (document.querySelector('dialog[open]')) return;
    const action = actions[e.key.toLowerCase()];
    if (!action) return;
    e.preventDefault();
    action();
  });

  /* A note for people who open the console */
  console.log('%c>_ kunal.madan', 'font: 600 18px monospace');
  console.log('You read consoles too. The source is plain HTML, CSS and JS: https://github.com/kunalm01/kunalm01.github.io\nPress ? on the page for shortcuts.');
})();
