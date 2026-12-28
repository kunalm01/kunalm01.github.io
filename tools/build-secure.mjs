// Builds dist/ from site/: bundled and obfuscated JS, one minified stylesheet, hashed names with
// Subresource Integrity, and page content that is packed instead of being written out as HTML.
// It only reads site/. Run it with:  node tools/build-secure.mjs
//
// This slows down reading and copying. It cannot stop it: the browser has to decode everything.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import * as acorn from 'acorn';
import * as esbuild from 'esbuild';
import { minify } from 'terser';
import { parse as parseHtml, serializeOuter } from 'parse5';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SITE = path.join(ROOT, 'site');
const DIST = path.join(ROOT, 'dist');

// Text in the readable source that points visitors at it. Changed in the built copy only.
const REWORD = [
  { name: 'console source link', find: /[ \t]*The source is plain[^\n]*/g, put: '' },
  { name: 'footer stack sentence', find: /[ \t]*Plain HTML, CSS and JavaScript\./g, put: '' },
  { name: 'terminal sudo reply', find: /Nice try\. You already have read access\./g, put: 'Nice try.' },
];
// The build stops if any of these survive the rewording (for example after the text is edited).
const FORBIDDEN = /github\.com\/kunalm01\/kunalm01\.github\.io|source is (plain|readable|open)|plain html|view[- ]source|read access/i;

// Left as normal property access: these sit inside animation loops.
const HOT = new Set(['length', 'push', 'beginPath', 'closePath', 'moveTo', 'lineTo', 'arc', 'stroke', 'fill',
  'bezierCurveTo', 'quadraticCurveTo', 'fillRect', 'clearRect', 'fillText', 'drawImage', 'globalAlpha',
  'strokeStyle', 'fillStyle', 'lineWidth', 'setLineDash', 'lineDashOffset', 'setTransform', 'save',
  'restore', 'translate', 'rotate', 'scale']);

const fail = (message) => { throw new Error(message); };
const used = new Set();
const warnings = [];

function reword(text) {
  let out = text;
  for (const rule of REWORD) {
    const next = out.replace(rule.find, rule.put);
    if (next !== out) used.add(rule.name);
    out = next;
  }
  if (FORBIDDEN.test(out)) fail('Text still points at the source, add a rule to REWORD: ' + JSON.stringify(out.slice(0, 160)));
  return out;
}

