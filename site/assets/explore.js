// Three visitor aids: the plain/technical switch, the 30-second summary and the skill explorer.
(function () {
  'use strict';

  const root = document.documentElement;
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => Array.from(el.querySelectorAll(s));
  const make = (tag, className, text) => {
    const el = document.createElement(tag);
    if (className) el.className = className;
    if (text) el.textContent = text;
    return el;
  };
  window.portfolio = window.portfolio || {};

  /* Plain English / Technical */
  function setLens(lens) {
    root.dataset.lens = lens;
    try { localStorage.setItem('lens', lens); } catch (e) { /* storage blocked */ }
    $$('[data-lens-set]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.lensSet === lens)));
    window.dispatchEvent(new CustomEvent('lenschange', { detail: lens }));
  }
  $$('[data-lens-set]').forEach((b) => b.addEventListener('click', () => {
    const apply = () => setLens(b.dataset.lensSet);
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (document.startViewTransition && !calm) document.startViewTransition(apply);
    else apply();
  }));
  setLens(root.dataset.lens === 'plain' ? 'plain' : 'tech');
  window.portfolio.setLens = setLens;

  /* 30-second summary */
  const summary = $('.summary');
  function openSummary() {
    if (summary && typeof summary.showModal === 'function' && !summary.open) summary.showModal();
  }
  window.portfolio.openSummary = openSummary;
  $$('[data-open-summary]').forEach((b) => b.addEventListener('click', openSummary));
  if (summary) {
    summary.addEventListener('click', (e) => {
      const r = summary.getBoundingClientRect(); const outside = e.target === summary && (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom);
      if (outside || e.target.closest('[data-close]')) summary.close();
    });
    const copy = $('[data-copy-summary]', summary);
    const status = $('[data-copy-status]', summary);
    copy.addEventListener('click', () => {
      const rows = $$('dl > div', summary).map((row) => $('dt', row).textContent + ': ' + $('dd', row).textContent);
      const text = ['Kunal Madan'].concat(rows, 'https://kunalm01.github.io/').join('\n');
      const done = (message) => { status.textContent = message; };
      if (!navigator.clipboard) { done('Copy is not available in this browser.'); return; }
      navigator.clipboard.writeText(text).then(
        () => done('Copied. Paste it into an email or chat.'),
        () => done('The browser did not allow copying.'),
      );
    });
  }

  /* Skill explorer: every line below comes from the resume or the project code */
  const work = {
    platform: ['Kickdrum', 'Multi-tenant AI usage and cost analytics platform'],
    mcp: ['Kickdrum', 'MCP service giving secure access to AI telemetry over OAuth 2.0'],
    engine: ['Kickdrum', 'Cloud cost engine, from a Node.js core to a pipeline over AWS usage data'],
    infra: ['Kickdrum', 'AWS CDK infrastructure: isolated compute and PostgreSQL with CI/CD'],
    migrate: ['Kickdrum', 'AWS CDK v1 to v2 migration, 25% faster deployments'],
    spend: ['Kickdrum', '34% AWS spend reduction through RDS and EKS tuning'],
    events: ['Kickdrum', 'Event-driven anomaly detection with EventBridge and Step Functions'],
    reports: ['Kickdrum', 'Python and Claude CLI report workflow, 85% less overhead'],
    ui: ['Kickdrum', 'React analytics dashboards, 20% faster page loads'],
    intern: ['Internship', '16-week full-stack programme'],
    devops: ['Internship', 'DevOps elective: Terraform, Docker, EKS and Jenkins'],
    booknest: ['Internship', 'BookNest, a multi-tenant hotel booking engine on Azure'],
    ballast: ['Project', 'ballast, a Docker image analyser with a GitHub Action'],
    shushot: ['Project', 'shushot, in-browser screenshot redaction'],
    overlap: ['Project', 'overlap, a time-zone meeting finder'],
    janitor: ['Project', 'cloud-janitor, a read-only AWS cost scanner'],
    dsa: ['Practice', 'Data structures and algorithms, GeeksforGeeks global rank under 3000'],
    site: ['Project', 'This website, written without a framework'],
  };
  const evidence = {
    Python: ['infra', 'reports', 'ballast', 'janitor'],
    TypeScript: ['intern'],
    JavaScript: ['ui', 'shushot', 'overlap', 'site'],
    Java: ['booknest', 'intern'],
    SQL: ['booknest'],
    'C++': ['dsa'],
    AWS: ['infra', 'engine', 'spend', 'events', 'janitor'],
    Azure: ['booknest', 'intern'],
    'AWS CDK': ['infra', 'migrate'],
    Terraform: ['devops'],
    Docker: ['ballast', 'devops'],
    'GitHub Actions': ['infra', 'ballast', 'site'],
    'CI/CD': ['infra', 'devops'],
    'Node.js': ['engine', 'intern'],
    'Spring Boot': ['booknest', 'intern'],
    'REST APIs': ['booknest'],
    'OAuth 2.0': ['mcp'],
    PostgreSQL: ['infra'],
    'Schema design': ['booknest'],
    'Query optimisation': ['booknest'],
    React: ['ui', 'booknest'],
    Redux: ['booknest'],
    HTML: ['site', 'overlap', 'shushot'],
    CSS: ['site', 'overlap', 'shushot'],
    'LLM integrations': ['platform'],
    MCP: ['mcp'],
    'Prompt engineering': ['reports'],
    'Claude Code': ['reports'],
    Cursor: ['ui'],
    'GitHub Copilot': ['infra'],
  };

  const grid = $('.skills');
  const panel = $('.evidence');
  if (!grid || !panel) return;
  const buttons = [];

  function show(name, button) {
    buttons.forEach((b) => b.setAttribute('aria-pressed', String(b === button)));
    panel.textContent = '';
    panel.appendChild(make('h3', '', name));
    const keys = evidence[name];
    if (!keys) {
      panel.appendChild(make('p', 'muted', 'Listed on my resume. Ask me about it.'));
      return;
    }
    const list = make('ul');
    keys.forEach((key, i) => {
      const item = make('li');
      item.style.animationDelay = i * 60 + 'ms';
      item.appendChild(make('span', 'where', work[key][0]));
      item.appendChild(make('span', '', work[key][1]));
      list.appendChild(item);
    });
    panel.appendChild(list);
  }

  $$('.tags li', grid).forEach((li) => {
    const name = li.textContent.trim();
    const button = make('button', '', name);
    button.type = 'button';
    button.setAttribute('aria-pressed', 'false');
    button.addEventListener('click', () => show(name, button));
    li.textContent = '';
    li.appendChild(button);
    buttons.push(button);
  });
  const first = buttons.find((b) => b.textContent === 'Python') || buttons[0];
  if (first) show(first.textContent, first);
})();
