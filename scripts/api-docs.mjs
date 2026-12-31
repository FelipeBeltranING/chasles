// Builds the API reference of the website from the type declarations in dist/ (run `npm run build`
// first). The English text is each export's doc comment in src/; the Spanish text lives in
// scripts/api-docs.es.json, keyed like "motor.mul" or "glsl#chs_applyPoint".
//
//   node scripts/api-docs.mjs           writes site/docs/api/, site/es/docs/api/ and site/sitemap.xml
//   node scripts/api-docs.mjs --check   fails if the Spanish file misses an export or has extras,
//                                       or if the pages on disk are not the ones it would write
//   node scripts/api-docs.mjs --dump    prints every English description as JSON, by key

import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { contentSecurityPolicy, cspMeta } from './csp.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(join(root, p), 'utf8');

// ─── What gets documented ───────────────────────────────────────────────────────────────────

const MODULES = [
  { id: 'motor', file: 'motor', import: 'chasles' },
  { id: 'rotor', file: 'rotor', import: 'chasles' },
  { id: 'translator', file: 'translator', import: 'chasles' },
  { id: 'point', file: 'point', import: 'chasles' },
  { id: 'line', file: 'line', import: 'chasles' },
  { id: 'plane', file: 'plane', import: 'chasles' },
  { id: 'types', file: 'types', import: 'chasles' },
  { id: 'glsl', file: 'glsl/index', import: 'chasles/glsl', shader: 'glsl' },
  { id: 'wgsl', file: 'wgsl/index', import: 'chasles/wgsl', shader: 'wgsl' },
  { id: 'three', file: 'three/index', import: 'chasles/three' },
  { id: 'tsl', file: 'tsl/index', import: 'chasles/tsl' },
];

const TEXT = {
  en: {
    lang: 'en',
    title: 'API reference',
    description: 'Every function, type and shader function of chasles, generated from the code.',
    lead: 'Every function, type and shader function of chasles, module by module.',
    intro:
      'Generated from the code and its doc comments. Functions take the output first, write into it and return it, like glMatrix: `motor.mul(out, a, b)`.',
    modules: 'Modules',
    onThisPage: 'On this page',
    importLine: 'Import',
    shaderFunctions: 'Shader functions',
    shaderNote:
      'Functions inside the shader code. Paste the string before your own functions; every name starts with `chs_`.',
    guide: 'Guide',
    api: 'API',
    demo: 'Demo',
    home: 'chasles home',
    other: { label: 'Español', lang: 'es' },
    skip: 'Skip to content',
    nav: 'Documentation',
    footer: 'MIT License · Felipe Beltrán',
    blurb: {
      motor: 'Rigid motions in 8 floats: compose, invert, interpolate, screws, apply to anything.',
      rotor: 'Rotations about axes through the origin, in 4 floats.',
      translator: 'Translations, in 3 floats.',
      point: 'Points and directions: build, intersect, project, measure.',
      line: 'Lines through two points or two planes, with distances and angles.',
      plane: 'Planes through points and lines, with signed distances.',
      types: 'The typed arrays every module reads and writes.',
      glsl: 'The motor in GLSL ES 3.00, for WebGL2.',
      wgsl: 'The motor in WGSL, for WebGPU, in f32 and f16.',
      three: 'The three.js adapter: objects, matrices and instancing with 8 floats.',
      tsl: 'The motor in TSL, for the WebGPURenderer of three.js.',
    },
  },
  es: {
    lang: 'es',
    title: 'Referencia de la API',
    description:
      'Todas las funciones, tipos y funciones de shader de chasles, generadas a partir del código.',
    lead: 'Todas las funciones, tipos y funciones de shader de chasles, módulo a módulo.',
    intro:
      'Generada a partir del código y sus comentarios. Las funciones reciben primero la salida, escriben en ella y la devuelven, como glMatrix: `motor.mul(out, a, b)`.',
    modules: 'Módulos',
    onThisPage: 'En esta página',
    importLine: 'Importar',
    shaderFunctions: 'Funciones del shader',
    shaderNote:
      'Funciones dentro del código del shader. Pega el texto antes de tus funciones; todos los nombres empiezan por `chs_`.',
    guide: 'Guía',
    api: 'API',
    demo: 'Demo',
    home: 'Inicio de chasles',
    other: { label: 'English', lang: 'en' },
    skip: 'Saltar al contenido',
    nav: 'Documentación',
    footer: 'Licencia MIT · Felipe Beltrán',
    blurb: {
      motor:
        'Movimientos rígidos en 8 floats: componer, invertir, interpolar, tornillos, aplicarlos a todo.',
      rotor: 'Giros alrededor de ejes por el origen, en 4 floats.',
      translator: 'Traslaciones, en 3 floats.',
      point: 'Puntos y direcciones: construir, cortar, proyectar y medir.',
      line: 'Rectas por dos puntos o dos planos, con distancias y ángulos.',
      plane: 'Planos por puntos y rectas, con distancias con signo.',
      types: 'Los arrays tipados que leen y escriben todos los módulos.',
      glsl: 'El motor en GLSL ES 3.00, para WebGL2.',
      wgsl: 'El motor en WGSL, para WebGPU, en f32 y f16.',
      three: 'El adaptador de three.js: objetos, matrices e instancing con 8 floats.',
      tsl: 'El motor en TSL, para el WebGPURenderer de three.js.',
    },
  },
};

