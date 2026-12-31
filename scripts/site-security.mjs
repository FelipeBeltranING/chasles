// Endurece las páginas del sitio escritas a mano:
//
// 1. Integridad de los módulos del CDN (SRI). Recorre los módulos que carga cada página: sus
//    import desde 'chasles', 'three'…, resueltos con el importmap de la página, y los import de
//    esos módulos, hasta el final. Descarga cada uno de jsDelivr y escribe su hash sha384 en la
//    clave "integrity" del importmap: si alguien cambia el archivo en el CDN, el navegador se
//    niega a ejecutarlo. Las versiones están fijadas (chasles@0.1.3, three@0.187.0), así que los
//    hashes solo cambian al subir de versión: entonces hay que volver a ejecutar este script.
// 2. Política de seguridad de contenido (CSP) en un <meta>, con el hash de cada script en línea
//    (ver scripts/csp.mjs).
//
//   node scripts/site-security.mjs          descarga los módulos y reescribe las páginas
//   node scripts/site-security.mjs --check  sin red: comprueba que la CSP de cada página
//                                           coincide con sus scripts y que cada módulo del CDN
//                                           que importa directamente tiene su hash

import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { contentSecurityPolicy, cspMeta } from './csp.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const PAGES = [
  'site/index.html',
  'site/es/index.html',
  'site/docs/index.html',
  'site/es/docs/index.html',
  'site/demo/index.html',
  'site/es/demo/index.html',
  'site/chasles-theorem/index.html',
  'site/es/teorema-de-chasles/index.html',
];
const CDN = 'https://cdn.jsdelivr.net/';

const INLINE_SCRIPT = /<script(?![^>]*\ssrc=)([^>]*)>([\s\S]*?)<\/script>/g;
const IMPORT_MAP = /(<script type="importmap">)([\s\S]*?)(<\/script>)/;
const MODULE_SCRIPT = /<script type="module" src="([^"]+)"><\/script>/g;
const CSP_META = /\n\s*<meta http-equiv="Content-Security-Policy"[^>]*\/>/;
// import … from '…', export … from '…', import '…' (sin import() dinámico: la demo no lo usa).
const IMPORTS = /(?:^|[;\s])(?:import|export)\s*(?:[\w*{}\s,$]+?\s*from\s*)?['"]([^'"]+)['"]/g;

const sha = (algorithm, data) =>
  `${algorithm}-${createHash(algorithm).update(data).digest('base64')}`;

/** Resuelve un especificador con el importmap, como el navegador. */
function resolve(specifier, base, imports) {
  if (specifier.startsWith('./') || specifier.startsWith('../') || specifier.startsWith('/')) {
    return new URL(specifier, base).href;
  }
  if (imports[specifier]) return imports[specifier];
  const prefix = Object.keys(imports)
    .filter((k) => k.endsWith('/') && specifier.startsWith(k))
    .sort((a, b) => b.length - a.length)[0];
  if (prefix) return imports[prefix] + specifier.slice(prefix.length);
  throw new Error(`no se puede resolver '${specifier}' desde ${base}`);
}

const specifiers = (code) => [...code.matchAll(IMPORTS)].map((m) => m[1]);

/** Los módulos del CDN que carga la página, con el hash de cada uno. */
async function cdnIntegrity(page, html, imports) {
  const pageUrl = `file:///${join(root, page).replaceAll('\\', '/')}`;
  const pending = [...html.matchAll(MODULE_SCRIPT)].map((m) => new URL(m[1], pageUrl).href);
  const seen = new Set();
  const integrity = {};
  while (pending.length) {
    const url = pending.pop();
    if (seen.has(url)) continue;
    seen.add(url);
    let code;
    if (url.startsWith('file:')) {
      code = readFileSync(fileURLToPath(url), 'utf8');
    } else {
      const response = await fetch(url);
      if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
      const bytes = Buffer.from(await response.arrayBuffer());
      integrity[url] = sha('sha384', bytes);
      code = bytes.toString('utf8');
    }
    for (const s of specifiers(code)) pending.push(resolve(s, url, imports));
  }
  for (const url of Object.keys(integrity)) {
    if (!url.startsWith(CDN)) throw new Error(`módulo fuera de jsDelivr: ${url}`);
  }
  return Object.fromEntries(Object.entries(integrity).sort(([a], [b]) => a.localeCompare(b)));
}

/** El importmap con su clave "integrity", sangrado como en las páginas. */
function importMapText(imports, integrity) {
  const json = JSON.stringify({ imports, integrity }, null, 2);
  return `\n${json
    .split('\n')
    .map((l) => `      ${l}`)
    .join('\n')}\n    `;
}

/** La página con su <meta> de CSP puesto o actualizado, según sus scripts actuales. */
function withPolicy(html) {
  const inline = [...html.matchAll(INLINE_SCRIPT)].map((m) => sha('sha256', m[2]));
  const modules = MODULE_SCRIPT.test(html);
  MODULE_SCRIPT.lastIndex = 0;
  const meta = cspMeta(contentSecurityPolicy({ modules, scriptHashes: inline }));
  const withoutOld = html.replace(CSP_META, '');
  return withoutOld.replace(/(<meta charset="utf-8" \/>)/, `$1\n    ${meta}`);
}

const check = process.argv.includes('--check');
const problems = [];
for (const page of PAGES) {
  const file = join(root, page);
  const html = readFileSync(file, 'utf8').replace(/\r\n/g, '\n');
  const map = html.match(IMPORT_MAP);
  let next = html;
  if (map) {
    const { imports, integrity: old = {} } = JSON.parse(map[2]);
    if (check) {
      for (const url of Object.values(imports)) {
        if (!url.endsWith('/') && !old[url]) problems.push(`${page}: falta el hash de ${url}`);
      }
    } else {
      const integrity = await cdnIntegrity(page, html, imports);
      next = html.replace(
        IMPORT_MAP,
        (_, open, _body, close) => open + importMapText(imports, integrity) + close,
      );
      console.log(`${page}: ${Object.keys(integrity).length} módulos del CDN con hash`);
    }
  }
  next = withPolicy(next);
  if (check) {
    if (next !== html) problems.push(`${page}: la CSP no coincide con sus scripts en línea`);
  } else {
    writeFileSync(file, next);
  }
}
if (check) {
  for (const p of problems) console.error(p);
  if (problems.length) {
    console.error('Ejecuta `node scripts/site-security.mjs` y haz commit del resultado.');
    process.exit(1);
  }
  console.log(`Sitio: CSP e integridad al día en ${PAGES.length} páginas.`);
}
