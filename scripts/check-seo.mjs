#!/usr/bin/env node
// ============================================================================
// scripts/check-seo.mjs — gate de SEO técnico sobre el HTML ya compilado.
// ----------------------------------------------------------------------------
// Revisa `dist/` (lo que de verdad se publica) y falla el build si encuentra:
//   seo-title      title ausente o duplicado entre páginas indexables
//   seo-desc       meta description ausente o duplicada entre páginas indexables
//   seo-h1         H1 ausente, múltiple, vacío o duplicado entre intenciones distintas
//   seo-tema       título o encabezado editorial reducido a marca, llamada o lema genérico
// Avisa cuando el title y el H1 no comparten términos temáticos: el editor
// decide si una variante o un sinónimo expresa correctamente la misma intención.
//   seo-canonical  canonical ausente, relativo, de otro host o que no apunta a sí
//                  misma en una página indexable
//   seo-sitemap    URL del sitemap que no existe, es noindex o canonicaliza a otra
//   seo-huerfana   página del sitemap sin ningún enlace interno entrante
//   seo-img        <img> sin alt o sin width/height (CLS)
//   seo-jsonld     JSON-LD que no parsea o con @id referenciado que no existe
// Avisos (no fallan): página indexable fuera del sitemap.
//
// Lo que NO sabe juzgar: si el título responde a lo que busca el comprador, si el
// H1 promete lo que la página entrega o si la imagen muestra el producto. Eso es
// revisión humana (ver ejemplos.mx/seo).
//
// Uso:
//   node scripts/check-seo.mjs                       # gate (postbuild)
//   node scripts/check-seo.mjs --snapshot seo/titulos-2026-11-27.tsv
//        → además guarda url·title·description·h1·canonical·robots: es el
//          «registro de títulos anteriores» de un experimento de títulos.
// Sin dependencias: corre igual en cada sitio cliente (lo propaga sync-core).
// ============================================================================
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const DIST = path.join(ROOT, 'dist');
const args = process.argv.slice(2);
const snapshotIdx = args.indexOf('--snapshot');
const SNAPSHOT = snapshotIdx >= 0 ? args[snapshotIdx + 1] : null;

const die = (m) => { console.error(`✗ check-seo — ${m}`); process.exit(1); };
if (!fs.existsSync(DIST)) die('no existe dist/; corre primero astro build.');