/* ---------- deterministic randomness: the same input gives the same build ---------- */
function randomFrom(label) {
  let state = crypto.createHash('sha256').update(label).digest().readUInt32LE(0) || 1;
  return () => {
    state ^= state << 13; state >>>= 0;
    state ^= state >>> 17;
    state ^= state << 5; state >>>= 0;
    return state;
  };
}
function shuffle(list, random) {
  for (let i = list.length - 1; i > 0; i--) {
    const j = random() % (i + 1);
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

/* ---------- the codec: LZ compression, a keystream, then a private 64-letter alphabet ---------- */
function compress(bytes) {
  const out = [];
  const seen = new Map();
  let flagAt = 0;
  let bit = 8;
  const remember = (i) => {
    if (i + 4 > bytes.length) return;
    const key = bytes.readUInt32LE(i);
    let list = seen.get(key);
    if (!list) seen.set(key, (list = []));
    list.push(i);
    if (list.length > 48) list.shift();
  };
  for (let i = 0; i < bytes.length;) {
    if (bit === 8) { flagAt = out.length; out.push(0); bit = 0; }
    let best = 0;
    let offset = 0;
    if (i + 4 <= bytes.length) {
      for (const at of seen.get(bytes.readUInt32LE(i)) || []) {
        if (i - at > 0xffff) continue;
        let n = 0;
        while (n < 259 && i + n < bytes.length && bytes[at + n] === bytes[i + n]) n++;
        if (n >= best) { best = n; offset = i - at; }
      }
    }
    if (best >= 4) {
      out[flagAt] |= 1 << bit;
      out.push(offset >> 8, offset & 255, best - 4);
      for (let k = 0; k < best; k++) remember(i + k);
      i += best;
    } else {
      out.push(bytes[i]);
      remember(i);
      i += 1;
    }
    bit += 1;
  }
  return out;
}

// Shipped to the browser as written here (terser renames it). Also run below to check every blob.
const UNPACK = `function unpack(blob, letters, key) {
  var index = {}, bytes = [], out = [], held = 0, bits = 0, i, b, flags, from, count;
  for (i = 0; i < 64; i++) index[letters[i]] = i;
  for (i = 0; i < blob.length; i++) {
    held = ((held << 6) | index[blob[i]]) & 16383;
    bits += 6;
    if (bits >= 8) { bits -= 8; bytes.push((held >> bits) & 255); }
  }
  for (i = 0; i < bytes.length; i++) {
    key ^= key << 13; key ^= key >>> 17; key ^= key << 5;
    bytes[i] ^= key & 255;
  }
  for (i = 0; i < bytes.length;) {
    flags = bytes[i++];
    for (b = 0; b < 8 && i < bytes.length; b++) {
      if ((flags >> b) & 1) {
        from = out.length - ((bytes[i] << 8) | bytes[i + 1]);
        for (count = bytes[i + 2] + 4; count > 0; count--) out.push(out[from++]);
        i += 3;
      } else out.push(bytes[i++]);
    }
  }
  return new TextDecoder().decode(new Uint8Array(out));
}`;
const unpack = new Function(UNPACK + '\nreturn unpack;')(); // build-time only, never shipped

function pack(text, label) {
  const random = randomFrom(label);
  const letters = shuffle([...'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+-'], random).join('');
  const key = (random() | 0) || 1;
  const bytes = compress(Buffer.from(text, 'utf8'));
  let state = key;
  for (let i = 0; i < bytes.length; i++) {
    state ^= state << 13; state ^= state >>> 17; state ^= state << 5;
    bytes[i] ^= state & 255;
  }
  let blob = '';
  let held = 0;
  let bits = 0;
  for (const byte of bytes) {
    held = ((held << 8) | byte) & 0xffffff;
    bits += 8;
    while (bits >= 6) { bits -= 6; blob += letters[(held >> bits) & 63]; }
  }
  if (bits) blob += letters[(held << (6 - bits)) & 63];
  if (unpack(blob, letters, key) !== text) fail('Packed data does not round-trip: ' + label);
  return `unpack(${JSON.stringify(blob)}, ${JSON.stringify(letters)}, ${key})`;
}

/* ---------- the string pass: literals and property names go through a shuffled table ---------- */
// Collects edits as [start, end, text]. finishStrings() assigns the final table positions.
function scan(source, table) {
  const tokens = [];
  const tree = acorn.parse(source, { ecmaVersion: 'latest', sourceType: 'script', onToken: tokens });
  const edits = [];
  const ref = (value) => {
    if (!table.has(value)) table.set(value, table.size);
    return table.get(value);
  };
  const lookup = (start, end, value, before = ' ', after = ' ') => edits.push({ start, end, value: ref(value), before, after });
  const raw = (start, end, text) => edits.push({ start, end, text });

  (function walk(node, parent) {
    if (!node || typeof node.type !== 'string') return;
    if (node.type === 'ExpressionStatement' && node.directive) return;

    if (node.type === 'Literal' && typeof node.value === 'string') {
      lookup(node.start, node.end, reword(node.value));
      return;
    }
    if (node.type === 'TemplateLiteral' && parent.type !== 'TaggedTemplateExpression') {
      const parts = node.expressions;
      const quasi = (i) => ref(reword(node.quasis[i].value.cooked));
      if (!parts.length) { lookup(node.start, node.end, reword(node.quasis[0].value.cooked)); return; }
      edits.push({ start: node.start, end: parts[0].start, value: quasi(0), before: ' join$(', after: ', (' });
      for (let i = 1; i < parts.length; i++) edits.push({ start: parts[i - 1].end, end: parts[i].start, value: quasi(i), before: '), ', after: ', (' });
      edits.push({ start: parts[parts.length - 1].end, end: node.end, value: quasi(parts.length), before: '), ', after: ') ' });
      parts.forEach((part) => walk(part, node));
      return;
    }
    if (node.type === 'MemberExpression' && !node.computed && node.property.type === 'Identifier') {
      walk(node.object, node);
      const name = node.property.name;
      const onMath = node.object.type === 'Identifier' && node.object.name === 'Math';
      if (!HOT.has(name) && !onMath) {
        const dot = tokens.find((t) => t.start >= node.object.end && t.start < node.property.start && (t.type.label === '.' || t.type.label === '?.'));
        lookup(dot.start, node.property.end, name, dot.type.label === '?.' ? '?.[' : '[', ']');
      }
      return;
    }
    if (node.type === 'Property' && parent.type === 'ObjectExpression' && !node.computed) {
      const name = node.key.type === 'Identifier' ? node.key.name : typeof node.key.value === 'string' ? node.key.value : null;
      if (name !== null && name !== '__proto__') {
        if (node.shorthand) {
          lookup(node.start, node.start, name, '[', ']: ');
        } else {
          lookup(node.key.start, node.key.end, reword(name), '[', ']');
          walk(node.value, node);
        }
        return;
      }
    }
    // keys in patterns and classes stay as written
    if (/^(Property|MethodDefinition|PropertyDefinition)$/.test(node.type) && !node.computed) { walk(node.value, node); return; }

    for (const key of Object.keys(node)) {
      const child = node[key];
      if (Array.isArray(child)) child.forEach((c) => walk(c, node));
      else if (child && typeof child.type === 'string') walk(child, node);
    }
  })(tree, tree);

  return { source, edits, tree, raw };
}

function finishStrings(scans, table, label) {
  const size = table.size || 1;
  const random = randomFrom(label + ':table');
  const order = shuffle([...Array(table.size).keys()], random);
  const shift = random() % size;
  const list = new Array(table.size);
  for (const [value, id] of table) list[order[id]] = value;
  const code = scans.map(({ source, edits }) => {
    let out = '';
    let last = 0;
    for (const e of edits.sort((a, b) => a.start - b.start || a.end - b.end)) {
      const text = e.text !== undefined ? e.text : e.before + `word$(${(order[e.value] - shift + size) % size})` + e.after;
      out += source.slice(last, e.start) + text;
      last = e.end;
    }
    return out + source.slice(last);
  });
  const header = `${UNPACK}
var words$ = JSON.parse(${pack(JSON.stringify(list), label + ':words')});
function word$(n) { return words$[(n + ${shift}) % ${size}]; }
function join$() { for (var s = '', i = 0; i < arguments.length; i++) s += arguments[i]; return s; }`;
  return { header, code };
}

/* ---------- checks on each source script before it is wrapped ---------- */
function checkScript(name, source) {
  const tree = acorn.parse(source, { ecmaVersion: 'latest', sourceType: 'script' });
  for (const node of tree.body) {
    if (/^(VariableDeclaration|FunctionDeclaration|ClassDeclaration)$/.test(node.type)) {
      fail(`${name} declares a top-level name. Wrap the file in (function () { ... })() so bundling cannot change what it sees.`);
    }
  }
  if (/document\.currentScript/.test(source)) fail(`${name} uses document.currentScript, which a bundle cannot provide.`);
}

async function shrink(source) {
  const result = await minify(source, {
    ecma: 2020,
    compress: { passes: 2 },
    mangle: { toplevel: true },
    format: { comments: false },
    sourceMap: false,
  });
  return result.code;
}

// Rebuilds the body with DOM calls, so no HTML sink and no Trusted Types policy are needed.
const BUILDER = `
var tree = JSON.parse(PAGE);
var box = document.createDocumentFragment();
function build(item, into) {
  if (typeof item === 'string') { into.appendChild(document.createTextNode(item)); return; }
  var tag = tree.tags[item[0]];
  var el = tag[0] ? document.createElementNS('http://www.w3.org/2000/svg', tag[1]) : document.createElement(tag[1]);
  for (var i = 0; i < item[1].length; i += 2) el.setAttribute(tree.names[item[1][i]], item[1][i + 1]);
  for (var j = 2; j < item.length; j++) build(item[j], el);
  into.appendChild(el);
}
tree.body.forEach(function (item) { build(item, box); });
document.body.insertBefore(box, document.body.firstChild);
// Deep links: browsers normally scroll on their own once the content exists. This covers any that do not.
window.addEventListener('load', function () {
  var target = location.hash.length > 1 && document.getElementById(location.hash.slice(1));
  var visit = performance.getEntriesByType('navigation')[0];
  if (target && window.scrollY === 0 && (!visit || visit.type === 'navigate')) target.scrollIntoView();
});
`;

async function bundle(scripts, label, page) {
  const table = new Map();
  const scans = scripts.map(({ name, source }) => { checkScript(name, source); return scan(source, table); });
  const builder = page ? scan(BUILDER, table) : null;
  if (builder) {
    // The PAGE placeholder becomes the unpack call
    const at = builder.source.indexOf('PAGE');
    builder.raw(at, at + 4, pack(page, label + ':page'));
    scans.push(builder);
  }
  const { header, code } = finishStrings(scans, table, label);
  const built = builder ? code.pop() : '';
  const modules = code.map((c) => `function () {\n${c}\n}`).join(',\n');
  const source = `(function () {
${header}
${built}
[${modules}].forEach(function (run) {
  try { run(); } catch (error) { setTimeout(function () { throw error; }); }
});
})();`;
  const out = await shrink(source);
  const comments = [];
  acorn.parse(out, { ecmaVersion: 'latest', onComment: comments });
  if (comments.length) fail('A comment survived minification in ' + label);
  return out;
}

/* ---------- HTML ---------- */
const attr = (node, name) => node.attrs?.find((a) => a.name === name)?.value;
const has = (node, name) => node.attrs?.some((a) => a.name === name);
function* elements(node) {
  for (const child of node.childNodes || []) {
    if (child.tagName) { yield child; yield* elements(child); }
  }
}
const textOf = (node) => (node.nodeName === '#text' ? node.value : (node.childNodes || []).map(textOf).join(''));
const clean = (node) => textOf(node).replace(/\s+/g, ' ').trim();
const escapeHtml = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function checkMarkup(file, doc) {
  for (const el of elements(doc)) {
    if (has(el, 'style')) fail(`${file}: style attributes are blocked by the CSP`);
    if (el.attrs.some((a) => /^on/i.test(a.name))) fail(`${file}: inline event handlers are blocked by the CSP`);
    if (el.tagName === 'style') fail(`${file}: inline <style> is blocked by the CSP`);
    if (el.tagName === 'script' && !has(el, 'src') && attr(el, 'type') !== 'application/ld+json') fail(`${file}: inline script`);
    if (el.attrs.some((a) => a.prefix)) fail(`${file}: namespaced attribute, not handled by the packer`);
  }
}

function packTree(body) {
  const tags = [];
  const names = [];
  const slot = (list, value) => {
    const found = list.findIndex((v) => JSON.stringify(v) === JSON.stringify(value));
    return found >= 0 ? found : list.push(value) - 1;
  };
  function node(n, raw) {
    if (n.nodeName === '#comment') return null;
    if (n.nodeName === '#text') {
      if (!raw && !n.value.trim() && n.value.includes('\n')) return ' ';
      return reword(n.value);
    }
    if (n.tagName === 'script') fail('Scripts belong in <head>');
    const svg = n.namespaceURI === 'http://www.w3.org/2000/svg';
    // "type" and "loading" go first so they apply before anything starts loading
    const first = (a) => (a.name === 'loading' || a.name === 'type' ? 0 : 1);
    const attrs = [...n.attrs].sort((a, b) => first(a) - first(b)).flatMap((a) => [slot(names, a.name), reword(a.value)]);
    const out = [slot(tags, [svg ? 1 : 0, n.tagName]), attrs];
    // <noscript> content never shows when this runs, so only the empty element is kept
    if (n.tagName === 'noscript') return out;
    const kids = n.tagName === 'template' ? n.content.childNodes : n.childNodes;
    for (const child of kids) {
      const item = node(child, raw || n.tagName === 'pre' || n.tagName === 'textarea');
      if (item !== null) out.push(item);
    }
    return out;
  }
  const items = body.childNodes.map((c) => node(c, false)).filter((c) => c !== null);
  return JSON.stringify({ tags, names, body: items });
}

function fallback(doc) {
  const all = [...elements(doc)];
  const need = (found, what) => found || fail('No ' + what + ' found for the no-JavaScript fallback');
  const name = clean(need(all.find((e) => e.tagName === 'h1'), '<h1>'));
  const role = all.find((e) => (attr(e, 'class') || '').split(' ').includes('eyebrow')) || need(all.find((e) => e.tagName === 'title'), 'role');
  const about = all.find((e) => e.tagName === 'meta' && attr(e, 'name') === 'description');
  const resume = need(all.find((e) => e.tagName === 'a' && has(e, 'download')), 'resume link');
  const linkedin = need(all.find((e) => e.tagName === 'a' && /linkedin\.com\/in\//.test(attr(e, 'href') || '')), 'LinkedIn link');
  return `<noscript><main class="wrap contact block"><h1>${escapeHtml(name)}</h1><p class="big">${escapeHtml(clean(role))}</p>`
    + (about ? `<p>${escapeHtml(attr(about, 'content'))}</p>` : '')
    + `<p><a class="btn" href="${escapeHtml(attr(resume, 'href'))}" download>Resume</a> `
    + `<a class="btn btn-ghost" href="${escapeHtml(attr(linkedin, 'href'))}" rel="me noopener noreferrer">LinkedIn</a></p>`
    + '<p>The rest of this site needs JavaScript.</p></main></noscript>';
}

// Only ever removes permissions from the policy in the source page
function tighten(policy, needs) {
  const rules = new Map(policy.split(';').map((r) => r.trim()).filter(Boolean).map((r) => {
    const [name, ...rest] = r.split(/\s+/);
    return [name, rest.join(' ')];
  }));
  if (!needs.fetch && rules.has('connect-src')) rules.set('connect-src', "'none'");
  if (!needs.fonts && rules.has('font-src')) rules.set('font-src', "'none'");
  if (!needs.manifest && rules.has('manifest-src')) rules.set('manifest-src', "'none'");
  if (!needs.data && rules.has('img-src')) rules.set('img-src', rules.get('img-src').replace(/\s*data:/, ''));
  for (const name of ['worker-src', 'frame-src', 'media-src']) if (!rules.has(name)) rules.set(name, "'none'");
  return [...rules].map(([name, value]) => (value ? name + ' ' + value : name)).join('; ');
}

/* ---------- build ---------- */
function listFiles(dir, base = '') {
  return fs.readdirSync(path.join(dir, base), { withFileTypes: true }).flatMap((entry) => {
    const rel = path.posix.join(base, entry.name);
    if (entry.name === '.DS_Store') return [];
    if (entry.isSymbolicLink()) fail('Symlink in site/: ' + rel);
    return entry.isDirectory() ? listFiles(dir, rel) : [rel];
  });
}

async function build() {
  const files = listFiles(SITE);
  const read = (rel) => fs.readFileSync(path.join(SITE, rel), 'utf8');
  const everything = files.filter((f) => /\.(html|js|css)$/.test(f)).map(read).join('\n');
  const needs = {
    fetch: /\bfetch\s*\(|XMLHttpRequest|sendBeacon|WebSocket|EventSource/.test(everything),
    fonts: /@font-face/.test(everything),
    manifest: /rel=["']manifest["']/.test(everything),
    data: /data:image/.test(everything),
  };

  const temp = fs.mkdtempSync(path.join(ROOT, '.dist-building-'));
  const made = new Map();
  const referenced = new Set();
  function emit(content, ext) {
    const name = 'assets/' + crypto.createHash('sha256').update(content).digest('hex').slice(0, 16) + '.' + ext;
    fs.mkdirSync(path.join(temp, 'assets'), { recursive: true });
    fs.writeFileSync(path.join(temp, name), content);
    return { name, integrity: 'sha384-' + crypto.createHash('sha384').update(content).digest('base64') };
  }

  try {
    for (const file of files.filter((f) => f.endsWith('.html'))) {
      const doc = parseHtml(read(file));
      checkMarkup(file, doc);
      const html = doc.childNodes.find((n) => n.tagName === 'html');
      const head = html.childNodes.find((n) => n.tagName === 'head');
      const body = html.childNodes.find((n) => n.tagName === 'body');

      const styles = [];
      const boot = [];
      const app = [];
      const kept = [];
      let prefix = '';
      const local = (ref) => {
        if (/^([a-z]+:)?\/\//i.test(ref)) fail(`${file}: external script or stylesheet ${ref}`);
        if (ref.startsWith('/')) prefix = '/';
        const rel = path.posix.normalize(ref.startsWith('/') ? ref.slice(1) : path.posix.join(path.posix.dirname(file), ref));
        if (!files.includes(rel)) fail(`${file}: missing file ${ref}`);
        referenced.add(rel);
        return rel;
      };
      for (const el of head.childNodes.filter((n) => n.tagName)) {
        if (el.tagName === 'link' && attr(el, 'rel') === 'stylesheet') {
          styles.push(read(local(attr(el, 'href'))));
        } else if (el.tagName === 'script' && has(el, 'src')) {
          if (has(el, 'async') || attr(el, 'type') === 'module') fail(`${file}: async and module scripts are not handled`);
          const rel = local(attr(el, 'src'));
          (has(el, 'defer') ? app : boot).push({ name: rel, source: read(rel) });
        } else {
          const csp = el.tagName === 'meta' && attr(el, 'http-equiv') === 'Content-Security-Policy';
          if (csp) { const a = el.attrs.find((x) => x.name === 'content'); a.value = tighten(a.value, needs); }
          if (el.tagName === 'title') el.childNodes.forEach((t) => { t.value = reword(t.value); });
          kept.push(serializeOuter(el));
        }
      }

      const tags = [];
      if (styles.length) {
        const source = styles.join('\n');
        if (/@import/.test(source)) fail('@import is not handled');
        const css = await esbuild.transform(source, { loader: 'css', minify: true, legalComments: 'none', sourcemap: false, charset: 'utf8' });
        css.warnings.forEach((w) => warnings.push('css: ' + w.text));
        const out = emit(css.code.trim(), 'css');
        tags.push(`<link rel="stylesheet" href="${prefix}${out.name}" integrity="${out.integrity}">`);
      }
      const script = async (list, label, page, defer) => {
        const out = emit(await bundle(list, label, page), 'js');
        made.set(label, out.name);
        tags.push(`<script src="${prefix}${out.name}" integrity="${out.integrity}"${defer ? ' defer' : ''}></script>`);
      };
      if (boot.length) await script(boot, 'boot', null, false);
      // Pages with deferred scripts get their content packed. Others (404) keep their few lines of markup.
      if (app.length) await script(app, file + ':app', packTree(body), true);

      const content = app.length
        ? fallback(doc)
        : body.childNodes.filter((n) => n.nodeName !== '#comment')
          .map((n) => (n.tagName ? serializeOuter(n) : '')).join('').replace(/>\s*\n\s*</g, '> <').replace(/\n\s*/g, '');
      const rootAttrs = html.attrs.map((a) => ` ${a.name}="${escapeHtml(a.value)}"`).join('');
      const page = `<!DOCTYPE html><html${rootAttrs}><head>${kept.join('')}${tags.join('')}</head><body>${content}</body></html>\n`;
      if (FORBIDDEN.test(page)) fail(file + ': output still points at the source');
      fs.mkdirSync(path.dirname(path.join(temp, file)), { recursive: true });
      fs.writeFileSync(path.join(temp, file), page);
    }

    // Everything that is not page code is copied as it is
    for (const file of files) {
      if (/\.(html|js|css)$/.test(file)) {
        if (!file.endsWith('.html') && !referenced.has(file)) warnings.push('not linked from any page, left out: ' + file);
        continue;
      }
      fs.mkdirSync(path.dirname(path.join(temp, file)), { recursive: true });
      fs.copyFileSync(path.join(SITE, file), path.join(temp, file));
    }

    fs.rmSync(DIST, { recursive: true, force: true });
    fs.renameSync(temp, DIST);
  } finally {
    fs.rmSync(temp, { recursive: true, force: true });
  }

  for (const rule of REWORD) if (!used.has(rule.name)) warnings.push(`reword rule matched nothing: ${rule.name}`);
  warnings.forEach((w) => console.warn('warning: ' + w));
  const total = listFiles(DIST).reduce((sum, f) => sum + fs.statSync(path.join(DIST, f)).size, 0);
  console.log(`dist/ built: ${listFiles(DIST).length} files, ${(total / 1024).toFixed(0)} KB`);
}

build().catch((error) => { console.error('build failed: ' + error.message); process.exit(1); });
