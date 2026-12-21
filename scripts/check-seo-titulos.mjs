#!/usr/bin/env node
// SEO-02 de ejemplos.mx. Valida el HTML indexable que se publicará.
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(process.argv[2] || 'dist');
const limit = Number(process.argv[3] || 60);
if (!Number.isInteger(limit) || limit <= 0) throw new Error('El límite del título debe ser un entero positivo.');
const files = [];
function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(file);
    else if (entry.isFile() && /\.(html|xml)$/i.test(entry.name)) files.push(file);
  }
}
walk(root);
const named = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ',
  aacute: 'á', eacute: 'é', iacute: 'í', oacute: 'ó', uacute: 'ú', ntilde: 'ñ', uuml: 'ü',
  iquest: '¿', iexcl: '¡', ndash: '–', mdash: '—', laquo: '«', raquo: '»',
};
function decode(value) {
  return value.replace(/&(#(?:x[\da-f]+|\d+)|[a-z]+);/gi, (all, name) => {
    if (name[0] !== '#') return named[name.toLowerCase()] ?? all;
    const number = name[1]?.toLowerCase() === 'x' ? parseInt(name.slice(2), 16) : Number(name.slice(1));
    return number > 0 && number <= 0x10ffff ? String.fromCodePoint(number) : all;
  });
}
function text(value) {
  return decode(value.replace(/<[^>]+>/g, ' ')).replace(/\s+/gu, ' ').trim();
}
function key(value) {
  return value.toLocaleLowerCase('es').normalize('NFD').replace(/\p{M}/gu, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}
function attr(tag, name) {
  const match = tag.match(new RegExp('\\s' + name + '\\s*=\\s*(?:"([^"]*)"|\'([^\']*)\'|([^\\s>]+))', 'i'));
  return decode(match?.[1] ?? match?.[2] ?? match?.[3] ?? '');
}
function route(value) {
  return value.replace(/\/index\.html$/i, '/').replace(/\.html$/i, '').replace(/\/+$/u, '') || '/';
}
function pathname(value) {
  return route(decodeURI(new URL(value, 'https://local.invalid').pathname));
}
const listed = new Set();
for (const file of files.filter(f => /\.xml$|\.xml\/index\.html$/i.test(f))) {
  const xml = fs.readFileSync(file, 'utf8');
  if (!/<urlset\b/i.test(xml)) continue;
  for (const entry of xml.matchAll(/<url\b[^>]*>([\s\S]*?)<\/url>/gi)) {
    const loc = entry[1].match(/<loc\b[^>]*>([\s\S]*?)<\/loc>/i);
    if (loc) listed.add(pathname(decode(loc[1].trim())));
  }
}
const moved = new Set();
const redirectsFile = path.join(root, '_redirects');
if (fs.existsSync(redirectsFile)) {
  for (const line of fs.readFileSync(redirectsFile, 'utf8').split(/\r?\n/)) {
    const match = line.trim().match(/^(\/[^\s*:]*)\s+(\S+)\s+30[1278]!?\s*(?:#.*)?$/);
    // Una ruta literal con // no representa la portada de otro host.
    if (!match || match[1].startsWith('//')) continue;
    const origen = pathname(match[1]);
    if (origen !== pathname(match[2])) moved.add(origen);
  }
}
const generic = new Set(['bienvenidos','bienvenido','inicio','pagina principal','nuestros servicios',
  'tu stand listo antes de abrir puertas','ver mas','leer mas','descubre mas','mas informacion']);
const vagueSection = new Set(['ver mas','leer mas','descubre mas','mas informacion']);
const errors = [];
const pages = [];
const add = (ruta, message) => errors.push(ruta + ' · ' + message);
for (const file of files) {
  if (!file.endsWith('.html')) continue;
  const relative = '/' + path.relative(root, file).split(path.sep).join('/');
  const ruta = route(relative);
  if (moved.has(ruta) || ruta === '/404' || (listed.size && !listed.has(ruta))) continue;
  const html = fs.readFileSync(file, 'utf8').replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<(script|style|template|noscript|svg)\b[^>]*>[\s\S]*?<\/\1>/gi, '');
  const head = html.match(/<head\b[^>]*>([\s\S]*?)<\/head>/i)?.[1];
  if (!head) continue;
  const metas = head.match(/<meta\b[^>]*>/gi) ?? [];
  if (metas.some(m => /^(robots|googlebot)$/i.test(attr(m, 'name')) && /\b(noindex|none)\b/i.test(attr(m, 'content')))) continue;
  if (metas.some(m => attr(m, 'http-equiv').toLowerCase() === 'refresh')) continue;
  const canonical = (head.match(/<link\b[^>]*>/gi) ?? []).find(tag => /\bcanonical\b/i.test(attr(tag,'rel')));
  if (canonical && pathname(attr(canonical,'href')) !== ruta) continue;
  const titles = [...head.matchAll(/<title\b[^>]*>([\s\S]*?)<\/title>/gi)].map(m => text(m[1]));
  const headings = [...html.matchAll(/(<h1\b[^>]*>)([\s\S]*?)<\/h1>/gi)].map(m =>
    text(m[2]) || attr(m[1], 'aria-label') || (m[2].match(/<img\b[^>]*>/gi) ?? []).map(tag => attr(tag, 'alt')).join(' ').trim());
  const title = titles[0] ?? '';
  const h1 = headings[0] ?? '';
  if (titles.length !== 1 || !title) add(ruta, 'debe haber un solo title con texto');
  if ([...title].length > limit) add(ruta, `title de ${[...title].length} caracteres, máximo ${limit}: ${title}`);
  if (headings.length !== 1 || !h1) add(ruta, 'debe haber un solo H1 con texto');
  const brand = key(attr(metas.find(m => attr(m,'property').toLowerCase() === 'og:site_name') ?? '', 'content'));
  const topic = title.split(/\s+[·–—-]\s+|\|/u).filter(part => key(part) !== brand).join(' ');
  if (title && (!key(topic) || generic.has(key(topic)))) add(ruta, 'el title debe identificar el tema de la página: ' + title);
  if (h1 && (generic.has(key(h1)) || key(h1) === brand)) add(ruta, 'el H1 debe identificar el tema de la página: ' + h1);
  const main = (html.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i)?.[1] ?? '')
    .replace(/<(nav|aside|footer)\b[^>]*>[\s\S]*?<\/\1>/gi, '');
  for (const m of main.matchAll(/<(h[23])\b[^>]*>([\s\S]*?)<\/\1>/gi)) {
    if (vagueSection.has(key(text(m[2])))) add(ruta, m[1] + ' sin tema: ' + text(m[2]));
  }
  pages.push({ ruta, title, h1 });
}
for (const field of ['title','h1']) {
  const seen = new Map();
  for (const page of pages) {
    const normalized = key(page[field]);
    if (!normalized) continue;
    if (!seen.has(normalized)) seen.set(normalized, []);
    seen.get(normalized).push(page.ruta);
  }
  for (const [value, rutas] of seen) {
    if (rutas.length < 2) continue;
    // Todas las páginas de una sola colección paginada pueden compartir su H1.
    const family = r => r.replace(/\/(?:page|pagina)\/[1-9]\d*$/u, '').replace(/^(\/blog)\/[1-9]\d*$/u, '$1') || '/';
    if (field === 'h1' && new Set(rutas.map(family)).size === 1) continue;
    add(rutas.join(', '), field + ' duplicado: ' + value);
  }
}
if (!pages.length) throw new Error('No se encontró HTML indexable en ' + root);
if (errors.length) {
  console.error(errors.slice(0, 100).join('\n'));
  throw new Error(`SEO-02: ${errors.length} incidencias en ${pages.length} páginas indexables`);
}
console.log(`SEO-02: títulos y encabezados comprobados en ${pages.length} páginas indexables.`);
