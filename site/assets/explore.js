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
    if (root.dataset.lens !== lens) root.classList.add('lens-fade'); // new wording fades in
    root.dataset.lens = lens;
    try { localStorage.setItem('lens', lens); } catch (e) { /* storage blocked */ }
    $$('[data-lens-set]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.lensSet === lens)));
    window.dispatchEvent(new CustomEvent('lenschange', { detail: lens }));
  }
  $$('[data-lens-set]').forEach((b) => b.addEventListener('click', () => {
    setLens(b.dataset.lensSet);
  }));
  setLens(root.dataset.lens === 'plain' ? 'plain' : 'tech');
  window.portfolio.setLens = setLens;

  /* 30-second summary */
  const summary = $('.summary');
  function openSummary() {
    if (summary && typeof summary.showModal === 'function' && !summary.open) {
      $('[data-copy-status]', summary).textContent = '';
      summary.showModal();
      summary.scrollTop = 0;
    }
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
      const done = (message) => { status.textContent = message; status.scrollIntoView({ block: 'nearest' }); };
      if (!navigator.clipboard) { done('Copy is not available in this browser.'); return; }
      navigator.clipboard.writeText(text).then(
        () => done('Copied. Paste it into an email or chat.'),
        () => done('The browser did not allow copying.'),
      );
    });
  }

  /* Skill explorer: every line below comes from the resume or the project code */
  const work = {
    platform: ['Kickdrum', 'Led the multi-tenant conversion of an AI usage and cost platform'],
    ai: ['Kickdrum', 'LLM invoice parsing and natural language to read-only SQL'],
    mcp: ['Kickdrum', 'Hardened per-tenant MCP services used by AI agents'],
    engine: ['Kickdrum', 'Cloud cost engine, from a Node.js core to a pipeline over AWS usage data'],
    infra: ['Kickdrum', 'AWS CDK infrastructure: isolated compute and PostgreSQL with CI/CD'],
    migrate: ['Kickdrum', 'AWS CDK v1 to v2 migration, 25% faster deployments'],
    spend: ['Kickdrum', '34% AWS spend reduction through RDS and EKS tuning'],
    events: ['Kickdrum', 'Event-driven anomaly detection with EventBridge and Step Functions'],
    reports: ['Kickdrum', 'Python and Claude CLI report workflow, 85% less overhead'],
    ui: ['Kickdrum', 'React and Next.js analytics dashboards, 20% faster page loads'],
    savings: ['Kickdrum', 'TypeScript analysers that price cloud savings'],
    sync: ['Project', 'Sync and async API in FastAPI, with a queue and retries'],
    intern: ['Internship', '16-week full-stack programme'],
    devops: ['Internship', 'DevOps elective: Terraform, Docker, EKS and Jenkins'],
    booknest: ['Internship', 'BookNest, a multi-tenant hotel booking engine on Azure'],
    knowyourcode: ['Project', 'knowyourcode, a map of the parts of a codebase that can bite you'],
    redmargin: ['Project', 'Redmargin, checks whether a coding agent followed your rules'],
    ballast: ['Project', 'Ballast, a Docker image analyser with a GitHub Action'],
    shushot: ['Project', 'Shushot, in-browser screenshot redaction'],
    overlap: ['Project', 'Overlap, a time-zone meeting finder'],
    janitor: ['Project', 'Cloud Janitor, a read-only AWS cost scanner'],
    dsa: ['Practice', 'Data structures and algorithms, GeeksforGeeks global rank under 3000'],
    site: ['Project', 'This website, written without a framework'],
  };
  const evidence = {
    Python: ['infra', 'reports', 'knowyourcode', 'ballast', 'janitor'],
    TypeScript: ['savings', 'knowyourcode', 'redmargin', 'intern'],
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
    PostgreSQL: ['infra', 'knowyourcode'],
    'Schema design': ['booknest'],
    'Query optimisation': ['booknest'],
    React: ['ui', 'knowyourcode', 'redmargin', 'booknest'],
    'Next.js': ['ui'],
    FastAPI: ['knowyourcode', 'redmargin', 'sync'],
    Redux: ['booknest'],
    HTML: ['site', 'overlap', 'shushot'],
    CSS: ['site', 'overlap', 'shushot'],
    'LLM integrations': ['ai', 'knowyourcode'],
    MCP: ['mcp'],
    'GenAI applications': ['ai'],
    'Prompt engineering': ['reports'],
    'Claude Code': ['reports', 'knowyourcode', 'redmargin', 'site'],
    Cursor: ['ui'],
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
    button.addEventListener('click', () => {
      show(name, button);
      // once the panel has finished growing
      setTimeout(() => {
        if (panel.getBoundingClientRect().top > window.innerHeight - 140) panel.scrollIntoView({ block: 'nearest' });
      }, 380);
    });
    li.textContent = '';
    li.appendChild(button);
    buttons.push(button);
  });
  const first = buttons.find((b) => b.textContent === 'Python') || buttons[0];
  if (first) show(first.textContent, first);
})();
