// Hero background: code rain falling behind a 3D network, drawn on one 2D canvas.
// Some of the network's nodes are code characters, and a falling line lights the node it
// meets. The mouse nudges the network and reveals code around it; a click or tap ripples both.
(function () {
  'use strict';

  const canvas = document.querySelector('canvas.scene');
  const ctx = canvas && canvas.getContext('2d');
  if (!ctx) return;

  const hero = canvas.parentElement;
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  let reduced = motion.matches;

  const small = window.innerWidth < 700;
  const SHELL = small ? 66 : 124;
  const CORE = small ? 18 : 32;
  const COUNT = SHELL + CORE;
  const PULSES = small ? 7 : 16;
  const MAX_PULSES = small ? 18 : 40;
  const BUCKETS = 6;
  const RIPPLE_LIFE = 1200;
  const TAU = Math.PI * 2;

  // Seeded, so the static frame looks the same on every visit
  let seed = 7;
  function random() {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  }

  /* ---------- geometry, built once ---------- */
  const points = [];
  const golden = Math.PI * (3 - Math.sqrt(5));
  function addSphere(count, radius, jitter, spin) {
    for (let i = 0; i < count; i++) {
      const y = 1 - ((i + 0.5) / count) * 2;
      const r = Math.sqrt(1 - y * y);
      const k = radius * (1 + (random() - 0.5) * jitter);
      points.push([Math.cos(golden * i + spin) * r * k, y * k, Math.sin(golden * i + spin) * r * k]);
    }
  }
  addSphere(SHELL, 1, 0.16, 0);
  addSphere(CORE, 0.48, 0.5, 1.3);

  const edges = [];
  const neighbours = points.map(() => []);
  const seen = new Set();
  function link(i, j) {
    const key = i < j ? i * COUNT + j : j * COUNT + i;
    if (i === j || seen.has(key)) return;
    seen.add(key);
    edges.push([i, j]);
    neighbours[i].push(j);
    neighbours[j].push(i);
  }
  function nearest(i, from, to, howMany) {
    const a = points[i];
    const list = [];
    for (let j = from; j < to; j++) {
      if (j === i) continue;
      const b = points[j];
      list.push([Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]), j]);
    }
    list.sort((p, q) => p[0] - q[0]);
    return list.slice(0, howMany).map((p) => p[1]);
  }
  for (let i = 0; i < SHELL; i++) nearest(i, 0, SHELL, 3).forEach((j) => link(i, j));
  for (let i = SHELL; i < COUNT; i++) {
    nearest(i, SHELL, COUNT, 3).forEach((j) => link(i, j));
    if (i % 2 === 0) link(i, nearest(i, 0, SHELL, 1)[0]); // spokes from core to shell
  }

  const orbits = [
    { radius: 1.3, tilt: 1.22, lean: 0.35, speed: 0.00042, phase: 0 },
    { radius: 1.48, tilt: 1.75, lean: -0.55, speed: -0.00029, phase: 2.4 },
  ];

  /* ---------- state ---------- */
  const sx = new Float32Array(COUNT);
  const sy = new Float32Array(COUNT);
  const depth = new Float32Array(COUNT);
  const fade = new Float32Array(COUNT);
  const offX = new Float32Array(COUNT);
  const offY = new Float32Array(COUNT);
  const heat = new Float32Array(COUNT);
  const pulses = [];
  const ripples = [];

  let width = 0;
  let height = 0;
  let wide = false;
  let centreX = 0;
  let centreY = 0;
  let radius = 0;
  let angle = 0.6;
  let clock = 0;
  let tiltX = 0;
  let tiltY = 0;
  let mouseX = 0;
  let mouseY = 0;
  let hasMouse = false;
  let onScreen = true;
  let frame = 0;
  let last = 0;
  const colours = {};
  const sprites = {};

  /* ---------- code rain: the layer behind the network ---------- */
  const GLYPHS = '0123456789{}[]()<>/=+-*;:.&|#$_λ→'.split('');
  const COL = small ? 22 : 26;
  const ROW = 19;
  const TORCH = 160;
  const glyph = () => Math.floor(random() * GLYPHS.length);
  const symbol = () => 10 + Math.floor(random() * (GLYPHS.length - 10)); // past the ten digits
  const code = Array.from({ length: COUNT }, symbol); // characters worn by network nodes
  const isCode = (i) => i < SHELL && i % 3 === 0;
  let columns = [];
  let cells = [];
  let rows = 0;
  let offset = 0;
  let atlas = null;
  let cw = 0;
  let ch = 0;
  let ratio = 1;

  function buildAtlas() {
    cw = Math.ceil(16 * ratio);
    ch = Math.ceil(ROW * ratio);
    atlas = document.createElement('canvas');
    atlas.width = cw * GLYPHS.length;
    atlas.height = ch * 2;
    const g = atlas.getContext('2d');
    g.font = Math.round(13 * ratio) + 'px ' + getComputedStyle(document.documentElement).getPropertyValue('--mono').trim();
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    [colours.accent, colours['accent-2']].forEach((colour, row) => {
      g.fillStyle = colour;
      GLYPHS.forEach((c, i) => g.fillText(c, i * cw + cw / 2, row * ch + ch / 2));
    });
  }

  // The rain is heaviest on the left and thins out towards the network on the right
  const side = (c) => Math.max(0, Math.min(1, (offset + (c + 0.5) * COL) / width));
  function drop(first) {
    const len = 7 + Math.floor(random() * 11);
    return {
      head: first ? -len + random() * (rows + len * 2) : -(1 + random() * 15),
      speed: 2.4 + random() * 3.2,
      len,
      weight: 0.45 + random() * 0.55,
    };
  }
  function layoutRain() {
    rows = Math.ceil(height / ROW) + 1;
    const count = Math.max(1, Math.floor(width / COL));
    offset = (width - count * COL) / 2;
    columns = [];
    cells = [];
    for (let c = 0; c < count; c++) {
      cells.push(Array.from({ length: rows }, glyph));
      columns.push(Array.from({ length: Math.floor(2.1 - 2 * side(c) + random()) }, () => drop(true)));
    }
  }
  function moveRain(ms) {
    for (let c = 0; c < columns.length; c++) {
      const lines = columns[c];
      for (let k = 0; k < lines.length; k++) {
        lines[k].head += (lines[k].speed * ms) / 1000;
        if (lines[k].head - lines[k].len > rows) lines[k] = drop(false);
      }
      if (lines.length && random() < ms * 0.0014) cells[c][Math.floor(random() * rows)] = glyph();
    }
    // Characters under the mouse keep changing
    if (!hasMouse) return;
    for (let i = 0; i < 4; i++) {
      const c = Math.floor((mouseX + (random() - 0.5) * 180 - offset) / COL);
      const r = Math.floor((mouseY + (random() - 0.5) * 180) / ROW);
      if (cells[c] && r >= 0 && r < rows) cells[c][r] = glyph();
    }
  }
  // Where a falling line meets a node on the near side, the node lights up
  function lightNodes() {
    for (let i = 0; i < COUNT; i++) {
      if (depth[i] < 0.55) continue;
      const lines = columns[Math.floor((sx[i] - offset) / COL)];
      const d = lines && lines.find((line) => Math.abs(line.head * ROW - sy[i]) <= ROW * 0.6);
      if (!d) continue;
      heat[i] = Math.max(heat[i], 0.55 * d.weight);
      if (isCode(i) && random() < 0.2) code[i] = symbol();
    }
  }

  function drawGlyph(c, r, x, y, bright, alpha) {
    ctx.globalAlpha = Math.min(1, alpha);
    ctx.drawImage(atlas, cells[c][r] * cw, bright ? ch : 0, cw, ch, x, y, cw / ratio, ch / ratio);
  }
  function drawRain(live) {
    const top = document.documentElement.dataset.theme === 'light' ? 0.7 : 0.68;
    const columnX = (c) => offset + c * COL + (COL - cw / ratio) / 2;
    for (let c = 0; c < columns.length; c++) {
      const x = columnX(c);
      const strength = top * (1.25 - 0.55 * side(c));
      for (const d of columns[c]) {
        const end = Math.min(rows - 1, Math.ceil(d.head));
        for (let r = Math.max(0, Math.floor(d.head - d.len)); r <= end; r++) {
          const behind = d.head - r;
          const level = behind < 0 ? 1 + behind : Math.pow(Math.max(0, 1 - behind / d.len), 1.5);
          if (level <= 0.02) continue;
          drawGlyph(c, r, x, r * ROW, behind < 1, strength * d.weight * level * (behind < 1 ? 1.6 : 0.9));
        }
      }
    }
    if (!live) return;
    // The mouse works like a torch on a hidden wall of code
    if (hasMouse) {
      const from = Math.max(0, Math.floor((mouseX - TORCH - offset) / COL));
      const to = Math.min(columns.length - 1, Math.ceil((mouseX + TORCH - offset) / COL));
      for (let c = from; c <= to; c++) {
        const x = columnX(c);
        const last = Math.min(rows - 1, Math.ceil((mouseY + TORCH) / ROW));
        for (let r = Math.max(0, Math.floor((mouseY - TORCH) / ROW)); r <= last; r++) {
          const k = 1 - Math.hypot(x + cw / ratio / 2 - mouseX, r * ROW + ROW / 2 - mouseY) / TORCH;
          if (k > 0.04) drawGlyph(c, r, x, r * ROW, k > 0.6, k * 0.75);
        }
      }
    }
    // A click or tap sends a ring through the code as well as the network
    for (const ripple of ripples) {
      for (let c = 0; c < columns.length; c++) {
        const x = columnX(c);
        for (let r = 0; r < rows; r++) {
          const gap = Math.abs(Math.hypot(x + cw / ratio / 2 - ripple.x, r * ROW + ROW / 2 - ripple.y) - ripple.size);
          if (gap < 30) drawGlyph(c, r, x, r * ROW, true, (1 - gap / 30) * ripple.strength);
        }
      }
    }
  }

  /* ---------- reading veil ----------
     A soft mask of the hero text. The rain is erased under it before the network is drawn. */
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
      g.fillRect((r.left - origin.left - 14) * VEIL_SCALE - AWAY, (r.top - origin.top - 14) * VEIL_SCALE, (r.width + 28) * VEIL_SCALE, (r.height + 28) * VEIL_SCALE);
    });
    g.shadowColor = 'transparent';
    g.shadowOffsetX = 0;
    const tall = 34;
    const foot = g.createLinearGradient(0, veil.height - tall, 0, veil.height);
    foot.addColorStop(0, 'rgba(0,0,0,0)');
    foot.addColorStop(1, '#000');
    g.fillStyle = foot;
    g.fillRect(0, veil.height - tall, veil.width, tall);
  }
  function applyVeil() {
    ctx.globalCompositeOperation = 'destination-out';
    ctx.globalAlpha = width < 700 ? 0.82 : 0.73;
    ctx.drawImage(veil, 0, 0, veil.width / VEIL_SCALE, veil.height / VEIL_SCALE);
    ctx.globalCompositeOperation = 'source-over';
  }

  /* ---------- colours ---------- */
  function makeSprite(colour) {
    const s = document.createElement('canvas');
    s.width = s.height = 64;
    const c = s.getContext('2d');
    c.fillStyle = colour;
    c.fillRect(0, 0, 64, 64);
    // Use a gradient only as an alpha mask, so any CSS colour format works
    const g = c.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, 'rgba(0,0,0,1)');
    g.addColorStop(0.18, 'rgba(0,0,0,.75)');
    g.addColorStop(0.45, 'rgba(0,0,0,.18)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    c.globalCompositeOperation = 'destination-in';
    c.fillStyle = g;
    c.fillRect(0, 0, 64, 64);
    return s;
  }
  function readColours() {
    const style = getComputedStyle(document.documentElement);
    ['accent', 'accent-2', 'accent-3'].forEach((name) => {
      colours[name] = style.getPropertyValue('--' + name).trim();
      sprites[name] = makeSprite(colours[name]);
    });
  }

  /* ---------- layout ---------- */
  function resize() {
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    ratio = Math.min(window.devicePixelRatio || 1, small ? 1.5 : 2);
    if (w === width && h === height && canvas.width === Math.round(w * ratio)) return false;
    width = w;
    height = h;
    canvas.width = Math.round(w * ratio);
    canvas.height = Math.round(h * ratio);
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    wide = w > 940;
    // Wide: behind the right half. Narrow: top right, beside the name.
    centreX = wide ? w * 0.74 : w * 0.68;
    centreY = wide ? h * 0.5 : Math.min(h * 0.5, w * 0.62);
    radius = wide ? Math.min(w * 0.245, h * 0.41) : Math.min(w * 0.4, h * 0.3, 280);
    layoutRain();
    buildAtlas();
    buildVeil();
    return true;
  }

  // Keeps the network faint where the headline and text sit
  function fadeAt(x) {
    if (!wide) return 0.45;
    const t = Math.max(0, Math.min(1, (x - width * 0.39) / (width * 0.23)));
    return 0.1 + 0.9 * t * t * (3 - 2 * t);
  }

  /* ---------- pulses ---------- */
  function spawn(from) {
    const a = from === undefined ? Math.floor(random() * COUNT) : from;
    const next = neighbours[a];
    const b = next[Math.floor(random() * next.length)];
    return { a, b, t: 0, speed: 0.0011 + random() * 0.0014, hops: 3 + Math.floor(random() * 5), tone: random() < 0.25 ? 'accent-3' : 'accent-2' };
  }
  for (let i = 0; i < PULSES; i++) {
    const p = spawn();
    p.t = random();
    pulses.push(p);
  }
  function movePulses(ms) {
    for (let i = pulses.length - 1; i >= 0; i--) {
      const p = pulses[i];
      p.t += p.speed * ms;
      if (p.t < 1) continue;
      heat[p.b] = 1;
      p.hops -= 1;
      if (p.hops <= 0) {
        if (pulses.length > PULSES) pulses.splice(i, 1);
        else pulses[i] = spawn();
        continue;
      }
      const options = neighbours[p.b];
      let next = options[Math.floor(random() * options.length)];
      if (next === p.a && options.length > 1) next = options[(options.indexOf(next) + 1) % options.length];
      p.a = p.b;
      p.b = next;
      p.t = 0;
    }
  }

  /* ---------- drawing ---------- */
  const GLOBE = 0.9; // strength of the network, so it sits back from the text
  function project(ms, live) {
    const ry = angle + tiltX * 0.7;
    const rx = 0.32 + tiltY * 0.45;
    const cy = Math.cos(ry), syn = Math.sin(ry), cx = Math.cos(rx), sxn = Math.sin(rx);
    const view = (x, y, z) => {
      const x1 = x * cy + z * syn;
      const z1 = z * cy - x * syn;
      const y1 = y * cx - z1 * sxn;
      const z2 = y * sxn + z1 * cx;
      const scale = 3 / (3 - z2);
      return [centreX + x1 * radius * scale, centreY + y1 * radius * scale, Math.max(0, Math.min(1, (z2 + 1.1) / 2.2))];
    };

    const ease = 1 - Math.pow(0.85, ms / 16.7);
    const cool = Math.pow(0.94, ms / 16.7);
    const REACH = 130;
    for (let i = 0; i < COUNT; i++) {
      const p = view(points[i][0], points[i][1], points[i][2]);
      let pushX = 0;
      let pushY = 0;
      heat[i] *= cool;
      if (live && hasMouse) {
        const dx = p[0] - mouseX;
        const dy = p[1] - mouseY;
        const d = Math.hypot(dx, dy);
        if (d < REACH && d > 0.01) {
          const force = 1 - d / REACH;
          pushX += (dx / d) * force * 22;
          pushY += (dy / d) * force * 22;
          heat[i] = Math.max(heat[i], force * 0.8);
        }
      }
      for (let r = 0; r < ripples.length; r++) {
        const ripple = ripples[r];
        const dx = p[0] - ripple.x;
        const dy = p[1] - ripple.y;
        const d = Math.hypot(dx, dy);
        const gap = Math.abs(d - ripple.size);
        if (gap > 48 || d < 0.01) continue;
        const force = (1 - gap / 48) * ripple.strength;
        pushX += (dx / d) * force * 30;
        pushY += (dy / d) * force * 30;
        heat[i] = Math.max(heat[i], force);
        if (!ripple.hit.has(i)) {
          ripple.hit.add(i);
          if (ripple.hit.size % 3 === 0 && pulses.length < MAX_PULSES) pulses.push(spawn(i));
        }
      }
      offX[i] += (pushX - offX[i]) * ease;
      offY[i] += (pushY - offY[i]) * ease;
      sx[i] = p[0] + offX[i];
      sy[i] = p[1] + offY[i];
      depth[i] = p[2];
      fade[i] = fadeAt(sx[i]);
    }
    return view;
  }

  function drawOrbits(view) {
    ctx.lineWidth = 1;
    orbits.forEach((o, n) => {
      const ct = Math.cos(o.tilt), st = Math.sin(o.tilt), cl = Math.cos(o.lean), sl = Math.sin(o.lean);
      const at = (a) => {
        const x = Math.cos(a) * o.radius;
        const y = Math.sin(a) * o.radius * ct;
        const z = Math.sin(a) * o.radius * st;
        return view(x * cl - y * sl, x * sl + y * cl, z);
      };
      ctx.strokeStyle = colours.accent;
      ctx.globalAlpha = GLOBE * (0.16 * fadeAt(centreX));
      ctx.setLineDash(n ? [2, 7] : []);
      ctx.beginPath();
      for (let i = 0; i <= 72; i++) {
        const p = at((i / 72) * TAU);
        if (i) ctx.lineTo(p[0], p[1]);
        else ctx.moveTo(p[0], p[1]);
      }
      ctx.stroke();
      ctx.setLineDash([]);

      // A comet with a short tail on each orbit
      const head = o.phase + clock * o.speed;
      const sign = o.speed < 0 ? -1 : 1;
      for (let i = 9; i >= 0; i--) {
        const p = at(head - sign * i * 0.045);
        const size = i ? 9 - i * 0.6 : 18;
        ctx.globalAlpha = GLOBE * ((1 - i / 10) * (0.35 + 0.65 * p[2]) * fadeAt(p[0]));
        ctx.drawImage(sprites[n ? 'accent-3' : 'accent-2'], p[0] - size / 2, p[1] - size / 2, size, size);
      }
    });
  }

  function drawEdges() {
    const paths = [];
    for (let b = 0; b < BUCKETS; b++) paths.push([]);
    const hot = [];
    for (let e = 0; e < edges.length; e++) {
      const i = edges[e][0];
      const j = edges[e][1];
      const level = ((depth[i] + depth[j]) / 2) * ((fade[i] + fade[j]) / 2);
      paths[Math.min(BUCKETS - 1, Math.floor(level * BUCKETS))].push(i, j);
      const warmth = (heat[i] + heat[j]) / 2;
      if (warmth > 0.12) hot.push(i, j, warmth * (fade[i] + fade[j]) / 2);
    }
    ctx.lineWidth = 1;
    ctx.strokeStyle = colours.accent;
    for (let b = 0; b < BUCKETS; b++) {
      const list = paths[b];
      if (!list.length) continue;
      ctx.globalAlpha = GLOBE * (0.04 + 0.34 * ((b + 0.5) / BUCKETS));
      ctx.beginPath();
      for (let k = 0; k < list.length; k += 2) {
        ctx.moveTo(sx[list[k]], sy[list[k]]);
        ctx.lineTo(sx[list[k + 1]], sy[list[k + 1]]);
      }
      ctx.stroke();
    }
    ctx.strokeStyle = colours['accent-2'];
    ctx.lineWidth = 1.4;
    for (let k = 0; k < hot.length; k += 3) {
      ctx.globalAlpha = GLOBE * (Math.min(0.8, hot[k + 2]));
      ctx.beginPath();
      ctx.moveTo(sx[hot[k]], sy[hot[k]]);
      ctx.lineTo(sx[hot[k + 1]], sy[hot[k + 1]]);
      ctx.stroke();
    }
  }

  function drawNodes() {
    const groups = [];
    for (let b = 0; b < BUCKETS; b++) groups.push([]);
    for (let i = 0; i < COUNT; i++) {
      groups[Math.min(BUCKETS - 1, Math.floor(depth[i] * fade[i] * BUCKETS))].push(i);
    }
    ctx.fillStyle = colours.accent;
    for (let b = 0; b < BUCKETS; b++) {
      if (!groups[b].length) continue;
      ctx.globalAlpha = GLOBE * (0.16 + 0.8 * ((b + 0.5) / BUCKETS));
      ctx.beginPath();
      for (const i of groups[b]) {
        if (isCode(i)) continue;
        const size = 0.7 + 2 * depth[i] + heat[i] * 1.6;
        ctx.moveTo(sx[i] + size, sy[i]);
        ctx.arc(sx[i], sy[i], size, 0, TAU);
      }
      ctx.fill();
    }
    for (let i = 0; i < COUNT; i++) {
      if (!isCode(i)) continue;
      const h = (((small ? 8 : 11) + 9 * depth[i] + heat[i] * 4) * ROW) / 13;
      const w = (h * cw) / ch;
      ctx.globalAlpha = GLOBE * (Math.min(1, (0.25 + 0.75 * depth[i] + heat[i] * 0.4) * fade[i]));
      ctx.drawImage(atlas, code[i] * cw, heat[i] > 0.25 ? ch : 0, cw, ch, sx[i] - w / 2, sy[i] - h / 2, w, h);
    }
    for (let i = 0; i < COUNT; i++) {
      if (heat[i] < 0.08) continue;
      const size = 10 + heat[i] * 20;
      ctx.globalAlpha = GLOBE * (heat[i] * 0.7 * fade[i]);
      ctx.drawImage(sprites['accent-2'], sx[i] - size / 2, sy[i] - size / 2, size, size);
    }
  }

  function drawPulses() {
    ctx.lineWidth = 1.6;
    for (const p of pulses) {
      const x = sx[p.a] + (sx[p.b] - sx[p.a]) * p.t;
      const y = sy[p.a] + (sy[p.b] - sy[p.a]) * p.t;
      const back = Math.max(0, p.t - 0.35);
      const level = (0.35 + 0.65 * (depth[p.a] + (depth[p.b] - depth[p.a]) * p.t)) * fadeAt(x);
      ctx.strokeStyle = colours[p.tone];
      ctx.globalAlpha = GLOBE * (level * 0.75);
      ctx.beginPath();
      ctx.moveTo(sx[p.a] + (sx[p.b] - sx[p.a]) * back, sy[p.a] + (sy[p.b] - sy[p.a]) * back);
      ctx.lineTo(x, y);
      ctx.stroke();
      ctx.globalAlpha = GLOBE * (level);
      ctx.drawImage(sprites[p.tone], x - 8, y - 8, 16, 16);
    }
  }

  function drawPointer() {
    if (!hasMouse || mouseX < 0 || mouseY < 0 || mouseX > width || mouseY > height) return;
    ctx.strokeStyle = colours['accent-2'];
    ctx.lineWidth = 1;
    let links = 0;
    for (let i = 0; i < COUNT && links < 6; i++) {
      const d = Math.hypot(sx[i] - mouseX, sy[i] - mouseY);
      if (d > 150) continue;
      links += 1;
      ctx.globalAlpha = GLOBE * ((1 - d / 150) * 0.55 * fade[i]);
      ctx.beginPath();
      ctx.moveTo(mouseX, mouseY);
      ctx.lineTo(sx[i], sy[i]);
      ctx.stroke();
    }
  }

  function drawRipples() {
    ctx.strokeStyle = colours['accent-2'];
    for (const ripple of ripples) {
      for (let k = 0; k < 2; k++) {
        const size = ripple.size - k * 26;
        if (size <= 0) continue;
        ctx.lineWidth = k ? 1 : 2;
        ctx.globalAlpha = GLOBE * (ripple.strength * (k ? 0.2 : 0.5));
        ctx.beginPath();
        ctx.arc(ripple.x, ripple.y, size, 0, TAU);
        ctx.stroke();
      }
    }
  }

  function render(ms, live) {
    if (!width || !height) return;
    ctx.clearRect(0, 0, width, height);
    const view = project(ms, live);
    if (live) lightNodes();
    drawRain(live);
    applyVeil();
    drawOrbits(view);
    drawEdges();
    drawPulses();
    drawNodes();
    if (live) {
      drawPointer();
      drawRipples();
    }
    ctx.globalAlpha = 1;
  }

  // One settled frame: no pointer offsets, ripples or half-faded glow
  function renderStill() {
    offX.fill(0);
    offY.fill(0);
    heat.fill(0);
    ripples.length = 0;
    hasMouse = false;
    tiltX = 0;
    tiltY = 0;
    render(0, false);
  }

  /* ---------- loop ---------- */
  const pointer = { x: 0, y: 0, active: false };

  function loop(now) {
    frame = requestAnimationFrame(loop);
    const ms = last ? Math.min(50, now - last) : 16.7;
    last = now;
    clock += ms;
    angle += 0.00011 * ms;

    const rect = canvas.getBoundingClientRect();
    hasMouse = pointer.active;
    mouseX = pointer.x - rect.left;
    mouseY = pointer.y - rect.top;
    const goalX = pointer.active ? pointer.x / window.innerWidth - 0.5 : 0;
    const goalY = pointer.active ? pointer.y / window.innerHeight - 0.5 : 0;
    const ease = 1 - Math.pow(0.95, ms / 16.7);
    tiltX += (goalX - tiltX) * ease;
    tiltY += (goalY - tiltY) * ease;

    for (let i = ripples.length - 1; i >= 0; i--) {
      const ripple = ripples[i];
      ripple.age += ms;
      if (ripple.age > RIPPLE_LIFE) {
        ripples.splice(i, 1);
        continue;
      }
      ripple.size = ripple.age * 0.6;
      ripple.strength = 1 - ripple.age / RIPPLE_LIFE;
    }
    movePulses(ms);
    moveRain(ms);
    render(ms, true);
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
    if (reduced) renderStill();
  }

  // Repaint straight away when nothing is animating (resizing clears the canvas)
  function refresh() {
    if (reduced) renderStill();
    else if (!frame) render(0, false);
  }

  /* ---------- events ---------- */
  readColours();
  resize();
  render(0, false);
  sync();

  function onResize() {
    if (resize()) refresh();
  }
  if ('ResizeObserver' in window) new ResizeObserver(onResize).observe(canvas);
  window.addEventListener('resize', onResize);
  window.addEventListener('themechange', () => { readColours(); buildAtlas(); refresh(); });
  // Plain English / technical changes the text block, so the veil has to follow
  window.addEventListener('lenschange', () => requestAnimationFrame(() => { buildVeil(); refresh(); }));
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { buildAtlas(); buildVeil(); refresh(); });
  document.addEventListener('visibilitychange', sync);
  if (motion.addEventListener) motion.addEventListener('change', () => { reduced = motion.matches; sync(); });
  if ('IntersectionObserver' in window) {
    new IntersectionObserver((entries) => {
      onScreen = entries[entries.length - 1].isIntersecting;
      sync();
    }).observe(canvas);
  }

  window.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch') return;
    pointer.x = e.clientX;
    pointer.y = e.clientY;
    pointer.active = true;
  }, { passive: true });
  document.documentElement.addEventListener('pointerleave', () => { pointer.active = false; });
  window.addEventListener('blur', () => { pointer.active = false; });

  hero.addEventListener('click', (e) => {
    if (reduced || e.target.closest('a, button, input, label, form, .terminal')) return;
    const rect = canvas.getBoundingClientRect();
    if (ripples.length >= 3) ripples.shift();
    ripples.push({ x: e.clientX - rect.left, y: e.clientY - rect.top, age: 0, size: 0, strength: 1, hit: new Set() });
  });
})();
