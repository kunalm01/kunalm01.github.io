// The AI section: the illustrated agent session plays when it comes on screen, and the
// headline number counts up. Without this script everything is simply shown.
(function () {
  'use strict';

  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches || !('IntersectionObserver' in window)) {
    const button = document.querySelector('[data-agent-replay]');
    if (button) button.hidden = true;
    return;
  }

  function once(el, threshold, run) {
    const io = new IntersectionObserver((entries) => {
      if (!entries.some((e) => e.isIntersecting)) return;
      io.disconnect();
      run();
    }, { threshold });
    io.observe(el);
  }

  const box = document.querySelector('[data-agent]');
  if (box) {
    const steps = Array.from(box.querySelectorAll('.agent-steps li'));
    let timers = [];
    const after = (ms, fn) => timers.push(setTimeout(fn, ms));
    const play = () => {
      timers.forEach(clearTimeout);
      timers = [];
      steps.forEach((li) => li.classList.remove('on', 'busy'));
      steps.forEach((li, i) => {
        const at = 250 + i * 900;
        if (i) after(at - 450, () => li.classList.add('on', 'busy')); // thinking dots first
        after(at, () => { li.classList.remove('busy'); li.classList.add('on'); });
      });
    };
    box.classList.add('agent-live');
    box.querySelector('[data-agent-replay]').addEventListener('click', play);
    once(box, 0.35, play);
  }

  const number = document.querySelector('[data-count]');
  if (number) {
    const end = Number(number.dataset.count);
    once(number, 1, () => {
      const start = performance.now();
      const step = (now) => {
        const t = Math.min(1, (now - start) / 1100);
        number.textContent = String(Math.round(end * (1 - Math.pow(1 - t, 3))));
        if (t < 1) requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
      setTimeout(() => { number.textContent = String(end); }, 1400); // in case frames are paused
    });
  }
})();
