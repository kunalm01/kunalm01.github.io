// Hero background: a circuit board drawn on a 2D canvas. The terminal is the chip,
// signals travel along the traces, the mouse lights the copper nearby, and a click or
// tap on empty space sends a signal from that spot.
(function () {
  'use strict';

  const canvas = document.querySelector('canvas.scene');
  const ctx = canvas && canvas.getContext('2d');
  if (!ctx) return;

  const root = document.documentElement;
  const hero = canvas.parentElement;
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const TAU = Math.PI * 2;

  let reduced = motion.matches;
  let onScreen = true;
  let frame = 0;
  let last = 0;
  let width = 0;
  let height = 0;
  let ratio = 1;
  let layoutKey = '';
  let colour = {};

  /* ---------- helpers ---------- */
  let seed = 1;
  function random() {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  }
  const between = (a, b) => a + random() * (b - a);
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const smooth = (v) => { const t = clamp(v, 0, 1); return t * t * (3 - 2 * t); };

  function parseColour(value) {
    const probe = document.createElement('canvas').getContext('2d');
    probe.fillStyle = value;
    const s = probe.fillStyle; // normalised: #rrggbb or rgba(r, g, b, a)
    if (s[0] === '#') return [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16)).concat(1);
    const n = s.match(/[\d.]+/g).map(Number);
    return [n[0], n[1], n[2], n.length > 3 ? n[3] : 1];
  }
  const rgba = (c, a) => 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + a + ')';
  const mix = (a, b, t) => [0, 1, 2].map((i) => Math.round(a[i] + (b[i] - a[i]) * t));

  function readColours() {
    const style = getComputedStyle(root);
    const get = (name) => parseColour(style.getPropertyValue(name).trim());
    colour = { accent: get('--accent'), accent2: get('--accent-2'), line: get('--line'), bg: get('--bg'), light: root.dataset.theme === 'light' };
    colour.glow = makeGlow(colour.accent2);
    colour.glowAccent = makeGlow(colour.accent);
  }

  function makeGlow(c) {
    const s = document.createElement('canvas');
    s.width = s.height = 64;
    const g = s.getContext('2d');
    const fill = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    fill.addColorStop(0, rgba(c, 0.9));
    fill.addColorStop(0.2, rgba(c, 0.45));
    fill.addColorStop(0.5, rgba(c, 0.1));
    fill.addColorStop(1, rgba(c, 0));
    g.fillStyle = fill;
    g.fillRect(0, 0, 64, 64);
    return s;
  }
  function glow(sprite, x, y, size, alpha) {
    ctx.globalAlpha = alpha;
    ctx.drawImage(sprite, x - size / 2, y - size / 2, size, size);
  }

  // Layout position inside the hero, ignoring the reveal animation's transform
  function boxInHero(el) {
    let x = 0;
    let y = 0;
    for (let n = el; n && n !== hero; n = n.offsetParent) {
      x += n.offsetLeft;
      y += n.offsetTop;
    }
    return { x, y, w: el.offsetWidth, h: el.offsetHeight };
  }

  /* ---------- reading veil ----------
     A blurred mask of the hero text. Each frame is erased under it, so the board
     stays quiet behind words and fades out before the bottom of the hero. */
  const veil = document.createElement('canvas');
  const VEIL_SCALE = 0.25;
  function buildVeil() {
    const w = hero.clientWidth;
    const h = hero.clientHeight;
    veil.width = Math.max(1, Math.ceil(w * VEIL_SCALE));
    veil.height = Math.max(1, Math.ceil(h * VEIL_SCALE));
    const g = veil.getContext('2d');
    const origin = hero.getBoundingClientRect();
    const range = document.createRange();
    const AWAY = 10000; // draw off canvas, keep only the soft shadow
    g.shadowColor = '#000';
    g.shadowBlur = 40 * VEIL_SCALE;
    g.shadowOffsetX = AWAY;
    hero.querySelectorAll('.eyebrow, h1 .line, .typed, .lede, .lens-row, .cta > *, .socials li').forEach((el) => {
      range.selectNodeContents(el);
      const r = el.matches('.btn') ? el.getBoundingClientRect() : range.getBoundingClientRect();
      if (!r.width) return;
      const pad = 14;
      g.fillRect((r.left - origin.left - pad) * VEIL_SCALE - AWAY, (r.top - origin.top - pad) * VEIL_SCALE, (r.width + pad * 2) * VEIL_SCALE, (r.height + pad * 2) * VEIL_SCALE);
    });
    g.shadowColor = 'transparent';
    g.shadowOffsetX = 0;
    const tall = 34;
    const fade = g.createLinearGradient(0, veil.height - tall, 0, veil.height);
    fade.addColorStop(0, 'rgba(0,0,0,0)');
    fade.addColorStop(1, '#000');
    g.fillStyle = fade;
    g.fillRect(0, veil.height - tall, veil.width, tall);
  }
  function applyVeil(strength, offsetY) {
    ctx.globalCompositeOperation = 'destination-out';
    ctx.globalAlpha = strength;
    ctx.drawImage(veil, 0, offsetY, veil.width / VEIL_SCALE, veil.height / VEIL_SCALE);
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
  }

  /* ---------- the board ---------- */
  const CELL = 6;
  const HEADINGS = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => [Math.cos((i * Math.PI) / 4), Math.sin((i * Math.PI) / 4)]);
  const board = document.createElement('canvas');
  const lit = document.createElement('canvas'); // the same copper, bright, shown near the mouse
  const spot = document.createElement('canvas');
  const SPOT = 190;
  const pointer = { x: 0, y: 0, active: false, travel: 0 };
  let traces = [];
  let pulses = [];
  let flashes = [];
  let taken = new Set();

  const key = (x, y) => Math.round(x / CELL) * 4096 + Math.round(y / CELL);

  // Parallel copy of a polyline, mitred at each bend
  function offsetPath(path, d) {
    const normals = [];
    for (let i = 1; i < path.length; i++) {
      const dx = path[i][0] - path[i - 1][0];
      const dy = path[i][1] - path[i - 1][1];
      const n = Math.hypot(dx, dy);
      normals.push([-dy / n, dx / n]);
    }
    return path.map((p, i) => {
      const a = normals[Math.max(0, i - 1)];
      const b = normals[Math.min(normals.length - 1, i)];
      const k = d / (1 + a[0] * b[0] + a[1] * b[1]);
      return [p[0] + (a[0] + b[0]) * k, p[1] + (a[1] + b[1]) * k];
    });
  }

  // Keep the path until it would run into another trace, the chip or the edge
  function fit(path, avoid) {
    const kept = [path[0]];
    const marks = [];
    let total = 0;
    for (let i = 1; i < path.length; i++) {
      const a = path[i - 1];
      const b = path[i];
      const n = Math.hypot(b[0] - a[0], b[1] - a[1]);
      let reach = 0;
      for (let s = 4; s <= n; s += 4) {
        const x = a[0] + ((b[0] - a[0]) * s) / n;
        const y = a[1] + ((b[1] - a[1]) * s) / n;
        const inChip = avoid && x > avoid.x - 8 && x < avoid.x + avoid.w + 8 && y > avoid.y - 8 && y < avoid.y + avoid.h + 8;
        if (x < -8 || x > width + 8 || y < -8 || y > height - 12 || taken.has(key(x, y)) || (inChip && total + s > 14)) break;
        marks.push([x, y]);
        reach = s;
      }
      const whole = reach >= n - 4;
      if (whole) kept.push(b);
      else if (reach > 0) kept.push([a[0] + ((b[0] - a[0]) * reach) / n, a[1] + ((b[1] - a[1]) * reach) / n]);
      total += reach;
      if (!whole) break;
    }
    return { points: kept, marks, length: total };
  }

  function addBus(x, y, heading, count, avoid, pinned) {
    const spacing = 12;
    const bend = random() < 0.5 ? 1 : 7;
    const path = [[x, y]];
    let dir = heading;
    const legs = [between(24, 120), between(26, 100), between(40, 210), between(24, 80), between(30, 140)];
    const turns = [bend, 8 - bend, random() < 0.5 ? bend : 8 - bend, 0, 0];
    turns[3] = (8 - turns[2]) % 8;
    let px = x;
    let py = y;
    legs.forEach((leg, i) => {
      px += HEADINGS[dir][0] * leg;
      py += HEADINGS[dir][1] * leg;
      path.push([px, py]);
      dir = (dir + turns[i]) % 8;
    });
    const accepted = [];
    for (let k = 0; k < count; k++) {
      const fitted = fit(offsetPath(path, (k - (count - 1) / 2) * spacing), avoid);
      if (fitted.length >= 46) accepted.push(fitted);
    }
    accepted.forEach((t) => {
      t.marks.forEach(([mx, my]) => {
        for (let ox = -1; ox <= 1; ox++) {
          for (let oy = -1; oy <= 1; oy++) taken.add(key(mx + ox * CELL, my + oy * CELL));
        }
      });
      const lengths = [0];
      for (let i = 1; i < t.points.length; i++) {
        lengths.push(lengths[i - 1] + Math.hypot(t.points[i][0] - t.points[i - 1][0], t.points[i][1] - t.points[i - 1][1]));
      }
      traces.push({ points: t.points, lengths, length: lengths[lengths.length - 1], pinned });
    });
  }

  function generate() {
    traces = [];
    taken = new Set();
    const wide = width > 940;
    const terminal = hero.querySelector('.terminal');
    const chip = terminal ? boxInHero(terminal) : null;

    // Wide screens: the terminal is the chip, and buses fan out from its sides
    if (chip && wide) {
      const sides = [
        { heading: 6, at: (f) => [chip.x + chip.w * f, chip.y], spots: [0.17, 0.5, 0.83] },
        { heading: 2, at: (f) => [chip.x + chip.w * f, chip.y + chip.h], spots: [0.17, 0.5, 0.83] },
        { heading: 0, at: (f) => [chip.x + chip.w, chip.y + chip.h * f], spots: [0.18, 0.52, 0.84] },
        { heading: 4, at: (f) => [chip.x, chip.y + chip.h * f], spots: [0.24, 0.72] },
      ];
      sides.forEach((side) => side.spots.forEach((f) => {
        const p = side.at(f);
        addBus(p[0], p[1], side.heading, side.heading === 4 ? 2 : 3 + Math.floor(random() * 2), chip, true);
      }));
    }

    // Buses entering from the edges fill the rest of the board
    const tries = wide ? 70 : Math.round(height / 34);
    for (let i = 0; i < tries; i++) {
      const pick = random();
      const right = wide ? 0.34 : 0.36;
      const count = 1 + Math.floor(random() * 3);
      if (pick < right) addBus(width + 4, between(10, height - 20), 4, count, chip, false);
      else if (pick < right + 0.24) addBus(between(wide ? width * 0.42 : 0, width), -4, 2, count, chip, false);
      else if (pick < right + 0.48) addBus(between(wide ? width * 0.3 : 0, width), height - 16, 6, count, chip, false);
      else addBus(-4, between(10, height - 20), 0, count, chip, false);
    }
  }

  function paintCopper(target, line, pad) {
    target.width = canvas.width;
    target.height = canvas.height;
    const g = target.getContext('2d');
    g.setTransform(ratio, 0, 0, ratio, 0, 0);
    g.lineJoin = 'round';
    g.lineCap = 'round';
    g.lineWidth = 1;
    g.strokeStyle = rgba(colour.accent, line);
    g.beginPath();
    for (const t of traces) {
      t.points.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])));
    }
    g.stroke();
    for (const t of traces) {
      const end = t.points[t.points.length - 1];
      g.beginPath();
      g.arc(end[0], end[1], 3, 0, TAU);
      g.fillStyle = rgba(colour.bg, 1);
      g.fill();
      g.strokeStyle = rgba(colour.accent, pad);
      g.stroke();
      if (t.pinned) {
        const [x, y] = t.points[0];
        g.fillStyle = rgba(colour.accent, pad);
        g.fillRect(x - 2.5, y - 2.5, 5, 5);
      }
    }
  }

  function paintBoard() {
    paintCopper(board, colour.light ? 0.24 : 0.17, colour.light ? 0.48 : 0.4);
    paintCopper(lit, 0.9, 1);
  }

  function drawSpot() {
    const size = Math.round(SPOT * 2 * ratio);
    if (spot.width !== size) spot.width = spot.height = size;
    const g = spot.getContext('2d');
    g.globalCompositeOperation = 'source-over';
    g.clearRect(0, 0, size, size);
    g.drawImage(lit, (pointer.x - SPOT) * ratio, (pointer.y - SPOT) * ratio, size, size, 0, 0, size, size);
    g.globalCompositeOperation = 'destination-in';
    const fade = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    fade.addColorStop(0, '#000');
    fade.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = fade;
    g.fillRect(0, 0, size, size);
    ctx.globalAlpha = 1;
    ctx.drawImage(spot, pointer.x - SPOT, pointer.y - SPOT, SPOT * 2, SPOT * 2);
  }

  function spawn(first) {
    // Favour longer traces so a signal has somewhere to go
    let trace = traces[Math.floor(random() * traces.length)];
    const other = traces[Math.floor(random() * traces.length)];
    if (other.length > trace.length) trace = other;
    const len = between(34, 70);
    return {
      trace, len,
      speed: between(55, 115),
      back: random() < 0.5,
      d: first ? between(0, trace.length) : 0,
      wait: first ? 0 : between(0.1, 2),
      tone: random() < 0.35 ? 'accent2' : 'accent',
      hit: false,
    };
  }

  function pointAt(t, d) {
    let i = 1;
    while (i < t.points.length - 1 && t.lengths[i] < d) i++;
    const a = t.points[i - 1];
    const b = t.points[i];
    const f = clamp((d - t.lengths[i - 1]) / (t.lengths[i] - t.lengths[i - 1] || 1), 0, 1);
    return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
  }

  // Signals that start on the traces nearest to a point: a few as the mouse moves,
  // a burst on a click or tap
  function send(x, y, count, reach) {
    traces.map((trace) => {
      let best = { gap: Infinity, d: 0, trace };
      for (let i = 1; i < trace.points.length; i++) {
        const a = trace.points[i - 1];
        const b = trace.points[i];
        const span = trace.lengths[i] - trace.lengths[i - 1] || 1;
        const f = clamp(((x - a[0]) * (b[0] - a[0]) + (y - a[1]) * (b[1] - a[1])) / (span * span), 0, 1);
        const gap = Math.hypot(a[0] + (b[0] - a[0]) * f - x, a[1] + (b[1] - a[1]) * f - y);
        if (gap < best.gap) best = { gap, d: trace.lengths[i - 1] + span * f, trace };
      }
      return best;
    }).filter((hit) => hit.gap < reach).sort((a, b) => a.gap - b.gap).slice(0, count).forEach((hit) => {
      if (pulses.filter((p) => p.once).length >= 24) return;
      const back = random() < 0.5;
      pulses.push({
        trace: hit.trace, back, once: true, len: 60, speed: 210, wait: 0, hit: false,
        d: back ? hit.trace.length - hit.d : hit.d,
        tone: random() < 0.5 ? 'accent2' : 'accent',
      });
    });
  }

  function step(dt) {
    for (let i = pulses.length - 1; i >= 0; i--) {
      const p = pulses[i];
      if (p.wait > 0) { p.wait -= dt; continue; }
      p.d += p.speed * dt;
      if (!p.hit && p.d >= p.trace.length) {
        p.hit = true;
        flashes.push({ at: pointAt(p.trace, p.back ? 0 : p.trace.length), age: 0 });
      }
      if (p.d > p.trace.length + p.len) {
        if (p.once) pulses.splice(i, 1);
        else pulses[i] = spawn(false);
      }
    }
    flashes = flashes.filter((f) => (f.age += dt) < 0.9);
  }

  function draw() {
    ctx.drawImage(board, 0, 0, width, height);
    if (pointer.active) drawSpot();
    const strength = colour.light ? 0.85 : 0.95;
    ctx.lineJoin = 'round';
    const STEPS = 7;
    for (const p of pulses) {
      if (p.wait > 0) continue;
      const t = p.trace;
      const at = (d) => pointAt(t, p.back ? t.length - d : d);
      ctx.strokeStyle = rgba(colour[p.tone], 1);
      ctx.lineWidth = 1.6;
      for (let s = 0; s < STEPS; s++) {
        const from = clamp(p.d - p.len + (p.len * s) / STEPS, 0, t.length);
        const to = clamp(p.d - p.len + (p.len * (s + 1)) / STEPS, 0, t.length);
        if (to - from < 0.5) continue;
        ctx.globalAlpha = strength * Math.pow((s + 1) / STEPS, 1.6);
        ctx.beginPath();
        const a = at(from);
        ctx.moveTo(a[0], a[1]);
        // Include any bends between the two ends
        const lo = p.back ? t.length - to : from;
        const hi = p.back ? t.length - from : to;
        const bends = [];
        for (let k = 1; k < t.points.length - 1; k++) {
          if (t.lengths[k] > lo && t.lengths[k] < hi) bends.push(t.points[k]);
        }
        if (p.back) bends.reverse();
        bends.forEach((b) => ctx.lineTo(b[0], b[1]));
        const b = at(to);
        ctx.lineTo(b[0], b[1]);
        ctx.stroke();
      }
      if (p.d < t.length) {
        const h = at(p.d);
        glow(p.tone === 'accent' ? colour.glowAccent : colour.glow, h[0], h[1], 20, strength);
      }
    }
    for (const f of flashes) {
      const k = f.age / 0.9;
      glow(colour.glow, f.at[0], f.at[1], 26, strength * (1 - k));
      ctx.globalAlpha = (1 - k) * 0.6;
      ctx.strokeStyle = rgba(colour.accent2, 1);
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(f.at[0], f.at[1], 3 + smooth(k) * 8, 0, TAU);
      ctx.stroke();
    }
  }

  /* ---------- layout and loop ---------- */
  function layout(force) {
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (!w || !h) return false;
    ratio = Math.min(window.devicePixelRatio || 1, 2.5);
    const terminal = hero.querySelector('.terminal');
    const chip = terminal ? boxInHero(terminal) : { x: 0, y: 0, w: 0, h: 0 };
    const key = [w, h, ratio, chip.x, chip.y, chip.w, chip.h].join();
    if (!force && key === layoutKey) return false;
    layoutKey = key;
    width = w;
    height = h;
    canvas.width = Math.round(w * ratio);
    canvas.height = Math.round(h * ratio);
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    buildVeil();
    seed = 20260;
    generate();
    paintBoard();
    flashes = [];
    pulses = [];
    const count = clamp(Math.round(traces.length / 4.5), 5, 16);
    for (let i = 0; i < count && traces.length; i++) pulses.push(spawn(true));
    return true;
  }

  function render() {
    if (!width) return;
    ctx.clearRect(0, 0, width, height);
    draw();
    // Phones stack the board behind the text, so it is held back harder there
    applyVeil(width < 700 ? 0.93 : 0.78, 0);
  }

  // Runs only while the hero is on screen and motion is welcome
  function loop(now) {
    frame = requestAnimationFrame(loop);
    const dt = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60;
    last = now;
    step(dt);
    render();
  }
  function sync() {
    const run = !reduced && onScreen && !document.hidden;
    if (run && !frame) {
      last = 0;
      frame = requestAnimationFrame(loop);
    } else if (!run && frame) {
      cancelAnimationFrame(frame);
      frame = 0;
    }
    if (!frame) render();
  }
  function relayout() {
    if (layout(false)) render();
  }
  function reveil() {
    if (!width) return;
    buildVeil();
    render();
  }

  /* ---------- events ---------- */
  window.addEventListener('themechange', () => { readColours(); paintBoard(); render(); });
  // Plain English / technical changes the text block, so the veil has to follow
  window.addEventListener('lenschange', () => requestAnimationFrame(() => { layout(false); reveil(); }));
  document.addEventListener('visibilitychange', sync);
  if (motion.addEventListener) motion.addEventListener('change', () => { reduced = motion.matches; pointer.active = false; sync(); });
  if ('ResizeObserver' in window) {
    const watcher = new ResizeObserver(relayout);
    [hero, hero.querySelector('.terminal')].forEach((el) => el && watcher.observe(el));
  }
  window.addEventListener('resize', relayout);
  if ('IntersectionObserver' in window) {
    new IntersectionObserver((entries) => {
      onScreen = entries[entries.length - 1].isIntersecting;
      sync();
    }).observe(hero);
  }
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(reveil);

  window.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch' || reduced) return;
    const box = canvas.getBoundingClientRect();
    const x = e.clientX - box.left;
    const y = e.clientY - box.top;
    if (pointer.active) pointer.travel += Math.hypot(x - pointer.x, y - pointer.y);
    pointer.x = x;
    pointer.y = y;
    pointer.active = y < box.height;
    if (pointer.travel > 42) {
      pointer.travel = 0;
      if (pointer.active) send(x, y, 2, 130);
    }
  });
  root.addEventListener('pointerleave', () => { pointer.active = false; });
  window.addEventListener('blur', () => { pointer.active = false; });
  hero.addEventListener('click', (e) => {
    if (reduced || e.target.closest('a, button, input, .terminal')) return;
    const box = canvas.getBoundingClientRect();
    const x = e.clientX - box.left;
    const y = e.clientY - box.top;
    send(x, y, 7, Infinity);
    flashes.push({ at: [x, y], age: 0 });
  });

  readColours();
  layout(true);
  sync();
})();