// ─── Reading the declarations ───────────────────────────────────────────────────────────────

const docText = (lines) =>
  lines
    .join('\n')
    .replace(/^\s*\/\*\*\s?/, '')
    .replace(/\s*\*\/\s*$/, '')
    .split('\n')
    .map((l) => l.replace(/^\s*\* ?/, ''))
    .join('\n')
    .trim();

/** Exports of one .d.ts file: [{ name, kind, decl, doc, members }]. */
function parseDeclarations(text) {
  const lines = text.split('\n');
  const entries = [];
  let doc = null;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line.trimStart().startsWith('/**')) {
      const start = i;
      while (!lines[i].includes('*/')) i++;
      doc = docText(lines.slice(start, i + 1));
      continue;
    }
    const m = line.match(/^(export )?(?:declare )?(function|const|type|interface) (\w+)/);
    if (!m) {
      if (line.trim()) doc = null;
      continue;
    }
    const [, exported, kind, name] = m;
    const start = i;
    if (kind === 'interface') {
      while (lines[i] !== '}') i++;
    } else {
      let depth = 0;
      for (;;) {
        for (const ch of lines[i]) {
          if ('{(['.includes(ch)) depth++;
          if ('})]'.includes(ch)) depth--;
        }
        if (depth <= 0 && lines[i].trimEnd().endsWith(';')) break;
        i++;
      }
    }
    const block = lines.slice(start, i + 1);
    if (exported) {
      const entry = { name, kind, doc: doc ?? '', decl: declaration(kind, block) };
      if (kind === 'interface') entry.members = parseMembers(block.slice(1, -1));
      entries.push(entry);
    }
    doc = null;
  }
  return entries;
}

function parseMembers(lines) {
  const members = [];
  let doc = null;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line.trimStart().startsWith('/**')) {
      const start = i;
      while (!lines[i].includes('*/')) i++;
      doc = docText(lines.slice(start, i + 1));
      continue;
    }
    const m = line.match(/^\s*(\w+)(\(|:)/);
    if (m) {
      members.push({ name: m[1], decl: line.trim(), doc: doc ?? '' });
      doc = null;
    }
  }
  return members;
}

/** The declaration as shown on the page: no `export declare`, long string values hidden. */
function declaration(kind, block) {
  let text = block.join('\n').replace(/^export (declare )?/, '');
  if (kind === 'const') text = text.replace(/ = "[\s\S]*";$/, ': string;');
  if (kind === 'interface') text = text.replace(/^(\s+)\/\*\*.*\*\/\n/gm, '');
  return text.replace(/;$/, '');
}

/** Functions inside a shader string: [{ name, decl, doc }] from `// comment` + signature. */
function parseShader(source, language) {
  const signature =
    language === 'glsl'
      ? /^((?:\/\/.*\n)+)((?:vec[34]|mat4|void|float) (chs_\w+)\([^)]*\))\s*\{/gm
      : /^((?:\/\/.*\n)+)(fn (chs_\w+)\([^)]*\)(?: -> \w+)?)\s*\{/gm;
  return [...source.matchAll(signature)].map(([, comment, decl, name]) => ({
    name,
    decl: decl.replace(/\s+/g, ' '),
    doc: comment
      .trim()
      .split('\n')
      .map((l) => l.replace(/^\/\/ ?/, ''))
      .join('\n'),
  }));
}

async function readApi() {
  const api = [];
  for (const mod of MODULES) {
    const entries = parseDeclarations(read(`dist/${mod.file}.d.ts`));
    let shader = [];
    if (mod.shader) {
      const code = await import(pathToFileURL(join(root, `dist/${mod.file}.js`)).href);
      const source = mod.shader === 'glsl' ? code.motorGLSL : code.motorWGSL;
      shader = parseShader(source, mod.shader);
    }
    api.push({ ...mod, entries, shader });
  }
  return api;
}

