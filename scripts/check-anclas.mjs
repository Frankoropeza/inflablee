#!/usr/bin/env node
// ============================================================================
// scripts/check-anclas.mjs — Todo enlace visible lleva la palabra clave (CON-02).
// ----------------------------------------------------------------------------
// Recorre dist/**/*.html y revisa DOS nombres por enlace: el TEXTO VISIBLE de cada
// <a> (sin etiquetas, sin .sr-only ni SVG) y su NOMBRE ACCESIBLE declarado a mano
// (aria-label, title), porque un aria-label sustituye por completo al texto para
// quien usa lector de pantalla y CON-02 aplica a los dos. Falla si cualquiera:
//   • el texto entero es relleno («Más información», «Detalles», «Aquí»…), o
//   • ABRE con una palabra prohibida («Ver …», «Ir a …», «Ficha de …», «Leer …»).
// Las dos listas viven en src/lib/anclas.ts (INICIOS_PROHIBIDOS, ANCLAS_GENERICAS):
// misma fuente que usa anclaDe(). Corre en postbuild. Solo lee; no modifica nada.
// Uso: node scripts/check-anclas.mjs [--todo]   (--todo lista cada caso)
// ============================================================================
import fs from 'node:fs';
import path from 'node:path';

const fuente = fs.readFileSync('src/lib/anclas.ts', 'utf8');
const lista = (nombre) => {
  const b = fuente.match(new RegExp(`${nombre} = \\[([\\s\\S]*?)\\] as const`));
  if (!b) { console.error(`✗ check-anclas — no encontré ${nombre} en src/lib/anclas.ts`); process.exit(1); }
  return new Set([...b[1].matchAll(/'([^']+)'/g)].map((m) => m[1]));
};
const INICIOS = lista('INICIOS_PROHIBIDOS');
const GENERICAS = lista('ANCLAS_GENERICAS');
const CANALES = lista('CANALES_CONTACTO');
const SUSTANTIVOS = lista('INICIOS_SUSTANTIVOS');

const limpiar = (t) => t
  .replace(/<span class="sr-only"[^>]*>[\s\S]*?<\/span>/g, '')
  .replace(/<svg[\s\S]*?<\/svg>/g, '')
  .replace(/<(span|i|b|em)\b[^>]*aria-hidden="true"[^>]*>[\s\S]*?<\/\1>/g, '')
  .replace(/<[^>]+>/g, ' ')
  .replace(/&nbsp;/g, ' ').replace(/&[a-z]+;|&#\d+;/g, '')
  .toLocaleLowerCase('es-MX')
  .replace(/[→←›‹»«…:.,;!¡¿?"“”]/g, '')
  .replace(/\s+/g, ' ').trim();

const motivo = (t) => {
  if (GENERICAS.has(t)) return 'genérica';
  // Acción de contacto: el texto nombra canal y propósito («Cotizar por
  // WhatsApp», «Llamar al 55 0000 0000»), y ahí el verbo va dentro del ancla a
  // propósito. Se reconoce por el canal, no por el verbo.
  if ([...CANALES].some((canal) => t.includes(canal))) return null;
  // Grupo sustantivo que arranca con una palabra de la lista pero no es verbo:
  // «visita técnica» nombra un servicio. «Visita nuestra tienda» sigue fallando.
  if ([...SUSTANTIVOS].some((grupo) => t === grupo || t.startsWith(`${grupo} `))) return null;
  const primera = t.split(' ')[0];
  return INICIOS.has(primera) ? `abre con «${primera}»` : null;
};

// El NOMBRE ACCESIBLE de un enlace (lo que anuncia un lector de pantalla) no es
// siempre su texto visible: un aria-label lo sustituye por completo. CON-02 aplica
// explícitamente a los nombres accesibles, así que el aria-label se revisa con las
// mismas dos listas. `title` también se lee: es lo que ve el usuario al pasar el
// cursor y lo que algunos lectores anuncian cuando no hay nada más.
const atributo = (tag, nombre) => {
  const m = tag.match(new RegExp(`\\s${nombre}="([^"]*)"`, 'i'));
  return m ? limpiar(m[1]) : '';
};

// Texto del encabezado (o elemento) que lleva ese id en el mismo documento.
const tituloDeFragmento = (html, id) => {
  const escapado = id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const m = html.match(new RegExp(`<([a-z][a-z0-9]*)\\b[^>]*\\sid="${escapado}"[^>]*>([\\s\\S]*?)</\\1>`, 'i'));
  return m ? limpiar(m[2]) : '';
};

const fallos = [];
let enlaces = 0;
let nombres = 0;
let citas = 0;
let redirecciones = 0;
let indices = 0;
(function walk(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) { walk(p); continue; }
    if (!e.name.endsWith('.html')) continue;
    const html = fs.readFileSync(p, 'utf8');
    // PUB-05: un documento de redirección no es una página. Su único enlace es el
    // «Continuar» del fallback de meta refresh, lo lee una máquina y va noindex:
    // contarlo inflaba el informe (en CADECA, 1 249 de 3 393 avisos).
    if (/<meta[^>]+http-equiv=["']?refresh/i.test(html)) { redirecciones++; continue; }
    for (const m of html.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/g)) {
      enlaces++;
      const tag = m[1];
      // Excepción declarada: el enlace que CITA una fuente externa lleva el título
      // del documento tal como lo publicó su autor. «Ficha de trámite SCT-03-032»
      // o «Consulta de licencias federales, DGAF» son el nombre real del
      // documento; reescribirlos para que no abran con «Ficha» o «Consulta»
      // falsearía la cita. El sitio lo marca a propósito con data-fuente y así el
      // caso queda auditable, en vez de que la regla empuje a mentir la fuente.
      if (/\sdata-fuente(?=[\s=>]|$)/i.test(tag)) { citas++; continue; }
      // aria-label y title del propio <a>: nombre accesible declarado a mano.
      for (const attr of ['aria-label', 'title']) {
        const valor = atributo(tag, attr);
        if (!valor) continue;
        nombres++;
        const mot = motivo(valor);
        if (mot) fallos.push({ pagina: path.relative('dist', p), texto: `${attr}="${valor}"`, mot });
      }
      const texto = limpiar(m[2]);
      // Excepción: el ÍNDICE de un artículo cita el encabezado al que salta. Ese
      // texto no es relleno —es la cita exacta del destino dentro de la misma
      // página—, y reescribirlo rompería la correspondencia entre índice y
      // encabezado. Se reconoce solo cuando el destino existe y su texto coincide.
      const fragmento = (tag.match(/\shref="#([^"]+)"/i) ?? [])[1];
      if (fragmento && texto && texto === tituloDeFragmento(html, fragmento)) { indices++; continue; }
      const mot = texto && motivo(texto);
      if (mot) fallos.push({ pagina: path.relative('dist', p), texto, mot });
    }
  }
})('dist');

if (fallos.length) {
  console.error(`✗ check-anclas — ${fallos.length} enlace(s) sin palabra clave (regla CON-02: el ancla ES la palabra clave del destino, sin «Ver», «Ir», «Ficha»…):`);
  const porTexto = {};
  for (const f of fallos) porTexto[f.texto] = (porTexto[f.texto] ?? 0) + 1;
  const orden = Object.entries(porTexto).sort((a, b) => b[1] - a[1]);
  for (const [t, n] of (process.argv.includes('--todo') ? orden : orden.slice(0, 40))) console.error(`  «${t}» ×${n}`);
  if (!process.argv.includes('--todo') && orden.length > 40) console.error(`  … y ${orden.length - 40} textos más (--todo para verlos)`);
  // `process.exit` corta la escritura pendiente cuando la salida va a una
  // tubería: el informe sale recortado y el sitio parece tener menos defectos.
  process.exitCode = 1;
} else {
  const nota = [
    citas ? `${citas} cita(s) de fuente exentas (data-fuente)` : '',
    redirecciones ? `${redirecciones} documento(s) de redirección omitido(s)` : '',
    indices ? `${indices} enlace(s) de índice que citan su encabezado` : '',
  ].filter(Boolean).map((t) => ` · ${t}`).join('');
  console.log(`✓ check-anclas — ${enlaces} enlaces y ${nombres} nombres accesibles (aria-label/title) revisados: todos nombran su destino con palabra clave${nota}.`);
}
