#!/usr/bin/env node
// ============================================================================
// scripts/escala-fluida.mjs — FUENTE de la escala fluida de ESPACIO (--space-fluid-*).
// ----------------------------------------------------------------------------
// Por qué existe: el núcleo tenía 35 `clamp()` escritos a mano con 20 curvas
// distintas (5vw, 6vw, 4vw, 2.5vw…). Cada una decidía por su cuenta a qué ancho
// alcanzaba su máximo, así que dos secciones del mismo rango respiraban distinto
// en tablet. Aquí se declaran los RANGOS (min–max en px) y el script emite el
// `clamp()` de cada uno con la misma interpolación lineal.
//
//   · Interpolación entre ANCLA_MIN y ANCLA_MAX: en ANCLA_MIN vale el mínimo, en
//     ANCLA_MAX el máximo, y entre medias sube en línea recta. Fuera, clamp fija.
//   · Unidad `vi` (viewport inline-size), no `vw`: `vw` incluye el canal de la
//     barra de scroll, que COD-13 reserva siempre con scrollbar-gutter, así que
//     cada `vw` sobrepasaba el ancho real del contenido.
//   · El nombre ES el rango: --space-fluid-40-64 va de 40 px a 64 px. No hace
//     falta leer el clamp para saber qué hace, y la duplicación salta a la vista.
//
// Uso:
//   node scripts/escala-fluida.mjs           → comprueba (gate del build)
//   node scripts/escala-fluida.mjs --emit    → escribe el bloque CSS en pantalla
// ============================================================================
import fs from 'node:fs';
import path from 'node:path';

const ANCLA_MIN = 768;   // ancho donde el token vale su mínimo
const ANCLA_MAX = 1440;  // ancho donde alcanza su máximo
const TOKENS = 'src/styles/tokens.css';

// Rangos en píxeles utilizados por INFLABLEE.
export const RANGOS = [[16, 32], [32, 64], [48, 80]];
export const TEXTO = [[36, 56], [28, 48], [24, 32], [22, 30], [20, 26], [16, 18]];

const rem = (px) => {
  const v = px / 16;
  return `${Number(v.toFixed(4))}rem`;
};
export const nombre = ([min, max]) => `--space-fluid-${min}-${max}`;
export const nombreTexto = ([min, max]) => `--text-fluid-${min}-${max}`;
export const clampDe = ([min, max]) => {
  const pendiente = (max - min) / (ANCLA_MAX - ANCLA_MIN);
  const corte = min - pendiente * ANCLA_MIN;
  const vi = Number((pendiente * 100).toFixed(4));
  return `clamp(${rem(min)}, ${rem(corte)} + ${vi}vi, ${rem(max)})`;
};

const bloque = () => [
  '  /* ---------- ESPACIO FLUIDO (generado: scripts/escala-fluida.mjs) ----------',
  `     Cada token va de su mínimo (a ${ANCLA_MIN} px de ancho) a su máximo (a ${ANCLA_MAX} px) en`,
  '     línea recta. El nombre es el rango en px. NO editar a mano: cambia RANGOS',
  '     en el script y vuelve a emitir (node scripts/escala-fluida.mjs --emit). */',
  ...RANGOS.map((r) => `  ${nombre(r)}: ${clampDe(r)};`),
  '',
  '  /* ---------- TIPO FLUIDO (generado: scripts/escala-fluida.mjs) -------------',
  '     Seis tamaños y nada más: del h1 del hero al h3 de un artículo. Misma curva',
  '     que el espacio, mismo criterio de nombre. Un titular que no entre en uno de',
  '     estos seis no necesita un tamaño nuevo: necesita otra jerarquía. */',
  ...TEXTO.map((r) => `  ${nombreTexto(r)}: ${clampDe(r)};`),
].join('\n');

if (process.argv.includes('--emit')) {
  console.log(bloque());
  process.exit(0);
}

// ── Gate ────────────────────────────────────────────────────────────────────
const css = fs.existsSync(TOKENS) ? fs.readFileSync(TOKENS, 'utf8') : null;
if (css === null) { console.error(`✗ escala-fluida — no existe ${TOKENS}`); process.exit(1); }

const fallos = [];

// 1) Cada rango declarado en el script existe en tokens.css con el clamp exacto.
for (const r of RANGOS) {
  const esperado = `${nombre(r)}: ${clampDe(r)};`;
  if (!css.includes(esperado)) fallos.push(`tokens.css no trae ${esperado} (emítelo con --emit)`);
}
for (const r of TEXTO) {
  const esperado = `${nombreTexto(r)}: ${clampDe(r)};`;
  if (!css.includes(esperado)) fallos.push(`tokens.css no trae ${esperado} (emítelo con --emit)`);
}

