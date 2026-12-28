// Runs before first paint so the page never flashes the wrong theme.
(function () {
  var root = document.documentElement;
  root.classList.add('js');
  var lens = null;
  try { lens = localStorage.getItem('lens'); } catch (e) { /* storage blocked */ }
  root.dataset.lens = lens === 'plain' ? 'plain' : 'tech';
  var saved = null;
  try { saved = localStorage.getItem('theme'); } catch (e) { /* storage blocked */ }
  var light = window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches;
  root.dataset.theme = saved === 'light' || saved === 'dark' ? saved : light ? 'light' : 'dark';
})();