/** Every description, by key: "motor.mul", "three.MotorInstances.update", "glsl#chs_mul". */
function descriptions(api) {
  const out = {};
  for (const mod of api) {
    for (const e of mod.entries) {
      out[`${mod.id}.${e.name}`] = e.doc;
      for (const m of e.members ?? []) out[`${mod.id}.${e.name}.${m.name}`] = m.doc;
    }
    for (const f of mod.shader) out[`${mod.id}#${f.name}`] = f.doc;
  }
  return out;
}

// ─── Writing HTML ───────────────────────────────────────────────────────────────────────────

const escapeHtml = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** Doc comment to HTML: `code`, paragraphs at blank lines, indented lines kept on their own. */
function prose(text, link) {
  const inline = (s) =>
    escapeHtml(s).replace(/`([^`]+)`/g, (_, code) => {
      const href = link(code);
      return href ? `<a href="${href}"><code>${code}</code></a>` : `<code>${code}</code>`;
    });
  return text
    .split(/\n\s*\n/)
    .filter((p) => p.trim())
    .map((p) => {
      const lines = p.split('\n');
      let html = '';
      for (const l of lines) {
        if (/^\s{2,}/.test(l)) html += `<br />${inline(l.trim())}`;
        else html += (html ? ' ' : '') + inline(l);
      }
      return `<p>${html}</p>`;
    })
    .join('\n');
}

/** Where the site is served. Canonical links, the sitemap and the share cards need full URLs. */
const SITE_URL = 'https://felipebeltraning.github.io/chasles/';

/** The pages written by hand, as English and Spanish paths under SITE_URL. */
const HAND_PAGES = [
  ['', 'es/'],
  ['docs/', 'es/docs/'],
  ['demo/', 'es/demo/'],
  ['chasles-theorem/', 'es/teorema-de-chasles/'],
];

/**
 * Head tags for search engines and link previews: canonical URL, the page in each language,
 * and an Open Graph card. `path` and `other` are paths under SITE_URL.
 */
function seoHead({ lang, path, other, title, description }) {
  const [en, es] = lang === 'es' ? [other, path] : [path, other];
  return `<link rel="canonical" href="${SITE_URL}${path}" />
    <link rel="alternate" hreflang="en" href="${SITE_URL}${en}" />
    <link rel="alternate" hreflang="es" href="${SITE_URL}${es}" />
    <link rel="alternate" hreflang="x-default" href="${SITE_URL}${en}" />
    <meta property="og:type" content="website" />
    <meta property="og:site_name" content="chasles" />
    <meta property="og:locale" content="${lang === 'es' ? 'es_ES' : 'en_US'}" />
    <meta property="og:title" content="${escapeHtml(title)}" />
    <meta property="og:description" content="${escapeHtml(description)}" />
    <meta property="og:url" content="${SITE_URL}${path}" />
    <meta property="og:image" content="${SITE_URL}assets/og.png" />
    <meta property="og:image:width" content="1200" />
    <meta property="og:image:height" content="630" />
    <meta name="twitter:card" content="summary_large_image" />`;
}

/** sitemap.xml: every page, each with its pair in the other language. */
function sitemap(apiIds) {
  const pairs = [
    ...HAND_PAGES,
    ['docs/api/', 'es/docs/api/'],
    ...apiIds.map((id) => [`docs/api/${id}.html`, `es/docs/api/${id}.html`]),
  ];
  const entry = (loc, en, es) => `  <url>
    <loc>${SITE_URL}${loc}</loc>
    <xhtml:link rel="alternate" hreflang="en" href="${SITE_URL}${en}" />
    <xhtml:link rel="alternate" hreflang="es" href="${SITE_URL}${es}" />
  </url>`;
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">
${pairs.flatMap(([en, es]) => [entry(en, en, es), entry(es, en, es)]).join('\n')}
</urlset>
`;
}

const THREAD = `<div class="thread doc-thread" aria-hidden="true"><div class="thread-bars">${'<span></span>'.repeat(40)}</div></div>`;