// 2) Barrido del árbol: tokens usados y no declarados, declarados y sin usar,
//    y clamp() a mano con vw (COD-15).
const declarados = new Set(RANGOS.map(nombre));
const declaradosTexto = new Set(TEXTO.map(nombreTexto));
const usadosTexto = new Map();
// Dos excepciones declaradas: el hero afina su h1 y su bajada SOLO en móvil, por
// debajo del ancla de la escala. Van documentadas en el propio componente.
const EXCEPCIONES_TIPO = [/Hero\.astro/];
const usados = new Map();
const clampsVw = [];
const clampsManoNucleo = [];
const clampsTipoNucleo = [];
const NUCLEO = ['src/components', 'src/layouts', 'src/styles'];
const bal = (s, i) => { // contenido de la función que abre en i
  let d = 0;
  for (let j = i; j < s.length; j++) {
    if (s[j] === '(') d++;
    else if (s[j] === ')' && --d === 0) return [s.slice(i + 1, j), j];
  }
  return [null, s.length];
};
(function walk(dir) {
  if (!fs.existsSync(dir)) return;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name.startsWith('.')) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) { walk(p); continue; }
    if (!/\.(astro|css)$/.test(e.name)) continue;
    const s = fs.readFileSync(p, 'utf8');
    for (const m of s.matchAll(/var\((--space-fluid-[0-9-]+)\)/g)) {
      usados.set(m[1], (usados.get(m[1]) ?? 0) + 1);
      if (!declarados.has(m[1])) fallos.push(`${p}: usa ${m[1]}, que no está declarado`);
    }
    for (const m of s.matchAll(/var\((--text-fluid-[0-9-]+)\)/g)) {
      usadosTexto.set(m[1], (usadosTexto.get(m[1]) ?? 0) + 1);
      if (!declaradosTexto.has(m[1])) fallos.push(`${p}: usa ${m[1]}, que no está declarado`);
    }
    if (p === TOKENS) continue;
    for (const m of s.matchAll(/clamp\(/g)) {
      const [arg] = bal(s, m.index + 'clamp'.length);
      if (arg === null) continue;
      if (/\bvw\b/.test(arg)) clampsVw.push(`${p}: clamp(${arg.replace(/\s+/g, ' ')})`);
      const partes = arg.split(',').map((x) => x.trim());
      const pre = s.slice(Math.max(0, m.index - 40), m.index);
      const esTipo = /font-size\s*:\s*[^;:]*$/.test(pre);
      const enNucleo = NUCLEO.some((n) => p.startsWith(n));
      if (enNucleo && partes.length === 3 && !esTipo
          && partes[0].endsWith('rem') && partes[2].endsWith('rem')) {
        clampsManoNucleo.push(`${p}: clamp(${arg.replace(/\s+/g, ' ')})`);
      }
      // font-size a mano en el núcleo: la escala de tipo tiene seis tamaños y
      // ninguno se escribe por componente (salvo las excepciones declaradas).
      if (enNucleo && esTipo && !EXCEPCIONES_TIPO.some((re) => re.test(p))) {
        clampsTipoNucleo.push(`${p}: font-size: clamp(${arg.replace(/\s+/g, ' ')})`);
      }
    }
  }
})('src');

for (const t of declarados) if (!usados.has(t)) fallos.push(`${t} declarado y sin usar en src/ (bórralo de RANGOS)`);
for (const t of declaradosTexto) if (!usadosTexto.has(t)) fallos.push(`${t} declarado y sin usar en src/ (bórralo de TEXTO)`);
for (const c of clampsTipoNucleo) fallos.push(`font-size con clamp a mano en el núcleo (usa --text-fluid-*): ${c}`);
for (const c of clampsVw) fallos.push(`clamp con vw (usa vi): ${c}`);
for (const c of clampsManoNucleo) fallos.push(`clamp de espacio a mano en el núcleo (usa --space-fluid-*): ${c}`);

if (fallos.length) {
  console.error(`✗ escala-fluida — ${fallos.length} fallo(s):`);
  for (const f of fallos.slice(0, 20)) console.error(`    ${f}`);
  if (fallos.length > 20) console.error(`    … y ${fallos.length - 20} más`);
  process.exit(1);
}
const totalUsos = [...usados.values()].reduce((a, b) => a + b, 0);
const totalTexto = [...usadosTexto.values()].reduce((a, b) => a + b, 0);
console.log(`✓ escala-fluida — ${RANGOS.length} rangos de espacio (${totalUsos} usos) y ${TEXTO.length} de tipo (${totalTexto}), interpolados entre ${ANCLA_MIN} y ${ANCLA_MAX} px con vi; sin clamp a mano en el núcleo ni vw en todo src/.`);
