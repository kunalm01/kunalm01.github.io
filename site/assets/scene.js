// Hero background: a slowly rotating sphere of connected nodes, drawn on a 2D canvas.
(function () {
  'use strict';

  const canvas = document.querySelector('.scene');
  const ctx = canvas && canvas.getContext('2d');
  if (!ctx) return;

  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const COUNT = window.innerWidth < 700 ? 90 : 170;
  const points = [];
  const golden = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < COUNT; i++) {
    const y = 1 - (i / (COUNT - 1)) * 2;
    const r = Math.sqrt(1 - y * y);
    points.push([Math.cos(golden * i) * r, y, Math.sin(golden * i) * r]);
  }
  // Pre-compute neighbouring pairs once; rotation does not change distances.
  const edges = [];
  const reach = COUNT < 100 ? 0.45 : 0.34;
  for (let i = 0; i < COUNT; i++) {
    for (let j = i + 1; j < COUNT; j++) {
      const a = points[i];
      const b = points[j];
      if (Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) < reach) edges.push([i, j]);
    }
  }

  let width = 0;
  let height = 0;
  let color = '';
  let pointerX = 0;
  let pointerY = 0;
  let tiltX = 0;
  let tiltY = 0;
  let angle = 0;
  let visible = true;
  let frame = 0;

  function readColor() {
    color = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim();
  }
  function resize() {
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    width = canvas.clientWidth;
    height = canvas.clientHeight;
    canvas.width = width * ratio;
    canvas.height = height * ratio;
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  }

  function draw() {
    tiltX += (pointerX - tiltX) * 0.04;
    tiltY += (pointerY - tiltY) * 0.04;
    const ry = angle + tiltX * 0.6;
    const rx = 0.35 + tiltY * 0.35;
    const cy = Math.cos(ry), sy = Math.sin(ry), cx = Math.cos(rx), sx = Math.sin(rx);
    const radius = Math.min(width, height) * 0.46;
    const centreX = width > 940 ? width * 0.68 : width * 0.5;
    const centreY = height * 0.5;

    const projected = points.map(([x, y, z]) => {
      const x1 = x * cy + z * sy;
      const z1 = z * cy - x * sy;
      const y1 = y * cx - z1 * sx;
      const z2 = y * sx + z1 * cx;
      const scale = 2.6 / (2.6 - z2);
      return [centreX + x1 * radius * scale, centreY + y1 * radius * scale, (z2 + 1) / 2];
    });

    ctx.clearRect(0, 0, width, height);
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = 1;
    for (const [i, j] of edges) {
      const a = projected[i];
      const b = projected[j];
      ctx.globalAlpha = 0.04 + 0.2 * ((a[2] + b[2]) / 2);
      ctx.beginPath();
      ctx.moveTo(a[0], a[1]);
      ctx.lineTo(b[0], b[1]);
      ctx.stroke();
    }
    for (const [x, y, depth] of projected) {
      ctx.globalAlpha = 0.2 + 0.7 * depth;
      ctx.beginPath();
      ctx.arc(x, y, 0.8 + 1.8 * depth, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function loop() {
    angle += 0.0018;
    draw();
    frame = requestAnimationFrame(loop);
  }
  function play() {
    cancelAnimationFrame(frame);
    if (reduced) draw();
    else if (visible && !document.hidden) loop();
  }

  readColor();
  resize();
  play();

  window.addEventListener('resize', () => { resize(); play(); });
  window.addEventListener('themechange', () => { readColor(); play(); });
  window.addEventListener('pointermove', (e) => {
    pointerX = e.clientX / window.innerWidth - 0.5;
    pointerY = e.clientY / window.innerHeight - 0.5;
  }, { passive: true });
  document.addEventListener('visibilitychange', play);
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; play(); }).observe(canvas);
  }
})();