const config = fs.readFileSync(path.join(ROOT, 'astro.config.mjs'), 'utf8');
const siteMatch = config.match(/\bsite\s*:\s*(['"`])([^'"`]+)\1/);
const siteFromSiteTs = !siteMatch && fs.existsSync(path.join(ROOT, 'src/config/site.ts'))
  ? fs.readFileSync(path.join(ROOT, 'src/config/site.ts'), 'utf8')
      .match(/\b(?:SITE_URL\s*=|url\s*:)\s*(['"`])(https?:\/\/[^'"`]+)\1/)?.[2]
  : null;
const siteFromSitemap = !siteMatch && !siteFromSiteTs && fs.existsSync(path.join(DIST, 'sitemap-0.xml'))
  ? fs.readFileSync(path.join(DIST, 'sitemap-0.xml'), 'utf8').match(/<loc>(https?:\/\/[^</]+)/)?.[1]
  : null;
const siteUrl = siteMatch?.[2] || siteFromSiteTs || siteFromSitemap;
if (!siteUrl) die('no se encontró site: en astro.config.mjs ni url en src/config/site.ts.');
const SITE = new URL(siteUrl);

// ── utilidades ──────────────────────────────────────────────────────────────
const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
  const f = path.join(dir, e.name);
  return e.isDirectory() ? walk(f) : e.isFile() && e.name.endsWith('.html') ? [f] : [];
});
const decode = (s) => s
  .replace(/&quot;/g, '"').replace(/&#39;|&#x27;/g, "'").replace(/&lt;/g, '<')
  .replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ').replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n))
  .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16))).replace(/&amp;/g, '&');
const attrs = (tag) => Object.fromEntries([...tag.matchAll(/\b([\w:-]+)(?:\s*=\s*(["'])(.*?)\2)?/gs)]
  .slice(1).map(([, k, , v]) => [k.toLowerCase(), v === undefined ? '' : decode(v)]));
// Etiqueta con atributos entre comillas: un `>` dentro de content="…" no la cierra.
const TAG = (name) => new RegExp(`<${name}\\b(?:[^>"']|"[^"]*"|'[^']*')*>`, 'gi');
const text = (html) => decode(html.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();

// Titulares SEO (independiente de la estrategia descriptiva o de tres módulos).
const clave = (value) => value.toLocaleLowerCase('es').normalize('NFD')
  .replace(/\p{M}+/gu, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const conectores = new Set('a al con cual cuales de del desde donde el en es la las lo los o para por que se sin su sus tu tus un una unas unos y'.split(' '));
const terminos = (value) => clave(value).split(' ').filter((word) => word && !conectores.has(word));
// Coincidencias completas: «Más información sobre los envíos» conserva su tema.
const etiquetasVagas = new Set(['bienvenido', 'bienvenidos', 'inicio', 'pagina principal', 'nuestros servicios']);
const llamadasSinTema = new Set(['ver mas', 'leer mas', 'mas informacion', 'descubre mas', 'elige lo que necesitas']);
const lemasSinTema = new Set(['tu stand listo antes de abrir puertas']);
const mismaPalabra = (a, b) => a === b || a + 's' === b || b + 's' === a || a + 'es' === b || b + 'es' === a;
const headingText = (html, open) => text(html) || attrs(open)['aria-label']?.trim()
  || [...html.matchAll(TAG('img'))].map((m) => attrs(m[0]).alt ?? '').join(' ').trim();
const sinMarca = (title, brand) => title.split(/\s+[·–—-]\s+|\|/u).filter((part) => clave(part) !== clave(brand)).join(' ');
// Una misma colección paginada puede compartir el H1 entre sus páginas. El
// <title> sigue siendo único, también para las páginas 2..N.
const familia = (ruta) => ruta.replace(/\/(?:page|pagina)\/[1-9]\d*$/, '') || '/';

/** dist/a/b.html → /a/b ; dist/index.html → / */
const fileToPath = (file) => {
  let rel = '/' + path.relative(DIST, file).split(path.sep).join('/');
  rel = rel.replace(/\.html$/, '');
  if (rel.endsWith('/index')) rel = rel.slice(0, -'/index'.length) || '/';
  return rel || '/';
};
/** href → ruta normalizada propia, o null si es externa. */
const normalize = (href, from) => {
  if (!href || /^(mailto:|tel:|javascript:|data:|#)/i.test(href)) return null;
  let u;
  try { u = new URL(href, SITE.origin + from); } catch { return null; }
  if (u.host !== SITE.host) return null;
  let p = decodeURIComponent(u.pathname).replace(/\.html$/, '');
  if (p.length > 1) p = p.replace(/\/+$/, '');
  return p || '/';
};

// ── 1) leer páginas ─────────────────────────────────────────────────────────
const pages = [];
for (const file of walk(DIST)) {
  const name = path.basename(file);
  if (/^(google.*|yandex_.*|BingSiteAuth.*)\.html$/i.test(name)) continue;
  const html = fs.readFileSync(file, 'utf8');
  if (/<meta\b[^>]*http-equiv\s*=\s*(["'])refresh\1/i.test(html)) continue; // redirección
  const p = fileToPath(file);
  const head = html.split(/<\/head>/i)[0] ?? '';
  const metaTags = [...head.matchAll(TAG('meta'))].map((m) => attrs(m[0]));
  const linkTags = [...head.matchAll(TAG('link'))].map((m) => attrs(m[0]));
  const robots = metaTags.find((a) => a.name?.toLowerCase() === 'robots')?.content ?? '';
  const body = html.slice(head.length);
  const main = (body.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i)?.[1] ?? '')
    .replace(/<(nav|footer)\b[^>]*>[\s\S]*?<\/\1>/gi, '');
  pages.push({
    file: path.relative(ROOT, file),
    path: p,
    is404: p === '/404',
    title: text(head.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? ''),
    brand: metaTags.find((a) => a.property?.toLowerCase() === 'og:site_name')?.content ?? '',
    description: (metaTags.find((a) => a.name?.toLowerCase() === 'description')?.content ?? '').trim(),
    robots,
    noindex: /noindex/i.test(robots),
    canonical: linkTags.find((a) => a.rel?.toLowerCase() === 'canonical')?.href ?? '',
    h1: [...body.matchAll(/(<h1\b[^>]*>)([\s\S]*?)<\/h1>/gi)].map((m) => headingText(m[2], m[1])),
    headings: [...main.matchAll(/(<(h[2-6])\b[^>]*>)([\s\S]*?)<\/\2>/gi)]
      .map((m) => ({ tag: m[2], value: headingText(m[3], m[1]) })),
    imgs: [...body.matchAll(TAG('img'))].map((m) => attrs(m[0])),
    links: [...body.matchAll(TAG('a'))].map((m) => attrs(m[0]).href).filter(Boolean),
    jsonld: [...html.matchAll(/<script\b[^>]*type\s*=\s*(["'])application\/ld\+json\1[^>]*>([\s\S]*?)<\/script>/gi)].map((m) => m[2]),
  });
}
const byPath = new Map(pages.map((pg) => [pg.path, pg]));
const conBarra = /\btrailingSlash\s*:\s*['"`]always['"`]/.test(config);
const selfUrl = (p) => SITE.origin + (p === '/' ? '/' : conBarra ? `${p}/` : p);

// ── 2) sitemap ──────────────────────────────────────────────────────────────
const sitemapUrls = new Set();
for (const f of fs.readdirSync(DIST).filter((n) => /^sitemap.*\.xml$/.test(n))) {
  const xml = fs.readFileSync(path.join(DIST, f), 'utf8');
  if (/<sitemapindex/i.test(xml)) continue;
  for (const m of xml.matchAll(/<loc>([^<]+)<\/loc>/g)) sitemapUrls.add(decode(m[1]).trim());
}

// ── 3) reglas ───────────────────────────────────────────────────────────────
const errors = [];
const warnings = [];
const err = (code, pg, msg) => errors.push(`${code.padEnd(14)} ${pg?.path ?? '-'}  ${msg}`);

// /guia/capturas/*: escenarios internos de captura de módulos (noindex, fuera del
// sitemap; el generador los borra). Montan UN componente: las reglas de página
// (H1, title único, enlaces entrantes) no aplican.
for (let i = pages.length - 1; i >= 0; i--) if (pages[i].path.startsWith('/guia/capturas')) pages.splice(i, 1);
const indexable = pages.filter((pg) => !pg.noindex && !pg.is404);

// title / description: presencia y unicidad entre indexables
for (const pg of pages) {
  if (!pg.title) err('seo-title', pg, 'sin <title>');
  if (!pg.description && !pg.is404) err('seo-desc', pg, 'sin meta description');
}
for (const [field, code] of [['title', 'seo-title'], ['description', 'seo-desc'], ['h1', 'seo-h1']]) {
  const seen = new Map();
  for (const pg of indexable) {
    const k = field === 'h1' ? clave(pg.h1[0] ?? '')
      : field === 'title' ? clave(sinMarca(pg.title, pg.brand)) : pg.description.toLowerCase();
    if (!k) continue;
    if (!seen.has(k)) seen.set(k, []);
    seen.get(k).push(pg.path);
  }
  for (const [value, list] of seen) {
    if (field === 'h1' && new Set(list.map(familia)).size === 1) continue;
    if (list.length > 1) err(code, null, `duplicado en ${list.length} páginas (${list.join(', ')}): «${value.slice(0, 70)}»`);
  }
}

// SEO editorial. Un sinónimo o una consulta long tail pueden cambiar todas las
// palabras del H1: la semejanza léxica orienta la revisión, nunca condiciona el formato.
for (const pg of indexable) {
  if (pg.title.length > 60) err('seo-title', pg, `título publicado de ${pg.title.length} caracteres, máximo editorial 60`);
  if (pg.description.length > 160) err('seo-desc', pg, `descripción publicada de ${pg.description.length} caracteres, máximo editorial 160`);
  if (pg.description && pg.description.length < 140) warnings.push(`seo-desc ${pg.path}: descripción de ${pg.description.length} caracteres, revisa el objetivo editorial de 140–160`);
  const title = sinMarca(pg.title, pg.brand);
  const h1 = pg.h1[0] ?? '';
  const brandWords = new Set(terminos(pg.brand));
  const tematicos = (value) => terminos(value).filter((word) => !brandWords.has(word));
  for (const [tag, value] of [['title', title], ['h1', h1]]) {
    const etiqueta = clave(value);
    const words = tematicos(value);
    if (!words.length || llamadasSinTema.has(etiqueta) || lemasSinTema.has(etiqueta)
        || etiquetasVagas.has(etiqueta) || etiquetasVagas.has(words.join(' '))) {
      err('seo-tema', pg, `<${tag}> sin tema específico: «${value}»`);
    }
  }
  const titleWords = tematicos(title);
  if (title && h1 && !tematicos(h1).some((w) => titleWords.some((t) => mismaPalabra(t, w)))) {
    warnings.push(`${pg.path}: revisar si title y H1 identifican la misma búsqueda (pueden ser sinónimos)`);
  }
  for (const { tag, value } of pg.headings) {
    const etiqueta = clave(value);
    if (!value || llamadasSinTema.has(etiqueta)) {
      err('seo-tema', pg, `<${tag}> sin tema específico en el contenido: «${value}»`);
    }
  }
}

for (const pg of pages) {
  // H1 único
  if (pg.h1.length === 0) err('seo-h1', pg, 'sin H1');
  else if (pg.h1.length > 1) err('seo-h1', pg, `${pg.h1.length} H1: ${pg.h1.map((h) => `«${h.slice(0, 40)}»`).join(' ')}`);

  // canonical
  if (!pg.is404) {
    if (!pg.canonical) err('seo-canonical', pg, 'sin <link rel="canonical">');
    else {
      let cu = null;
      try { cu = new URL(pg.canonical); } catch { /* relativo */ }
      if (!cu || !/^https?:$/.test(cu.protocol)) err('seo-canonical', pg, `canonical no absoluto: ${pg.canonical}`);
      else if (cu.host !== SITE.host) err('seo-canonical', pg, `canonical a otro host: ${pg.canonical}`);
      else if (!pg.noindex && pg.canonical !== selfUrl(pg.path)) {
        err('seo-canonical', pg, `página indexable con canonical a ${pg.canonical} (esperado ${selfUrl(pg.path)})`);
      }
    }
  }

  // imágenes: alt presente (puede ser "" si es decorativa) y dimensiones (CLS)
  for (const img of pg.imgs) {
    const src = (img.src ?? '').slice(0, 80);
    if (!('alt' in img)) err('seo-img', pg, `<img> sin atributo alt: ${src}`);
    if (!img.width || !img.height) err('seo-img', pg, `<img> sin width/height (salto de maqueta): ${src}`);
  }

  // JSON-LD: parsea y sus referencias @id existen en la misma página
  const defined = new Set();
  const refs = [];
  const visit = (node, isRoot) => {
    if (Array.isArray(node)) return node.forEach((n) => visit(n, isRoot));
    if (!node || typeof node !== 'object') return;
    const keys = Object.keys(node);
    if (typeof node['@id'] === 'string') {
      if (keys.length === 1 && !isRoot) refs.push(node['@id']);
      else defined.add(node['@id']);
    }
    for (const k of keys) if (k !== '@id') visit(node[k], k === '@graph');
  };
  const requiereGrafo = !pg.noindex && !pg.is404;
  if (requiereGrafo && pg.jsonld.length !== 1) {
    err('seo-jsonld', pg, `se esperaba un solo bloque JSON-LD, se encontraron ${pg.jsonld.length}`);
  }
  for (const raw of pg.jsonld) {
    try {
      const data = JSON.parse(raw);
      if (requiereGrafo && (!Array.isArray(data?.['@graph']) || !data['@graph'].length)) {
        err('seo-jsonld', pg, 'falta el @graph con los datos de esta página');
      }
      visit(data, true);
    }
    catch (e) { err('seo-jsonld', pg, `JSON-LD inválido: ${e.message}`); }
  }
  for (const ref of new Set(refs)) {
    // Solo se exige resolver las referencias propias (#fragmento del sitio).
    if (ref.startsWith(SITE.origin) && ref.includes('#') && !defined.has(ref)) {
      err('seo-jsonld', pg, `@id referenciado sin nodo: ${ref}`);
    }
  }
}

// sitemap ↔ páginas
for (const url of sitemapUrls) {
  let p;
  try { p = normalize(url, '/'); } catch { p = null; }
  const pg = p ? byPath.get(p) : null;
  if (!pg) { err('seo-sitemap', null, `en el sitemap pero no existe en dist/: ${url}`); continue; }
  if (pg.noindex) err('seo-sitemap', pg, `noindex (${pg.robots}) pero está en el sitemap`);
  if (pg.canonical && pg.canonical !== url) err('seo-sitemap', pg, `sitemap lista ${url} pero su canonical es ${pg.canonical}`);
}
for (const pg of indexable) {
  if (sitemapUrls.size && !sitemapUrls.has(selfUrl(pg.path))) warnings.push(`fuera del sitemap: ${pg.path}`);
}

// huérfanas: páginas del sitemap sin enlace entrante desde OTRA página
const inbound = new Map();
for (const pg of pages) {
  for (const href of pg.links) {
    const to = normalize(href, pg.path);
    if (!to || to === pg.path) continue;
    if (!inbound.has(to)) inbound.set(to, new Set());
    inbound.get(to).add(pg.path);
  }
}
for (const url of sitemapUrls) {
  const p = normalize(url, '/');
  if (p && p !== '/' && byPath.has(p) && !inbound.get(p)?.size) err('seo-huerfana', byPath.get(p), 'ninguna página la enlaza');
}

// ── 3b) módulos de título repetidos entre páginas (canibalización) ─────────
// La regla de los tres módulos arma el <title> con «M1 | M2 | M3», donde cada
// módulo es una búsqueda distinta que esa página responde. Cuando dos páginas
// indexables comparten un módulo, las dos compiten por la misma consulta y
// Google elige una: el hub se come a la ficha o al revés. Pasa solo al escribir
// las tripletas de una sección (el M2 del índice suele ser el M1 de una ficha),
// y no lo ve ningún otro gate: los títulos completos siguen siendo únicos.
// Es un aviso, no un error: en hub-and-spoke cierto solape es deliberado. Lo que
// no debe pasar es que nadie lo haya mirado.
{
  const clave = (m) => m.trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const porModulo = new Map();
  for (const pg of indexable) {
    const mods = String(pg.title ?? '').split('|').map((m) => m.trim()).filter(Boolean);
    if (mods.length < 2) continue; // título descriptivo: no participa de la estrategia
    for (const m of new Set(mods.map(clave)))
      (porModulo.get(m) ?? porModulo.set(m, []).get(m)).push(pg.path);
  }
  for (const [mod, paths] of [...porModulo].sort())
    if (paths.length > 1) warnings.push(`modulo de title repetido «${mod}» en ${paths.sort().join(', ')}`);
}

// ── 4) snapshot opcional (registro de experimento de títulos) ───────────────
if (SNAPSHOT) {
  const out = path.resolve(ROOT, SNAPSHOT);
  fs.mkdirSync(path.dirname(out), { recursive: true });
  const clean = (s) => String(s ?? '').replace(/[\t\r\n]+/g, ' ');
  const rows = [['url', 'title', 'description', 'h1', 'canonical', 'robots'].join('\t')];
  for (const pg of [...pages].sort((a, b) => a.path.localeCompare(b.path))) {
    rows.push([selfUrl(pg.path), pg.title, pg.description, pg.h1.join(' / '), pg.canonical, pg.robots].map(clean).join('\t'));
  }
  fs.writeFileSync(out, rows.join('\n') + '\n');
  console.log(`check-seo: snapshot de ${pages.length} páginas en ${path.relative(ROOT, out)}`);
}

// ── 5) informe ──────────────────────────────────────────────────────────────
for (const w of warnings.slice(0, 15)) console.warn(`  aviso  ${w}`);
if (warnings.length > 15) console.warn(`  aviso  … y ${warnings.length - 15} aviso(s) más`);
if (errors.length) {
  console.error(`✗ check-seo — ${errors.length} problema(s) en ${pages.length} páginas:`);
  for (const e of errors.slice(0, 80)) console.error(`  ${e}`);
  if (errors.length > 80) console.error(`  … y ${errors.length - 80} más`);
  // `process.exit` corta la escritura pendiente cuando la salida va a una
  // tubería: el informe sale recortado y el sitio parece tener menos defectos.
  process.exitCode = 1;
} else {
  console.log(`✓ check-seo — ${pages.length} páginas, ${sitemapUrls.size} URLs en el sitemap: títulos, H1, canonical, sitemap, imágenes, JSON-LD y enlazado interno en orden.`);
}
