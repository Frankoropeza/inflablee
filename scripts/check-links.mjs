#!/usr/bin/env node
// ============================================================================
// scripts/check-links.mjs — gate de enlaces internos del HTML ya compilado.
// ----------------------------------------------------------------------------
// Revisa `dist/`, no el código fuente: así detecta rutas, assets y metas que
// llegan rotos a producción aunque Astro haya terminado de compilar. Mantener
// este control sin dependencias permite correrlo también en cada sitio cliente.
// Audita tres destinos internos, todos resueltos sobre el mismo HTML:
//   · la ruta del enlace (y su fragmento #seccion) existe en dist/;
//   · ningún id se repite dentro de una página (A11Y-05);
//   · toda referencia por id (aria-labelledby, aria-controls, label[for]…)
//     llega a un elemento de esa misma página.
// ============================================================================
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
// Con el adaptador de Cloudflare el sitio servido vive en dist/client (dist/server
// son las funciones). Manda la existencia de dist/client/index.html: un dist/404.html
// suelto no basta para dar dist/ por bueno, porque entonces las páginas reales se
// auditarían como /client/… y ningún fragmento resolvería.
const DIST = fs.existsSync(path.join(ROOT, 'dist', 'client', 'index.html'))
  ? path.join(ROOT, 'dist', 'client') : path.join(ROOT, 'dist');
const CONFIG = path.join(ROOT, 'astro.config.mjs');
const read = (f) => { try { return fs.readFileSync(f, 'utf8'); } catch { return null; } };

const fail = (message) => { console.error(`✗ check-links — ${message}`); process.exit(1); };

if (!fs.existsSync(DIST)) fail('no existe dist/; corre primero astro build.');
if (!fs.existsSync(CONFIG)) fail('no existe astro.config.mjs; no se puede identificar el dominio propio.');