/** The page frame shared with the hand-written guide (site/docs/index.html). */
function page({ t, depth, title, description, current, otherHref, path, other, sidebar, main }) {
  const up = '../'.repeat(depth);
  const site = t.lang === 'es' ? `${up}../` : up; // where style.css and docs.css live
  return `<!doctype html>
<html lang="${t.lang}">
  <head>
    <meta charset="utf-8" />
    ${cspMeta(contentSecurityPolicy())}
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${escapeHtml(title)} · chasles</title>
    <link rel="icon" href="${site}favicon.svg" type="image/svg+xml" />
    <meta name="description" content="${escapeHtml(description)}" />
    ${seoHead({ lang: t.lang, path, other, title: `${title} · chasles`, description })}
    <link rel="preconnect" href="https://fonts.googleapis.com" />
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
    <link href="https://fonts.googleapis.com/css2?family=Hanken+Grotesk:wght@400;500&display=swap" rel="stylesheet" />
    <link rel="stylesheet" href="${site}style.css" />
    <link rel="stylesheet" href="${site}docs/docs.css" />
  </head>
  <body class="doc">
    <a class="skip" href="#main">${t.skip}</a>
    <header class="doc-header">
      ${THREAD}
      <div class="doc-bar">
        <a class="doc-wordmark" href="${up}" aria-label="${t.home}">chasles</a>
        <nav class="doc-nav" aria-label="${t.nav}">
          <a href="${up}docs/"${current === 'guide' ? ' aria-current="page"' : ''}>${t.guide}</a>
          <a href="${up}docs/api/"${current === 'api' ? ' aria-current="page"' : ''}>${t.api}</a>
          <a href="${up}demo/">${t.demo}</a>
          <a href="https://github.com/FelipeBeltranING/chasles">GitHub</a>
          <a href="${otherHref}" hreflang="${t.other.lang}" lang="${t.other.lang}">${t.other.label}</a>
        </nav>
      </div>
    </header>
    <div class="doc-layout">
      <nav class="doc-side" aria-label="${t.onThisPage}">
${sidebar}
      </nav>
      <main id="main" class="doc-main">
${main}
      </main>
    </div>
    <footer class="doc-footer"><p>${t.footer}</p></footer>
  </body>
</html>
`;
}

function moduleSidebar(api, t, currentId, entries) {
  const list = api
    .map(
      (m) =>
        `          <li><a href="./${m.id}.html"${m.id === currentId ? ' aria-current="page"' : ''}>${m.id}</a></li>`,
    )
    .join('\n');
  let html = `        <p class="doc-side-title">${t.modules}</p>\n        <ul>\n${list}\n        </ul>`;
  if (entries?.length) {
    const items = entries
      .map((e) => `          <li><a href="#${e}"><code>${e}</code></a></li>`)
      .join('\n');
    html += `\n        <div class="doc-side-anchors">\n        <p class="doc-side-title">${t.onThisPage}</p>\n        <ul class="doc-side-entries">\n${items}\n        </ul>\n        </div>`;
  }
  return html;
}

