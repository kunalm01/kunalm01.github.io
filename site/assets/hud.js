// "Under the hood": measurements of this visit, read from the browser. Nothing is sent anywhere.
// Load after app.js, which creates window.portfolio.
(function () {
  'use strict';

  const NA = 'n/a';
  const perf = window.performance;
  const timing = perf && typeof perf.getEntriesByType === 'function';

  /* ---------- reading the numbers ---------- */
  function entries(type) {
    return timing ? perf.getEntriesByType(type) : [];
  }
  const ms = (v) => (!(v > 0) ? NA : v < 1000 ? Math.round(v) + ' ms' : (v / 1000).toFixed(2) + ' s');
  const bytes = (v) => (v < 1024 ? v + ' B' : v < 1048576 ? (v / 1024).toFixed(1) + ' KB' : (v / 1048576).toFixed(2) + ' MB');
  const plural = (n, word) => n + ' ' + word + (n === 1 ? '' : 's');

  function parse(url) {
    try { return new URL(url, location.href); } catch (e) { return null; }
  }

  // The page itself plus everything it fetched over the network
  function requests() {
    return entries('navigation').concat(entries('resource')).filter((r) => {
      const url = parse(r.name);
      return url && url.protocol !== 'data:' && url.protocol !== 'blob:';
    });
  }

  function transferred(list) {
    let total = 0;
    let known = 0;
    let cached = 0;
    let unknown = 0;
    list.forEach((r) => {
      if (r.transferSize > 0) {
        total += r.transferSize;
        known += 1;
      } else if (r.transferSize === 0 && r.decodedBodySize > 0) {
        cached += 1;
        known += 1;
      } else {
        unknown += 1;
      }
    });
    if (!known) return { value: NA, note: 'This browser did not report file sizes.' };
    let note = 'Data downloaded over the network to show this page.';
    if (cached) note += ' ' + plural(cached, 'file') + ' came from your cache, so cost nothing.';
    if (unknown) note += ' ' + plural(unknown, 'file') + ' did not report a size.';
    return { value: bytes(total), note };
  }

  function elsewhere(list) {
    if (!list.length) return { value: NA, note: 'This browser did not list the requests.' };
    const hosts = [];
    let count = 0;
    list.forEach((r) => {
      const url = parse(r.name);
      if (url.origin === location.origin) return;
      count += 1;
      if (url.host && hosts.indexOf(url.host) < 0) hosts.push(url.host);
    });
    return {
      value: String(count),
      note: count ? 'Fetched from somewhere other than this site: ' + hosts.join(', ') + '.' : 'Requests to any other site. None were recorded.',
    };
  }

  /* ---------- panel ---------- */
  function make(tag, className, text) {
    const el = document.createElement(tag);
    if (className) el.className = className;
    if (text !== undefined) el.textContent = text;
    return el;
  }

  const panel = make('section', 'hud');
  panel.id = 'hud';
  panel.hidden = true;
  panel.tabIndex = -1;
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-labelledby', 'hud-title');

  const head = make('div', 'hud-head');
  const title = make('h2', '', 'Under the hood');
  title.id = 'hud-title';
  const close = make('button', 'hud-close', '×');
  close.type = 'button';
  close.setAttribute('aria-label', 'Close panel');
  head.append(title, close);

  const body = make('div', 'hud-body');
  body.tabIndex = 0;
  body.setAttribute('role', 'group');
  body.setAttribute('aria-label', 'Measurements');
  body.appendChild(make('p', 'hud-intro', 'Measured by your browser on this visit. Nothing is sent anywhere.'));

  const grid = make('dl', 'hud-grid');
  body.appendChild(grid);

  function metric(label, note, wide) {
    const box = make('div', wide ? 'hud-metric hud-wide' : 'hud-metric');
    const value = make('dd', 'hud-value', NA);
    const about = make('dd', 'hud-note', note);
    box.append(make('dt', '', label), value, about);
    grid.appendChild(box);
    return {
      box,
      set(v, n) {
        if (value.textContent !== v) value.textContent = v;
        if (n !== undefined && about.textContent !== n) about.textContent = n;
      },
    };
  }

  const fps = metric('Frames per second', 'How smoothly this screen is drawing right now.', true);
  const spark = make('canvas', 'hud-spark');
  spark.setAttribute('aria-hidden', 'true');
  const sparkBox = make('dd', 'hud-spark-box');
  sparkBox.appendChild(spark);
  fps.box.appendChild(sparkBox);

  const load = metric('Page load', 'Time until everything on the page had arrived.');
  const ready = metric('DOM ready', 'Time until the content was readable and scripts had run.');
  const byte = metric('First byte', 'How long the server took to start answering.');
  const paint = metric('First paint', 'Time until the first text or image appeared.');
  const size = metric('Transferred', '');
  const count = metric('Requests', 'Separate files the browser fetched, including the page.');
  const other = metric('Other origins', '');
  const nodes = metric('DOM elements', 'Building blocks in the page. Fewer is lighter to draw.');
  const view = metric('Viewport', 'The space the page has, in CSS pixels.');
  const dpr = metric('Pixel ratio', 'Screen pixels per CSS pixel. Higher means sharper.');

  const fall = make('div', 'hud-fall');
  const fallList = make('ol', '');
  const fallMore = make('p', 'hud-note');
  fall.append(make('h3', '', 'Request waterfall'), make('p', 'hud-note', 'When each file started and finished loading.'), fallList, fallMore);
  body.appendChild(fall);

  panel.append(head, body);
  document.body.appendChild(panel);

  /* ---------- waterfall ---------- */
  const ROWS = 14;
  let drawn = '';

  function waterfall(list) {
    const done = list.filter((r) => r.responseEnd > 0).sort((a, b) => a.startTime - b.startTime);
    const key = list.length + ':' + done.length;
    if (key === drawn) return;
    drawn = key;
    fallList.textContent = '';
    fall.hidden = !done.length;
    const end = done.reduce((max, r) => Math.max(max, r.responseEnd), 1);
    done.slice(0, ROWS).forEach((r) => {
      const url = parse(r.name);
      const file = r.entryType === 'navigation' ? 'this page' : url.pathname.split('/').filter(Boolean).pop() || url.host;
      const took = Math.max(0, r.responseEnd - r.startTime);
      const row = make('li', '');
      const track = make('span', 'hud-track');
      track.setAttribute('aria-hidden', 'true');
      const bar = make('i', '');
      const left = Math.min(98.5, (r.startTime / end) * 100);
      bar.style.left = left + '%';
      bar.style.width = Math.max(1.5, Math.min(100 - left, (took / end) * 100)) + '%';
      track.appendChild(bar);
      row.append(make('span', 'hud-file', file), track, make('span', 'hud-took', Math.round(took) + ' ms'));
      fallList.appendChild(row);
    });
    fallMore.textContent = done.length > ROWS ? '+ ' + (done.length - ROWS) + ' more' : '';
  }

  function update() {
    const nav = entries('navigation')[0];
    load.set(nav ? ms(nav.loadEventEnd) : NA);
    ready.set(nav ? ms(nav.domContentLoadedEventEnd) : NA);
    byte.set(nav ? ms(nav.responseStart) : NA);
    const first = entries('paint').find((p) => p.name === 'first-contentful-paint');
    paint.set(first ? ms(first.startTime) : NA);

    const list = requests();
    const data = transferred(list);
    size.set(data.value, data.note);
    count.set(list.length ? String(list.length) : NA);
    const away = elsewhere(list);
    other.set(away.value, away.note);

    // Leave this panel's own elements out of the count
    nodes.set(String(document.getElementsByTagName('*').length - panel.getElementsByTagName('*').length - 1));
    view.set(window.innerWidth + ' × ' + window.innerHeight);
    dpr.set(window.devicePixelRatio ? String(Math.round(window.devicePixelRatio * 100) / 100) : NA);
    waterfall(list);
  }

  /* ---------- live frame rate, only while open ---------- */
  const SAMPLES = 48;
  const history = [];
  let frame = 0;
  let frames = 0;
  let since = 0;
  let ticks = 0;

  function drawSpark() {
    const ctx = spark.getContext('2d');
    const w = spark.clientWidth;
    const h = spark.clientHeight;
    if (!ctx || !w || !h) return;
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    spark.width = Math.round(w * ratio);
    spark.height = Math.round(h * ratio);
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    const top = Math.max(60, ...history);
    const step = w / SAMPLES;
    ctx.fillStyle = getComputedStyle(panel).getPropertyValue('--accent').trim();
    history.forEach((v, i) => {
      const tall = Math.max(1, (v / top) * h);
      ctx.globalAlpha = 0.3 + 0.7 * ((i + 1) / history.length);
      ctx.fillRect(w - (history.length - i) * step, h - tall, Math.max(1, step - 1.5), tall);
    });
  }

  function tick(now) {
    frame = requestAnimationFrame(tick);
    if (!since) {
      since = now;
      return;
    }
    frames += 1;
    const span = now - since;
    if (span < 500) return;
    const rate = Math.round((frames * 1000) / span);
    frames = 0;
    since = now;
    fps.set(String(rate));
    history.push(rate);
    if (history.length > SAMPLES) history.shift();
    drawSpark();
    ticks += 1;
    if (ticks % 2 === 0) update();
  }

  function start() {
    stop();
    frames = 0;
    since = 0;
    if (!document.hidden) frame = requestAnimationFrame(tick);
  }
  function stop() {
    cancelAnimationFrame(frame);
    frame = 0;
  }

  /* ---------- open and close ---------- */
  let opener = null;

  function expanded(open) {
    document.querySelectorAll('[data-open-hud]').forEach((el) => {
      el.setAttribute('aria-expanded', String(open));
      el.setAttribute('aria-controls', 'hud');
    });
  }

  function show() {
    opener = document.activeElement;
    panel.hidden = false;
    history.length = 0;
    fps.set(NA);
    update();
    start();
    expanded(true);
    panel.focus({ preventScroll: true });
  }

  function hide() {
    const hadFocus = panel.contains(document.activeElement);
    panel.hidden = true;
    stop();
    expanded(false);
    if (hadFocus && opener && opener.isConnected && opener !== document.body) opener.focus({ preventScroll: true });
  }

  function toggle() {
    if (panel.hidden) show();
    else hide();
  }

  close.addEventListener('click', hide);
  document.addEventListener('click', (e) => {
    const trigger = e.target.closest && e.target.closest('[data-open-hud]');
    if (!trigger) return;
    e.preventDefault();
    // Safari does not focus buttons on click, so focus it here to return there later
    if (panel.hidden) trigger.focus({ preventScroll: true });
    toggle();
  });
  document.addEventListener('keydown', (e) => {
    // A modal dialog (the command menu) gets Escape first
    if (e.key !== 'Escape' || panel.hidden || e.defaultPrevented || document.querySelector('dialog[open]')) return;
    e.preventDefault();
    hide();
  });
  document.addEventListener('visibilitychange', () => {
    if (panel.hidden) return;
    if (document.hidden) stop();
    else start();
  });
  window.addEventListener('resize', () => { if (!panel.hidden) update(); });
  window.addEventListener('themechange', () => { if (!panel.hidden) drawSpark(); });

  expanded(false);
  window.portfolio = window.portfolio || {};
  window.portfolio.toggleHud = toggle;
})();