const config = fs.readFileSync(CONFIG, 'utf8');
// El dominio puede venir del entorno con un literal de respaldo:
//   site: process.env.PUBLIC_SITE_URL ?? 'https://gundam.mx'
// Se toma el primer literal http(s) de esa misma línea.
// La config se lee SIN comentarios: un «// NO agregar adapter: SSG» no es
// configuración, y tomarlo por una desactivaba la comprobación de rutas.
const configLimpia = config
  .replace(/\/\*[\s\S]*?\*\//g, ' ')
  .replace(/(^|[^:'"\\])\/\/[^\n]*/g, '$1');
const siteMatch = configLimpia.match(/\bsite\s*:\s*(['"`])(https?:\/\/[^'"`]+)\1/)
  ?? configLimpia.match(/\bsite\s*:[^\n]*?(['"`])(https?:\/\/[^'"`]+)\1/);
// `site: SITE` toma el dominio de una constante o de un archivo aparte. Antes que
// rendirse, se lee el canonical de la portada ya compilada, que dice lo mismo.
const canonicalDeDist = () => {
  for (const f of ['index.html', path.join('404.html')]) {
    const html = read(path.join(DIST, f));
    // El orden de los atributos no importa: se busca la etiqueta y dentro de ella
    // el valor. Antes se exigía rel antes de href, y <link href=… rel=canonical> es
    // igual de válido.
    for (const etiqueta of html?.match(/<(?:link|meta)\b[^>]*>/gi) ?? []) {
      const canonical = /\brel\s*=\s*["']?[^"'>]*\bcanonical\b/i.test(etiqueta);
      const ogUrl = /\b(?:property|name)\s*=\s*["']?og:url\b/i.test(etiqueta);
      if (!canonical && !ogUrl) continue;
      const url = etiqueta.match(/\b(?:href|content)\s*=\s*(?:["'](https?:\/\/[^"']+)["']|(https?:\/\/[^\s"'>]+))/i);
      if (url) return url[1] ?? url[2];
    }
  }
  return null;
};
// `site: SITE` con la constante declarada arriba, en el mismo archivo.
const porConstante = () => {
  const id = configLimpia.match(/\bsite\s*:\s*([A-Za-z_$][\w$]*)\s*[,}]/)?.[1];
  return id ? configLimpia.match(new RegExp(`\\b(?:const|let|var)\\s+${id}\\s*=\\s*['"\`](https?://[^'"\`]+)['"\`]`))?.[1] ?? null : null;
};
const siteUrl = siteMatch?.[2] ?? porConstante() ?? canonicalDeDist();
if (!siteUrl) fail('no se encontró el dominio propio: ni site: en astro.config.mjs ni canonical en dist/.');
let site;
try { site = new URL(siteUrl); } catch { fail(`el dominio propio no es una URL válida: ${siteUrl}`); }

// `output: 'server'` o un adaptador: dist/ ya no contiene todas las rutas. Se mide
// sobre la config sin comentarios (ver arriba) y solo donde puede haber sintaxis:
// «adapter:» en un comentario no convierte el sitio en dinámico.
const dinamico = /\boutput\s*:\s*['"](server|hybrid)['"]/.test(configLimpia)
  || /\badapter\s*:\s*[A-Za-z_$({[]/.test(configLimpia);

const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
  const file = path.join(dir, entry.name);
  return entry.isDirectory() ? walk(file) : entry.isFile() && entry.name.endsWith('.html') ? [file] : [];
});

const redirects = new Set();
const redirectsFile = path.join(ROOT, 'public', '_redirects');
if (fs.existsSync(redirectsFile)) {
  for (const line of fs.readFileSync(redirectsFile, 'utf8').split(/\r?\n/)) {
    const origin = line.trim().split(/\s+/)[0];
    if (origin?.startsWith('/') && !origin.startsWith('//')) redirects.add(origin.split(/[?#]/)[0]);
  }
}

// Astro escapa los atributos al serializar. Decodificarlos antes de comparar una
// URL con un id evita confundir, por ejemplo, «ventas&amp;servicio» con dos textos.
const entities = {
  amp: '&', quot: '"', apos: "'", lt: '<', gt: '>', nbsp: '\u00a0',
  colon: ':', sol: '/', num: '#', period: '.', comma: ',', excl: '!', equals: '=',
  lpar: '(', rpar: ')', lbrack: '[', rbrack: ']', lowbar: '_', hyphen: '\u2010',
  ndash: '\u2013', mdash: '\u2014', hellip: '\u2026', middot: '\u00b7',
  aacute: 'á', eacute: 'é', iacute: 'í', oacute: 'ó', uacute: 'ú', ntilde: 'ñ',
  Aacute: 'Á', Eacute: 'É', Iacute: 'Í', Oacute: 'Ó', Uacute: 'Ú', Ntilde: 'Ñ',
};
const decodeAttr = (s) => s.replace(/&([A-Za-z][A-Za-z0-9]*|#\d+|#x[\da-f]+);/gi, (all, key) => {
  if (key[0] !== '#') return entities[key] ?? entities[key.toLowerCase()] ?? all;
  const n = /^#x/i.test(key) ? parseInt(key.slice(2), 16) : Number(key.slice(1));
  return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : '\ufffd';
});
// El parser HTML conserva el PRIMER atributo repetido e ignora los siguientes:
// `Object.fromEntries` se quedaba con el último y leía al revés que el navegador.
const attrs = (tag) => {
  const fuera = {};
  for (const [, key, double, single, bare] of
    tag.matchAll(/\s+([^\s"'<>/=]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/g)) {
    const nombre = key.toLowerCase();
    if (nombre in fuera) continue;
    fuera[nombre] = decodeAttr(double ?? single ?? bare);
  }
  return fuera;
};
// Las listas de IDREF se separan por espacios ASCII. El NBSP no separa: puede
// formar parte de un id, y partirlo inventaba destinos inexistentes.
const idrefs = (valor) => valor.split(/[ \t\n\f\r]+/).filter(Boolean);

// Atributo → true si su valor es una LISTA de ids separados por espacios.
// «for» de una etiqueta y «list» de un campo apuntan a un solo id, así que un
// valor con espacios en ellos ya es un destino que el navegador no encuentra.
const IDREF = [
  ['aria-labelledby', true], ['aria-describedby', true], ['aria-controls', true],
  ['aria-owns', true], ['aria-flowto', true], ['aria-details', true],
  ['aria-errormessage', true], ['aria-activedescendant', false],
  ['for', false], ['list', false], ['popovertarget', false],
];

const inspect = (file) => {
  const relative = path.relative(DIST, file).split(path.sep).join('/');
  const documentUrl = new URL('/' + relative.replace(/(^|\/)index\.html$/, '$1'), site);
  const ids = new Map();                  // id → cuántas veces lo declara la página
  const links = [];
  const refs = [];
  let base;
  // Conserva la etiqueta que carga un script externo. Su texto y los comentarios
  // pueden contener ejemplos de etiquetas que no existen en el DOM. Si el cierre
  // falta, el navegador trata TODO el resto como texto del elemento: aquí también.
  const html = fs.readFileSync(file, 'utf8').replace(/<!--[\s\S]*?-->/g, '')
    .replace(/(<(script|style|textarea|title)\b(?:[^>"']|"[^"]*"|'[^']*')*>)[\s\S]*?(<\/\2\s*>)/gi, '$1$3')
    .replace(/(<(script|style|textarea|title)\b(?:[^>"']|"[^"]*"|'[^']*')*>)(?![\s\S]*<\/\2\s*>)[\s\S]*$/i, '$1');
  // Pila de <template>: su contenido NO está en el documento… salvo el Shadow DOM
  // declarativo (`shadowrootmode`), que sí se convierte en DOM al parsear.
  const plantillas = [];
  const inerte = () => plantillas.some((esInerte) => esInerte);
  for (const [tag, closing, tagName] of html.matchAll(/<(\/?)([a-z][\w:-]*)\b(?:[^>"']|"[^"]*"|'[^']*')*>/gi)) {
    const name = tagName.toLowerCase();
    const attr = closing ? {} : attrs(tag);
    if (name === 'template') {
      if (closing) plantillas.pop();
      else if (!/\/\s*>$/.test(tag)) plantillas.push(attr.shadowrootmode === undefined);
      continue;
    }
    if (closing) continue;
    if (!inerte()) {
      if (attr.id) ids.set(attr.id, (ids.get(attr.id) ?? 0) + 1);
      // El ancla con name sigue siendo destino de un fragmento, pero no es un id:
      // no cuenta para la unicidad.
      if (name === 'a' && attr.name && !ids.has(attr.name)) ids.set(attr.name, 0);
      if (name === 'base' && attr.href !== undefined && base === undefined) base = attr.href;
      for (const [clave, lista] of IDREF) {
        const valor = attr[clave];
        if (valor === undefined || (clave === 'for' && name !== 'label') ||
            (clave === 'list' && name !== 'input')) continue;
        const destinos = lista ? idrefs(valor) : [valor.trim()].filter(Boolean);
        if (destinos.length) refs.push({ clave, valor, destinos });
      }
      // <use href="#icono"> reutiliza un símbolo de la MISMA página: si el id no
      // está, el dibujo no se pinta y el gate no lo veía.
      if (name === 'use' || name === 'svg:use') {
        const valor = attr.href ?? attr['xlink:href'];
        if (valor?.startsWith('#') && valor.length > 1)
          refs.push({ clave: 'use href', valor, destinos: [valor.slice(1)] });
      }
    }
    for (const key of ['href', 'src']) {
      const value = attr[key];
      if (!value || name === 'base' || name === 'use' || name === 'svg:use') continue;
      // Un enlace dentro de una plantilla inerte no existe para el visitante:
      // marcarlo era un falso positivo.
      if (inerte()) continue;
      // mailto:, tel:, javascript:, data:, blob:… no son rutas del sitio.
      if (/^[a-z][\w+.-]*:/i.test(value) && !/^https?:/i.test(value)) continue;
      const navigation = key === 'href' && (name === 'a' || name === 'area');
      links.push({ value, navigation });
    }
    if (name === 'meta' && /^(og:image|twitter:image)$/i.test(attr.property ?? attr.name ?? '') && attr.content)
      links.push({ value: attr.content, navigation: false });
  }
  return { ids, links, refs, baseUrl: URL.parse(base ?? '', documentUrl) ?? documentUrl };
};

const files = walk(DIST);
const pages = new Map(files.map((file) => [file, inspect(file)]));
const targets = new Map();
const targetOf = (route) => {
  if (!targets.has(route)) {
    const normalized = path.posix.normalize(route).replace(/^\/+/, '');
    const target = path.resolve(DIST, normalized);
    const options = [path.join(target, 'index.html')];
    if (target !== DIST) options.unshift(target, target + '.html');
    targets.set(route, options.find((f) => fs.statSync(f, { throwIfNoEntry: false })?.isFile()));
  }
  return targets.get(route);
};

const broken = new Map();
for (const [file, page] of pages) {
  const bad = new Set();
  for (const { value, navigation } of page.links) {
    const url = URL.parse(value, page.baseUrl);
    if (!url || !/^https?:$/.test(url.protocol) || url.host !== site.host) continue;
    let route;
    try { route = decodeURIComponent(url.pathname); } catch { bad.add(value); continue; }
    if (redirects.has(route)) continue;
    const target = targetOf(route);
    // En un sitio con adaptador (SSR) una RUTA puede existir sin archivo en dist:
    // la pinta el servidor. Un asset, no: una imagen o un og:image que falta en
    // dist falta también en producción, así que esos sí se exigen siempre.
    if (!target) { if (!dinamico || !navigation) bad.add(route); continue; }
    // Un PDF o SVG interpreta sus propios fragmentos. #top y las directivas
    // de texto del navegador funcionan aunque el HTML no declare ese id.
    if (!navigation || !url.hash || !pages.has(target)) continue;
    const raw = url.hash.slice(1).split(':~:')[0];
    // El fragmento también se usa como ESTADO de cliente, no como destino: un
    // filtro («#q=Centro», «#zona=cdmx&tipo=a»), una ruta de hash («#/buscar») o
    // un disparador («#!accion»). Ahí no hay id que buscar y lo lee el script.
    // La salvedad se acota a esas formas: «=» y «&» son válidos dentro de un id,
    // así que «#paso=2» solo se perdona si parece clave=valor.
    if (/^[\w.:-]*=/.test(raw) || raw.startsWith('/') || raw.startsWith('!')) continue;
    let fragment;
    try { fragment = decodeURIComponent(raw); } catch { fragment = raw; }
    if (fragment && fragment.toLowerCase() !== 'top' && !pages.get(target).ids.has(fragment))
      bad.add(value);
  }
  // A11Y-05. Un id repetido invalida el documento y deja a la segunda región sin
  // nombre: aria-labelledby y el fragmento de la URL resuelven siempre al primero.
  for (const [id, veces] of page.ids) if (veces > 1) bad.add(`id duplicado #${id} (${veces} veces)`);
  for (const { clave, valor, destinos } of page.refs)
    for (const destino of destinos)
      if (!page.ids.has(destino)) bad.add(`${clave}="${valor}" sin id de destino en la página`);
  if (bad.size) broken.set(path.relative(DIST, file), [...bad].sort());
}

if (!broken.size) {
  const refs = [...pages.values()].reduce((n, p) => n + p.refs.length, 0);
  console.log(`✓ check-links — ${files.length} páginas HTML: enlaces internos, fragmentos, ids únicos y ${refs} referencia(s) por id en orden.`);
} else {
  const total = [...broken.values()].reduce((sum, routes) => sum + routes.length, 0);
  console.error(`✗ check-links — ${total} destino(s) interno(s) roto(s):`);
  let lines = 1;
  let hidden = 0;
  for (const [page, routes] of broken) {
    if (lines + 1 > 49) { hidden += routes.length; continue; }
    console.error(`  ${page}:`);
    lines++;
    for (const route of routes) {
      if (lines + 1 > 49) { hidden++; continue; }
      console.error(`    ${route}`);
      lines++;
    }
  }
  if (hidden) console.error(`  … y ${hidden} enlace(s) más.`);
  // Con cientos de avisos la lista por página se recorta y esconde el patrón:
  // casi siempre son pocos destinos repetidos en muchas páginas.
  const porDestino = new Map();
  for (const destinos of broken.values())
    for (const d of destinos) porDestino.set(d, (porDestino.get(d) ?? 0) + 1);
  if (porDestino.size > 1) {
    console.error('  Destinos más repetidos:');
    for (const [destino, veces] of [...porDestino].sort((a, b) => b[1] - a[1]).slice(0, 10))
      console.error(`    ${veces}× ${destino}`);
    if (porDestino.size > 10) console.error(`    … ${porDestino.size - 10} destino(s) distinto(s) más.`);
  }
  process.exitCode = 1;
}