/** The pages of one language: { 'site/docs/api/motor.html': html, … }. */
function apiPages(api, lang, spanish) {
  const t = TEXT[lang];
  const base = lang === 'es' ? 'site/es/docs/api' : 'site/docs/api';
  const otherBase = lang === 'es' ? '../../../docs/api/' : '../../es/docs/api/';
  const [self, twin] =
    lang === 'es' ? ['es/docs/api/', 'docs/api/'] : ['docs/api/', 'es/docs/api/'];
  const files = {};
  const text = (key, english) => (lang === 'es' ? (spanish[key] ?? english) : english);

  // Index
  const rows = api
    .map(
      (m) =>
        `          <li><a href="./${m.id}.html"><code>${m.id}</code></a><span>${escapeHtml(t.blurb[m.id])}</span><span class="doc-import"><code>${m.import}</code></span></li>`,
    )
    .join('\n');
  const indexMain = `        <h1>${t.title}</h1>
        <p class="doc-lead">${escapeHtml(t.lead)}</p>
        <div class="doc-prose">${prose(t.intro, () => null)}</div>
        <ul class="doc-modules">
${rows}
        </ul>`;
  files[`${base}/index.html`] = page({
    t,
    depth: 2,
    title: t.title,
    description: t.description,
    current: 'api',
    otherHref: otherBase,
    path: self,
    other: twin,
    sidebar: moduleSidebar(api, t, null),
    main: indexMain,
  });

  // One page per module
  for (const mod of api) {
    const names = new Set(mod.entries.map((e) => e.name));
    const byModule = new Map(api.map((m) => [m.id, new Set(m.entries.map((e) => e.name))]));
    const link = (code) => {
      const plain = code.replace(/\(.*$/, '');
      if (names.has(plain)) return `#${plain}`;
      const [m, n] = plain.split('.');
      if (n && byModule.get(m)?.has(n)) return `./${m}.html#${n}`;
      return null;
    };
    const sections = mod.entries.map((e) => {
      const members = (e.members ?? [])
        .map(
          (m) => `            <div class="doc-member">
              <pre class="doc-signature"><code>${escapeHtml(m.decl)}</code></pre>
              <div class="doc-prose">${prose(text(`${mod.id}.${e.name}.${m.name}`, m.doc), link)}</div>
            </div>`,
        )
        .join('\n');
      return `        <section class="doc-entry" id="${e.name}">
          <h2><code>${e.name}</code></h2>
          <pre class="doc-signature"><code>${escapeHtml(e.decl)}</code></pre>
          <div class="doc-prose">${prose(text(`${mod.id}.${e.name}`, e.doc), link)}</div>
${members}
        </section>`;
    });
    const shaderSections = mod.shader.map(
      (f) => `        <section class="doc-entry" id="${f.name}">
          <h2><code>${f.name}</code></h2>
          <pre class="doc-signature"><code>${escapeHtml(f.decl)}</code></pre>
          <div class="doc-prose">${prose(text(`${mod.id}#${f.name}`, f.doc), link)}</div>
        </section>`,
    );
    const anchors = [...mod.entries.map((e) => e.name), ...mod.shader.map((f) => f.name)];
    const importCode =
      mod.import === 'chasles'
        ? mod.id === 'types'
          ? `import type { Motor, Point } from 'chasles';`
          : `import { ${mod.id} } from 'chasles';`
        : `import { ${mod.entries.map((e) => e.name).join(', ')} } from '${mod.import}';`;
    const main = `        <h1><code>${mod.id}</code></h1>
        <div class="doc-prose"><p>${escapeHtml(t.blurb[mod.id])}</p></div>
        <pre class="doc-code"><code>${escapeHtml(importCode)}</code></pre>
${sections.join('\n')}${
  shaderSections.length
    ? `\n        <h2 class="doc-group">${t.shaderFunctions}</h2>\n        <div class="doc-prose">${prose(t.shaderNote, () => null)}</div>\n${shaderSections.join('\n')}`
    : ''
}`;
    files[`${base}/${mod.id}.html`] = page({
      t,
      depth: 2,
      title: `${mod.id} · ${t.title}`,
      description: t.blurb[mod.id],
      current: 'api',
      otherHref: `${otherBase}${mod.id}.html`,
      path: `${self}${mod.id}.html`,
      other: `${twin}${mod.id}.html`,
      sidebar: moduleSidebar(api, t, mod.id, anchors),
      main,
    });
  }
  return files;
}

// ─── Main ───────────────────────────────────────────────────────────────────────────────────

const api = await readApi();
const english = descriptions(api);
const spanishPath = 'scripts/api-docs.es.json';

if (process.argv.includes('--dump')) {
  process.stdout.write(`${JSON.stringify(english, null, 2)}\n`);
} else {
  const spanish = JSON.parse(read(spanishPath));
  const files = {
    ...apiPages(api, 'en', spanish),
    ...apiPages(api, 'es', spanish),
    'site/sitemap.xml': sitemap(api.map((m) => m.id)),
  };
  if (process.argv.includes('--check')) {
    const problems = [];
    for (const k of Object.keys(english)) {
      if (english[k] && !spanish[k]) problems.push(`missing in ${spanishPath}: ${k}`);
    }
    for (const k of Object.keys(spanish)) {
      if (!(k in english)) problems.push(`in ${spanishPath} but not in the code: ${k}`);
    }
    const unix = (s) => s.replace(/\r\n/g, '\n');
    for (const [path, html] of Object.entries(files)) {
      const file = join(root, path);
      if (!existsSync(file) || unix(readFileSync(file, 'utf8')) !== html) {
        problems.push(`out of date: ${path}`);
      }
    }
    for (const dir of ['site/docs/api', 'site/es/docs/api']) {
      for (const name of existsSync(join(root, dir)) ? readdirSync(join(root, dir)) : []) {
        if (!(`${dir}/${name}` in files)) problems.push(`not generated any more: ${dir}/${name}`);
      }
    }
    for (const p of problems) console.error(p);
    if (problems.length) {
      console.error('Run `npm run docs:api` and commit the result.');
      process.exit(1);
    }
    console.log(`API docs: ${Object.keys(english).length} entries, up to date in both languages.`);
  } else {
    for (const [path, html] of Object.entries(files)) {
      mkdirSync(dirname(join(root, path)), { recursive: true });
      writeFileSync(join(root, path), html);
    }
    console.log(`API docs written: ${api.length} modules in English and Spanish.`);
  }
}
