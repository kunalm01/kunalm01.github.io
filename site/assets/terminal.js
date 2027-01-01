// The interactive terminal in the hero. All output is added as text, never as HTML.
(function () {
  'use strict';

  const root = document.querySelector('[data-terminal]');
  if (!root) return;
  const output = root.querySelector('[data-term-output]');
  const form = root.querySelector('[data-term-form]');
  const input = form.querySelector('input');

  const links = {
    resume: 'assets/Kunal-Madan-Resume.pdf',
    linkedin: 'https://www.linkedin.com/in/kunal-madan/',
    github: 'https://github.com/kunalm01',
    leetcode: 'https://leetcode.com/u/kunalm01/',
    knowyourcode: 'https://knowyourcode.pages.dev',
    redmargin: 'https://kunalm01.github.io/redmargin/',
    ballast: 'https://github.com/kunalm01/ballast',
    shushot: 'https://kunalm01.github.io/shushot/',
    overlap: 'https://kunalm01.github.io/overlap/',
    'cloud-janitor': 'https://github.com/kunalm01/cloud-janitor',
  };

  const commands = {
    help: () => [
      'about        who I am',
      'ai           how I build with AI',
      'experience   where I have worked',
      'projects     things I have built',
      'skills       what I work with',
      'certs        certifications',
      'contact      how to reach me',
      'resume       download my resume',
      'open <name>  ' + Object.keys(links).filter((k) => k !== 'resume').join(', '),
      'summary      the 30-second version',
      'arch         jump to the architecture diagrams',
      'plain | tech change how things are explained',
      'hud          live stats about this page',
      'theme        switch light or dark',
      'security     check this page, live',
      'clear        clear the screen',
    ],
    whoami: () => ['Kunal Madan, software engineer. Backend, cloud, full-stack, AI.'],
    about: () => [
      'Computer Engineering, Thapar Institute (2020 to 2024).',
      'SDE 2 at Kickdrum in Bengaluru.',
      'I like the place where backend, cloud and AI meet.',
    ],
    ai: () => [
      'Built   LLM invoice parsing and natural language to SQL',
      'Tools   Claude, Claude Code, ChatGPT, Gemini, Cursor',
      'SDKs    Anthropic, OpenAI, MCP, LangChain',
      'Result  85% less report overhead with a Python and Claude CLI workflow',
    ],
    experience: () => [
      'Jul 2024 to now   SDE 1, then SDE 2, Kickdrum',
      '  Multi-tenancy, LLM invoice parsing, language-to-SQL,',
      '  cloud cost analysers, AWS CDK, React dashboards.',
      'Jan to Jun 2024   SDE Intern, Kickdrum',
      '  Built BookNest, a multi-tenant hotel booking engine on Azure.',
    ],
    projects: () => [
      'knowyourcode    find your risky code',
      'Redmargin       check agent rules',
      'Ballast         slim Docker images',
      'Shushot         redact screenshots',
      'Try: open knowyourcode',
    ],
    skills: () => [
      'Python, TypeScript, JavaScript, Java, SQL, C++',
      'AWS, Azure, AWS CDK, Terraform, Docker, GitHub Actions',
      'Node.js, FastAPI, Spring Boot, PostgreSQL, React, Next.js',
      'LLM integrations, MCP, prompt engineering',
    ],
    certs: () => [
      'AWS Machine Learning Engineer, Associate (Jan 2026 to Jan 2029)',
      'AWS AI Practitioner (May 2025 to May 2028)',
      'Claude Certified Architect, Foundations (May to Nov 2026, expired)',
    ],
    contact: () => ['LinkedIn: open linkedin', 'GitHub:   open github', 'LeetCode: open leetcode'],
    resume: () => { document.querySelector('a[download]').click(); return ['Downloading resume…']; },
    theme: () => { window.portfolio.toggleTheme(); return ['Theme switched.']; },
    open: (name) => {
      if (name === 'resume') return commands.resume();
      if (!Object.prototype.hasOwnProperty.call(links, name)) return ['Usage: open ' + Object.keys(links).join(' | ')];
      window.open(links[name], '_blank', 'noopener,noreferrer');
      return ['Opening ' + name + '…'];
    },
    summary: () => { window.portfolio.openSummary(); return ['Opening summary…']; },
    arch: () => { document.getElementById('lab').scrollIntoView(); return ['Jumping to the architecture diagrams…']; },
    plain: () => { window.portfolio.setLens('plain'); return ['Now explaining in plain English.']; },
    tech: () => { window.portfolio.setLens('tech'); return ['Now explaining technically.']; },
    // The panel takes focus when it opens; give it back so typing stays in the terminal
    hud: () => { window.portfolio.toggleHud(); input.focus({ preventScroll: true }); return ['Toggling live page stats…']; },
    security: () => securityReport(),
    sudo: () => ['Nice try. You already have read access.'],
  };

  // Checked in this browser when you ask; "scripts" reads this page's own policy
  function securityReport() {
    const meta = document.querySelector('meta[http-equiv="Content-Security-Policy"]');
    const policy = meta ? meta.content : '';
    const outside = performance.getEntriesByType('resource').filter((r) => new URL(r.name, location.href).origin !== location.origin).length;
    let injection = 'not enforced: no Trusted Types here';
    if (window.trustedTypes) {
      console.info('security: the blocked assignment below is a deliberate injection test');
      try {
        document.createElement('div').innerHTML = '<img src=x>';
        injection = 'NOT blocked';
      } catch (e) { injection = 'blocked by the browser'; }
    }
    const sameOrigin = /script-src 'self';/.test(policy);
    const row = (ok, name, value) => (ok ? '✓ ' : '· ') + name.padEnd(16) + value;
    return [
      row(location.protocol === 'https:', 'transport', location.protocol === 'https:' ? 'HTTPS' : 'local preview, no TLS'),
      row(sameOrigin, 'scripts', sameOrigin ? 'this origin only' : 'not restricted'),
      row(injection.startsWith('blocked'), 'html injection', injection),
      row(outside === 0, 'third parties', outside + ' requests'),
      row(document.cookie === '', 'cookies', document.cookie ? 'present' : 'none'),
      row(window.top === window.self, 'framing', window.top === window.self ? 'not framed' : 'framed'),
      'Found a problem? open linkedin',
    ];
  }

  const history = [];
  let cursor = 0;

  function print(text, className, prompt) {
    const p = document.createElement('p');
    if (className) p.className = className;
    if (prompt) {
      const s = document.createElement('span');
      s.className = 'prompt';
      s.textContent = '$ ';
      p.appendChild(s);
    }
    p.appendChild(document.createTextNode(text));
    output.appendChild(p);
    return p;
  }

  function run(raw) {
    const line = raw.trim();
    if (!line) return;
    history.push(line);
    cursor = history.length;
    const [name, ...args] = line.toLowerCase().split(/\s+/);
    if (name === 'clear') { output.textContent = ''; return; }
    const echo = print(line, '', true);
    if (Object.prototype.hasOwnProperty.call(commands, name)) {
      print(commands[name](args[0]).join('\n'));
    } else {
      print('command not found: ' + name + '. Try help.', 'muted');
    }
    output.scrollTop = echo.offsetTop - output.offsetTop - 8;
  }

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    run(input.value);
    input.value = '';
  });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowUp' && cursor > 0) {
      e.preventDefault();
      input.value = history[--cursor];
    } else if (e.key === 'ArrowDown' && cursor < history.length) {
      e.preventDefault();
      input.value = history[++cursor] || '';
    } else if (e.key === 'Tab' && !e.shiftKey && input.value.trim()) {
      const hit = Object.keys(commands).concat('clear').find((c) => c.startsWith(input.value.trim().toLowerCase()));
      if (hit && hit !== input.value) { e.preventDefault(); input.value = hit; }
    }
  });
  // The opening lines arrive one after another, once
  if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    const lines = Array.from(output.querySelectorAll('.boot'));
    lines.forEach((line, i) => {
      line.classList.add('boot-wait');
      setTimeout(() => line.classList.remove('boot-wait'), 500 + i * 320);
    });
  }

  root.querySelectorAll('[data-cmd]').forEach((b) => b.addEventListener('click', () => run(b.dataset.cmd)));
})();
