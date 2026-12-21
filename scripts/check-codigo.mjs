#!/usr/bin/env node
// ============================================================================
// scripts/check-codigo.mjs — Gate de calidad del CÓDIGO servido (reglas COD-*).
// ----------------------------------------------------------------------------
// Recorre dist/ (después de astro build) y falla si:
//   • COD-01  una página tiene más de una <img loading="eager">, o una eager sin
//             fetchpriority="high" (compiten con el LCP; el resto va lazy).
//   • COD-09  un control con aria-expanded no declara aria-controls o apunta a
//             un id que no existe en la página (disclosure sin vínculo).
//   • COD-04  una URL del sitemap no lleva <lastmod> (solo con historial git
//             completo: sin .git o en un clon superficial se omite este punto).
//   • COD-05  una página trae un <script> ejecutable inline (sin src): la CSP
//             exige script-src 'self' sin 'unsafe-inline'. JSON-LD sí se permite.
//   • COD-10  una página supera el presupuesto de su perfil (portada, índice,
//             ficha): HTML, CSS y JS que carga, medidos comprimidos con gzip.
//             Presupuestos por defecto abajo; un sitio los ajusta en
//             codigo.json → presupuestos (raíz del repo) con la misma forma;
//             codigo.json → "lastmod": "parcial" desactiva el 100 % de COD-04.
// Corre en postbuild. Solo lee; no modifica nada.
// Uso: node scripts/check-codigo.mjs [--todo]   (--todo lista cada caso)
// ============================================================================
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const DIST = 'dist';
const TODO = process.argv.includes('--todo');
if (!fs.existsSync(DIST)) { console.error('✗ check-codigo — no existe dist/: corre astro build antes.'); process.exit(1); }

const html = [];
const walk = (dir) => {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const f = path.join(dir, e.name);
    if (e.isDirectory()) walk(f);
    else if (e.name.endsWith('.html')) html.push(f);
  }
};
walk(DIST);

const fallos = { 'COD-01': [], 'COD-04': [], 'COD-05': [], 'COD-09': [], 'COD-10': [] };

// COD-10 — presupuestos en KB gzip, medidos sobre ejemplos.mx (2026-11-30) + ~15 %.
// Perfil por ruta; null = documentación de la plantilla o legal (sin presupuesto).
// Ajustes por sitio en codigo.json (raíz): { "presupuestos": {…}, "lastmod": "parcial" }.
// presupuestos.json (forma antigua) se sigue leyendo.
const AJUSTES = fs.existsSync('codigo.json') ? JSON.parse(fs.readFileSync('codigo.json', 'utf8')) : {};
const PRESUPUESTOS = AJUSTES.presupuestos ?? (fs.existsSync('presupuestos.json')
  ? JSON.parse(fs.readFileSync('presupuestos.json', 'utf8'))
  : { portada: { html: 36, css: 16, js: 8 }, indice: { html: 34, css: 16, js: 8 }, ficha: { html: 42, css: 16, js: 8 } });
