// Architecture flowcharts: simplified, generic views of systems I have worked on.
// Click a box to read about it. The moving dots only show which way data flows.
(function () {
  'use strict';

  const mount = document.querySelector('[data-arch]');
  if (!mount) return;

  // Each node: id, [column, row], name, sub-labels (plain, tech), descriptions (plain, tech), tags.
  // Edges marked 'ctl' are control or sign-in, not data.
  const node = (id, at, name, sub, subTech, plain, tech, tags) => ({ id, at, name, sub, subTech, plain, tech, tags });
  const VIEWS = [
    {
      id: 'usage',
      tab: 'AI usage analytics',
      cols: 5,
      plain: 'A system that shows an organisation what it uses and spends on AI tools. Tap a box to see what it does.',
      tech: 'Multi-tenant SaaS on AWS: vendor connectors, schema-per-tenant PostgreSQL, a FastAPI service, an MCP server for agents and an LLM insights worker.',
      nodes: [
        node('vendors', [0, 1], 'Vendor APIs', 'AI tools in use', 'usage · cost · seats',
          'The AI services a company pays for. Each keeps its own record of how they are used.',
          'AI vendors and developer tools, each with its own authentication, pagination and shape for usage, cost and seat data.',
          ['REST APIs', 'per-vendor handlers']),
        node('orch', [1, 0], 'Orchestration', 'the scheduler', 'EventBridge · SFN',
          'Starts the collection on a timer and keeps track of every step.',
          'EventBridge rules start Step Functions state machines. A Map state fans the refresh out across tenants with bounded concurrency.',
          ['EventBridge', 'Step Functions', 'Map state']),
        node('connectors', [1, 1], 'Connectors', 'collect the records', 'Lambda · watermarks',
          'Pulls the records in automatically, fetching only what is new.',
          'A handler per vendor behind a common interface. Watermarks make each sync incremental and handle partial windows.',
          ['AWS Lambda', 'Python', 'incremental sync', 'upserts']),
        node('db', [2, 1], 'PostgreSQL', 'the shared store', 'schema per tenant',
          'One database, with each customer’s records kept in their own space.',
          'RDS PostgreSQL in private subnets, encrypted. A shared registry plus one schema per tenant, with migrations run across all of them.',
          ['RDS PostgreSQL', 'schema per tenant', 'Alembic']),
        node('api', [3, 1], 'API', 'answers requests', 'FastAPI · EC2',
          'How the web app asks for the numbers. It only hands over the asking customer’s data.',
          'FastAPI behind a load balancer, reached from an API Gateway HTTP API over a VPC Link, with some read paths as Lambdas. The hostname selects the tenant.',
          ['FastAPI', 'API Gateway', 'VPC Link', 'Lambda']),
        node('web', [4, 1], 'Web app', 'charts for people', 'Next.js · CloudFront',
          'The dashboards people read to see where the money goes.',
          'A static Next.js export on S3 behind CloudFront. API calls stay on the same origin and are forwarded to API Gateway.',
          ['Next.js', 'React', 'S3', 'CloudFront']),
        node('auth', [4, 0], 'Identity', 'sign-in', 'Cognito · JWT',
          'Makes sure people and assistants are who they say they are.',
          'A Cognito user pool with email one-time codes issues the tokens. The API and MCP service verify them against its published keys.',
          ['Cognito', 'email OTP', 'JWKS']),
        node('worker', [2, 2], 'Insights worker', 'spots what changed', 'SQS · Fargate',
          'Looks through the records and writes up anything worth attention.',
          'Jobs pass through SQS, with a dead-letter queue, to an ECS Fargate worker that scales from zero. It gates on changed data before calling an LLM.',
          ['SQS + DLQ', 'ECS Fargate', 'autoscaling', 'LLM']),
        node('mcp', [3, 2], 'MCP service', 'for AI assistants', 'OAuth · read-only',
          'Lets an AI assistant ask questions about the data, after signing in properly.',
          'One MCP server process per tenant, started with that tenant’s read-only database credentials. Bearer tokens are verified before a tool runs.',
          ['Model Context Protocol', 'OAuth 2.0', 'read-only role']),
        node('agents', [4, 2], 'AI agents', 'assistants', 'MCP clients',
          'An assistant such as Claude, asking about your own organisation’s usage.',
          'MCP clients sign in with OAuth, then call tools against their own tenant’s data.',
          ['tool calls', 'bearer tokens']),
      ],
      edges: [['vendors', 'connectors'], ['orch', 'connectors', 'ctl'], ['connectors', 'db'], ['db', 'api'], ['api', 'web'],
        ['auth', 'web', 'ctl'], ['auth', 'api', 'ctl'], ['db', 'worker'], ['db', 'mcp'], ['mcp', 'agents']],
      under: ['AWS CDK (Python)', 'VPC endpoints', 'Secrets Manager', 'CloudWatch alarms', 'GitHub Actions + OIDC'],
    },
    {
      id: 'cost',
      tab: 'Cloud cost insights',
      cols: 6,
      plain: 'A system that reads a cloud bill, spots what looks unusual and tells the team. Tap a box to see what it does.',
      tech: 'Scheduled serverless pipeline over AWS cost data, with parallel fetches, anomaly detection and LLM analysis.',
      nodes: [
        node('sched', [0, 1], 'EventBridge', 'the alarm clock', 'daily cron',
          'Starts the job every day, so nobody has to remember.',
          'A daily cron schedule starts the state machine, with a retry policy on the trigger.',
          ['EventBridge Scheduler', 'cron']),
        node('flow', [1, 1], 'Step Functions', 'the coordinator', 'state machine',
          'Runs the steps in order and tries again if one fails.',
          'Runs the fetch branches in parallel, checks they all succeeded, then continues. Tasks retry with exponential backoff.',
          ['Parallel state', 'retries', 'backoff']),
        node('cur', [2, 0], 'Cost data', 'the bill', 'CUR · Athena',
          'The detailed cloud bill, which can be asked questions.',
          'AWS Cost and Usage Report data in S3, queried with SQL through Athena.',
          ['CUR', 'Athena', 'Glue crawler']),
        node('fetch', [2, 1], 'Fetch', 'reads the bill', 'Lambda · Python',
          'Reads the bill from several angles at the same time.',
          'Python Lambdas pull daily, weekly and monthly views concurrently and write them to S3.',
          ['AWS Lambda', 'Python']),
        node('llm', [3, 0], 'LLM API', 'the writer', 'Claude',
          'The AI that puts the numbers into ordinary words.',
          'The model behind the written analysis. Its API key is read from Secrets Manager at run time.',
          ['Claude', 'Secrets Manager']),
        node('analyse', [3, 1], 'Analyse', 'finds what changed', 'anomaly detection',
          'Spots unusual changes and writes up what it found.',
          'Compares moving averages to flag unusual movement, then has the model turn the figures into findings.',
          ['AWS Lambda', 'moving average']),
        node('meta', [4, 0], 'DynamoDB', 'run history', 'GSI by account',
          'A logbook of every run.',
          'Run metadata, with a secondary index for listing one account’s runs by time.',
          ['DynamoDB', 'GSI', 'on-demand']),
        node('store', [4, 1], 'S3', 'keeps the results', 'versioned · encrypted',
          'Saves every result, so earlier runs can be looked back at.',
          'Raw pulls and analyses are kept per run in a versioned, encrypted bucket with lifecycle rules.',
          ['S3', 'versioning', 'lifecycle rules']),
        node('slack', [4, 2], 'Slack', 'tells the team', 'webhook',
          'Sends the findings to the team.',
          'A final step posts the findings. If it fails, the run still succeeds.',
          ['Slack webhook', 'non-critical step']),
        node('web', [5, 1], 'Web app', 'for the team', 'API GW · Next.js',
          'Shows the results and lets the team start a run themselves.',
          'A Next.js front end calls Lambdas through API Gateway to start runs and page through past results.',
          ['Next.js', 'API Gateway', 'Lambda']),
      ],
      edges: [['sched', 'flow', 'ctl'], ['flow', 'fetch', 'ctl'], ['cur', 'fetch'], ['fetch', 'analyse'], ['llm', 'analyse'],
        ['analyse', 'store'], ['analyse', 'meta'], ['analyse', 'slack'], ['store', 'web']],
      under: ['Terraform', 'IAM role per function', 'CloudWatch logs', 'Secrets Manager'],
    },
  ];

  function el(tag, attrs) {
    const node = document.createElement(tag);
    Object.keys(attrs || {}).forEach((key) => {
      if (key === 'text') node.textContent = attrs[key];
      else node.setAttribute(key, attrs[key]);
    });
    for (let i = 2; i < arguments.length; i++) if (arguments[i]) node.append(arguments[i]);
    return node;
  }
  const both = (tag, plain, tech) => [el(tag, { class: 'lens-plain', text: plain }), el(tag, { class: 'lens-tech', text: tech })];

  const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const CROSSING = 0.5; // seconds for a dot to travel one link
  const PER_EDGE = 6;
  let view = VIEWS[0];
  let selected = 0;
  let nodes = [];
  let edges = [];
  let paths = [];
  let frame = 0;
  let onScreen = !('IntersectionObserver' in window);

  // ---- Markup --------------------------------------------------------------
  const tabs = VIEWS.map((v) => el('button', { type: 'button', role: 'tab', class: 'arch-tab', id: 'arch-tab-' + v.id, 'aria-controls': 'arch-view', text: v.tab }));
  const tabList = el('div', { class: 'arch-tabs', role: 'tablist', 'aria-label': 'Choose a system' });
  tabList.append.apply(tabList, tabs);
  const intro = el('p', { class: 'arch-intro' });
  const canvas = el('canvas', { class: 'arch-canvas', 'aria-hidden': 'true' });
  const graph = el('div', { class: 'arch-graph' });
  const stage = el('div', { class: 'arch-stage' }, canvas, graph);
  const title = el('h4');
  const body = el('div');
  const prev = el('button', { type: 'button', class: 'arch-arrow', 'aria-label': 'Previous step', text: '‹' });
  const next = el('button', { type: 'button', class: 'arch-arrow', 'aria-label': 'Next step', text: '›' });
  const detail = el('section', { class: 'arch-detail', 'aria-live': 'polite' },
    el('div', { class: 'arch-detail-head' }, title, el('div', { class: 'arch-arrows' }, prev, next)), body);
  const under = el('ul', { class: 'arch-under', 'aria-label': 'Running underneath' });
  const legend = el('p', { class: 'arch-legend' },
    el('span', { class: 'arch-key-data', text: 'data flow' }), el('span', { class: 'arch-key-ctl', text: 'triggers and sign-in' }));
  const panel = el('div', { class: 'arch-view', id: 'arch-view', role: 'tabpanel' }, intro, stage, legend, detail, under);
  const card = el('div', { class: 'arch' },
    el('div', { class: 'arch-head' }, tabList,
      el('p', { class: 'arch-note', text: 'Simplified, with generic names.' })),
    panel);
  mount.textContent = '';
  mount.append(card);

  // ---- Rendering -----------------------------------------------------------
  function select(i) {
    selected = (i + view.nodes.length) % view.nodes.length;
    const n = view.nodes[selected];
    title.textContent = n.name;
    body.textContent = '';
    body.append.apply(body, both('p', n.plain, n.tech));
    const tags = el('ul', { class: 'arch-tags lens-tech' });
    n.tags.forEach((t) => tags.append(el('li', { text: t })));
    body.append(tags);
    nodes.forEach((b, j) => {
      b.classList.toggle('is-selected', j === selected);
      b.setAttribute('aria-pressed', String(j === selected));
    });
  }

  function makeNode(n, i) {
    const b = el('button', { type: 'button', class: 'arch-node' },
      el('span', { class: 'arch-name', text: n.name }),
      el('span', { class: 'arch-sub lens-plain', text: n.sub }),
      el('span', { class: 'arch-sub lens-tech', text: n.subTech }));
    if (n.id === 'db' || n.id === 'store' || n.id === 'meta') b.classList.add('arch-node-db');
    b.style.setProperty('--c', n.at[0] + 1);
    b.style.setProperty('--r', n.at[1] + 1);
    b.addEventListener('click', () => select(i));
    nodes.push(b);
    return b;
  }

  function show(v) {
    view = v;
    nodes = [];
    tabs.forEach((t, i) => {
      const on = VIEWS[i] === v;
      t.setAttribute('aria-selected', String(on));
      t.tabIndex = on ? 0 : -1;
    });
    panel.setAttribute('aria-labelledby', 'arch-tab-' + v.id);
    intro.textContent = '';
    intro.append.apply(intro, both('span', v.plain, v.tech));

    graph.textContent = '';
    graph.style.setProperty('--arch-cols', v.cols);
    v.nodes.forEach((n, i) => graph.append(makeNode(n, i)));
    const index = (id) => v.nodes.findIndex((n) => n.id === id);
    edges = v.edges.map((e) => ({ from: index(e[0]), to: index(e[1]), ctl: e[2] === 'ctl' }));

    under.textContent = '';
    v.under.forEach((name) => under.append(el('li', { text: name })));
    // Start on the data store, or the analysis step
    select(Math.max(0, v.nodes.findIndex((n) => n.id === 'db' || n.id === 'analyse')));
    measure();
    draw(0);
    nodes.forEach((n) => watcher && watcher.observe(n));
  }

  // ---- Canvas --------------------------------------------------------------
  const ctx = canvas.getContext('2d');
  const color = {};
  let size = { w: 0, h: 0 };

  function readColors() {
    const style = getComputedStyle(document.documentElement);
    ['line', 'accent', 'accent-2'].forEach((name) => { color[name] = style.getPropertyValue('--' + name).trim(); });
  }

  function measure() {
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    size = { w: canvas.clientWidth, h: canvas.clientHeight };
    canvas.width = Math.round(size.w * ratio);
    canvas.height = Math.round(size.h * ratio);
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    const origin = canvas.getBoundingClientRect();
    const box = (n) => {
      const r = n.getBoundingClientRect();
      return { l: r.left - origin.left, r: r.right - origin.left, t: r.top - origin.top, b: r.bottom - origin.top, x: (r.left + r.right) / 2 - origin.left, y: (r.top + r.bottom) / 2 - origin.top };
    };
    const stacked = getComputedStyle(graph).getPropertyValue('--stacked').trim() === '1';
    paths = edges.map((edge) => {
      const a = box(nodes[edge.from]);
      const b = box(nodes[edge.to]);
      const overlapX = a.l < b.r && b.l < a.r;
      const overlapY = a.t < b.b && b.t < a.b;
      if (overlapX || (stacked && !overlapY)) {
        const down = b.y > a.y;
        const start = [a.x, down ? a.b : a.t];
        const end = [b.x, down ? b.t : b.b];
        const mid = (start[1] + end[1]) / 2;
        return { ctl: edge.ctl, p: [start, [start[0], mid], [end[0], mid], end] };
      }
      const right = b.x > a.x;
      const start = [right ? a.r : a.l, a.y];
      const end = [right ? b.l : b.r, b.y];
      const mid = (start[0] + end[0]) / 2;
      return { ctl: edge.ctl, p: [start, [mid, start[1]], [mid, end[1]], end] };
    });
  }

  function point(p, t) {
    const u = 1 - t;
    const w = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t];
    return [0, 1].map((k) => w[0] * p[0][k] + w[1] * p[1][k] + w[2] * p[2][k] + w[3] * p[3][k]);
  }

  function draw(seconds) {
    ctx.clearRect(0, 0, size.w, size.h);
    paths.forEach((path) => {
      const p = path.p;
      const trace = () => {
        ctx.beginPath();
        ctx.moveTo(p[0][0], p[0][1]);
        ctx.bezierCurveTo(p[1][0], p[1][1], p[2][0], p[2][1], p[3][0], p[3][1]);
        ctx.stroke();
      };
      ctx.lineWidth = 2;
      ctx.setLineDash([]);
      ctx.strokeStyle = color.line;
      if (!path.ctl) trace();
      ctx.setLineDash(path.ctl ? [3, 6] : [4, 8]);
      ctx.lineDashOffset = motion.matches ? 0 : -(seconds * (path.ctl ? 10 : 24)) % (path.ctl ? 9 : 12);
      ctx.strokeStyle = path.ctl ? color['accent-2'] : color.accent;
      ctx.globalAlpha = path.ctl ? 0.75 : 0.45;
      trace();
      ctx.globalAlpha = 1;
    });
    ctx.setLineDash([]);
    if (motion.matches) return;
    const spread = size.w < 600 ? 7 : 10;
    paths.forEach((path, i) => {
      if (path.ctl) return;
      const p = path.p;
      const sideways = Math.abs(p[3][0] - p[0][0]) > Math.abs(p[3][1] - p[0][1]);
      for (let k = 0; k < PER_EDGE; k++) {
        const run = seconds / CROSSING + k / PER_EDGE + i * 0.13;
        // Each dot gets its own lane, chosen afresh every time it sets off, so the stream looks alive
        const lane = scatter(Math.floor(run) * PER_EDGE + k + i * 31) - 0.5;
        const at = point(p, run % 1);
        const x = at[0] + (sideways ? 0 : lane * spread);
        const y = at[1] + (sideways ? lane * spread : 0);
        ctx.fillStyle = k % 3 ? color.accent : color['accent-2'];
        ctx.globalAlpha = 0.22;
        ctx.beginPath();
        ctx.arc(x, y, 5.4, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
        ctx.beginPath();
        ctx.arc(x, y, 2.6, 0, Math.PI * 2);
        ctx.fill();
      }
    });
  }

  function scatter(n) {
    const v = Math.sin(n * 12.9898) * 43758.5453;
    return v - Math.floor(v);
  }

  function loop(now) {
    draw(now / 1000);
    frame = requestAnimationFrame(loop);
  }

  // The dots move only while the diagram can be seen.
  function play() {
    cancelAnimationFrame(frame);
    if (!onScreen || document.hidden || motion.matches) { draw(0); return; }
    frame = requestAnimationFrame(loop);
  }

  // ---- Switching systems ---------------------------------------------------
  // The old diagram slides out, then the new one assembles box by box
  const EASE = 'cubic-bezier(.22, .8, .24, 1)';
  let wanted = view;
  let timer = 0;
  let leaving = [];
  function go(v) {
    if (v === wanted) return;
    const way = VIEWS.indexOf(v) > VIEWS.indexOf(wanted) ? 1 : -1;
    wanted = v;
    tabs.forEach((t, i) => { t.setAttribute('aria-selected', String(VIEWS[i] === v)); t.tabIndex = VIEWS[i] === v ? 0 : -1; });
    if (motion.matches || !panel.animate) { show(v); return; }
    const parts = [intro, stage, detail, under];
    clearTimeout(timer);
    leaving.forEach((a) => a.cancel());
    leaving = parts.map((part) => part.animate(
      [{ opacity: 1, translate: '0 0' }, { opacity: 0, translate: (-18 * way) + 'px 0' }],
      { duration: 150, easing: 'ease-in', fill: 'forwards' },
    ));
    timer = setTimeout(() => {
      show(v);
      leaving.forEach((a) => a.cancel());
      leaving = [];
      [intro, detail, under].forEach((part, i) => part.animate(
        [{ opacity: 0, translate: (18 * way) + 'px 0' }, { opacity: 1, translate: '0 0' }],
        { duration: 320, delay: i * 50, easing: EASE, fill: 'backwards' },
      ));
      nodes.forEach((node, i) => node.animate(
        [{ opacity: 0, scale: 0.86, translate: (14 * way) + 'px 8px' }, { opacity: 1, scale: 1, translate: '0 0' }],
        { duration: 380, delay: i * 34, easing: 'cubic-bezier(.3, 1.3, .5, 1)', fill: 'backwards' },
      ));
      // The connecting lines appear once the boxes have landed
      canvas.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 420, delay: 260, easing: 'ease-out', fill: 'backwards' });
    }, 150);
  }

  // ---- Interaction ---------------------------------------------------------
  tabs.forEach((t, i) => {
    t.addEventListener('click', () => go(VIEWS[i]));
    t.addEventListener('keydown', (e) => {
      const by = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
      if (!by) return;
      e.preventDefault();
      const to = (i + by + VIEWS.length) % VIEWS.length;
      go(VIEWS[to]);
      tabs[to].focus();
    });
  });
  prev.addEventListener('click', () => select(selected - 1));
  next.addEventListener('click', () => select(selected + 1));

  const relayout = () => { measure(); draw(0); };
  const watcher = 'ResizeObserver' in window ? new ResizeObserver(relayout) : null;
  readColors();
  show(view);
  if (watcher) watcher.observe(stage);
  else window.addEventListener('resize', relayout);
  window.addEventListener('themechange', () => { readColors(); draw(0); });
  window.addEventListener('lenschange', relayout);
  document.addEventListener('visibilitychange', play);
  if (motion.addEventListener) motion.addEventListener('change', play);
  if ('IntersectionObserver' in window) {
    new IntersectionObserver((entries) => {
      onScreen = entries[entries.length - 1].isIntersecting;
      if (onScreen) measure();
      play();
    }).observe(card);
  }
  play();
})();