const perfil = (rel) => {
  const r = '/' + rel.replace(/\.html$/, '').replace(/(^|\/)index$/, '');
  if (r === '/') return 'portada';
  if (/^\/(manual|modulos|guia|niveles|starter)(\/|$)|^\/(blog\/anatomia|productos\/guia|servicios\/guia)(\/|$)|^\/(404|gracias|privacidad|terminos|cookies)$/.test(r)) return null;
  if (/^\/(productos|servicios|blog|cobertura)$|^\/blog\/(categoria|tag|pagina)\//.test(r)) return 'indice';
  return 'ficha';
};
const gz = (buf) => zlib.gzipSync(buf, { level: 9 }).length;
const pesoAsset = new Map();
const asset = (url) => {
  if (!pesoAsset.has(url)) {
    const f = path.join(DIST, url.split('?')[0]);
    pesoAsset.set(url, fs.existsSync(f) ? gz(fs.readFileSync(f)) : 0);
  }
  return pesoAsset.get(url);
};
const maximos = {};
let mayor = { f: '', bytes: 0 };

for (const f of html) {
  const h = fs.readFileSync(f, 'utf8');
  const rel = path.relative(DIST, f);
  if (h.length > mayor.bytes) mayor = { f: rel, bytes: h.length };

  // COD-01 — una sola imagen prioritaria, y con fetchpriority=high.
  const eager = (h.match(/<img\b[^>]*>/g) ?? []).filter((t) => /\bloading="eager"/.test(t));
  if (eager.length > 1) fallos['COD-01'].push(`${rel}: ${eager.length} imágenes eager (máximo 1)`);
  for (const t of eager) {
    if (!/\bfetchpriority="high"/.test(t)) fallos['COD-01'].push(`${rel}: eager sin fetchpriority="high" → ${t.match(/src="([^"]+)"/)?.[1] ?? t.slice(0, 80)}`);
  }

  // COD-10 — presupuesto del perfil.
  const pf = perfil(rel);
  if (pf && PRESUPUESTOS[pf]) {
    const kb = (n) => Math.round(n / 102.4) / 10;
    const peso = {
      html: kb(gz(Buffer.from(h))),
      css: kb([...h.matchAll(/<link\b[^>]*rel="stylesheet"[^>]*href="(\/[^"]+)"/g)].reduce((n, m) => n + asset(m[1]), 0)),
      js: kb([...h.matchAll(/<script\b[^>]*src="(\/[^"]+)"/g)].reduce((n, m) => n + asset(m[1]), 0)),
    };
    for (const k of ['html', 'css', 'js']) {
      if (peso[k] > PRESUPUESTOS[pf][k]) fallos['COD-10'].push(`${rel} (${pf}): ${k} ${peso[k]} KB gzip > ${PRESUPUESTOS[pf][k]} KB`);
      const m = (maximos[`${pf}.${k}`] ??= { kb: 0, rel: '' });
      if (peso[k] > m.kb) Object.assign(m, { kb: peso[k], rel });
    }
  }

  // COD-09 — todo aria-expanded con aria-controls hacia un id existente.
  const ids = new Set([...h.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]));
  for (const t of h.match(/<[a-z][^>]*\saria-expanded="[^"]*"[^>]*>/g) ?? []) {
    const ctl = t.match(/\saria-controls="([^"]+)"/)?.[1];
    if (!ctl) fallos['COD-09'].push(`${rel}: aria-expanded sin aria-controls → ${t.slice(0, 90)}`);
    else for (const id of ctl.split(/\s+/)) if (!ids.has(id)) fallos['COD-09'].push(`${rel}: aria-controls="${id}" no existe en la página`);
  }

  // COD-05 — ningún <script> ejecutable inline (ni src ni JSON-LD/JSON).
  for (const m of h.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)) {
    // Excepción declarada: data-cod05="prepintado" (script mínimo que debe correr antes de
    // pintar para evitar CLS; con CSP aplicada necesita su hash). Ver COD-05.
    if (!/\bsrc=/.test(m[1]) && !/type="application\/(ld\+)?json"/.test(m[1]) && !/data-cod05="prepintado"/.test(m[1])) {
      fallos['COD-05'].push(`${rel}: <script> inline → ${m[2].trim().slice(0, 70)}`);
    }
  }
  // <head> válido: un elemento de cuerpo (span, div, p, img…) dentro de <head> lo
  // cierra antes de tiempo y lo que sigue (metas, hojas, scripts) pasa al body.
  const head = h.slice(0, Math.max(0, h.indexOf('</head>')));
  const cuerpo = head.replace(/<script\b[^]*?<\/script>|<style\b[^]*?<\/style>|<template\b[^]*?<\/template>|<noscript\b[^]*?<\/noscript>/g, '')
    .match(/<(span|div|p|img|a|section|button|svg|ul|h[1-6])\b[^>]*>/);
  if (cuerpo) fallos['COD-05'].push(`${rel}: <${cuerpo[1]}> dentro de <head> (cierra el head antes de tiempo) → ${cuerpo[0].slice(0, 60)}`);

  // Handlers inline (onclick=…) también los bloquea la CSP.
  for (const m of h.matchAll(/<[a-z][^>]*\son(click|load|error|submit|change|input|mouseover)=/gi)) {
    fallos['COD-05'].push(`${rel}: handler inline on${m[1]}=`);
  }
}

// COD-04 — lastmod en cada URL del sitemap, si el repo tiene historial.
// Historial completo: en un clon superficial (CI con depth=1, p. ej. builds de
// Cloudflare Pages por Git) faltan fechas y COD-04 daría falsos fallos.
// "lastmod": "parcial" en codigo.json: el sitio omite a propósito la fecha de las
// URLs sin archivo fuente confiable (mejor omitir que mentir); no se exige el 100 %.
const tieneGit = fs.existsSync('.git') && !fs.existsSync('.git/shallow') && AJUSTES.lastmod !== 'parcial';
if (tieneGit) {
  for (const sm of fs.readdirSync(DIST).filter((n) => /^sitemap-\d+\.xml$/.test(n))) {
    const xml = fs.readFileSync(path.join(DIST, sm), 'utf8');
    // Un sitio que decidió no emitir lastmod (ninguna <url> lo trae) no falla:
    // la regla exige que, si hay fechas, estén en todas las URLs.
    if (!/<lastmod>/.test(xml)) continue;
    for (const m of xml.matchAll(/<url>([\s\S]*?)<\/url>/g)) {
      if (!/<lastmod>/.test(m[1])) fallos['COD-04'].push(`${sm}: sin lastmod → ${m[1].match(/<loc>([^<]+)/)?.[1]}`);
    }
  }
}

const total = Object.values(fallos).reduce((n, l) => n + l.length, 0);
const info = `mayor HTML ${mayor.f} (${Math.round(mayor.bytes / 1024)} KB) · máximos gzip ` +
  ['portada', 'indice', 'ficha'].map((p) => `${p} ${['html', 'css', 'js'].map((k) => `${k} ${maximos[`${p}.${k}`]?.kb ?? 0}/${PRESUPUESTOS[p]?.[k] ?? '–'}`).join(' ')}`).join(' · ');
if (total) {
  console.error(`✗ check-codigo — ${total} fallo(s):`);
  for (const [regla, lista] of Object.entries(fallos)) {
    if (!lista.length) continue;
    console.error(`  ${regla} (${lista.length}) — ver /manual/reglas/codigo#${regla}`);
    for (const l of (TODO ? lista : lista.slice(0, 8))) console.error(`    ${l}`);
    if (!TODO && lista.length > 8) console.error(`    … y ${lista.length - 8} más (--todo)`);
  }
  console.error(`  info: ${info}`);
  process.exitCode = 1;
} else console.log(`✓ check-codigo — ${html.length} páginas: una imagen prioritaria como máximo, sin JS inline, disclosures enlazados, dentro de presupuesto${tieneGit ? ', lastmod en todo el sitemap' : ''}. ${info}.`);
