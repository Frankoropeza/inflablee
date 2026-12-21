import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';

const DIST = path.resolve('dist');
const ALLOWLIST_PATH = path.resolve('scripts/check-dist-content.allow.json');

if (!existsSync(DIST)) {
  console.error('check-dist-content: falta el directorio dist/');
  process.exit(1);
}

let allowlist = new Set();
if (existsSync(ALLOWLIST_PATH)) {
  try {
    const entries = JSON.parse(readFileSync(ALLOWLIST_PATH, 'utf8'));
    if (!Array.isArray(entries) || !entries.every((entry) => typeof entry === 'string')) {
      throw new Error('debe contener un arreglo de rutas exactas');
    }
    allowlist = new Set(entries.map((entry) => entry.replaceAll('\\', '/').replace(/^\//, '')));
  } catch (error) {
    console.error(`check-dist-content: allowlist inválido: ${error.message}`);
    process.exit(1);
  }
}

function htmlFiles(directory) {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const file = path.join(directory, entry.name);
    if (entry.isDirectory()) return htmlFiles(file);
    return entry.isFile() && entry.name.endsWith('.html') ? [file] : [];
  });
}

function isVerificationFile(file) {
  const name = path.basename(file);
  return /^(google.*|yandex_.*|BingSiteAuth.*)\.html$/i.test(name);
}

function isRedirect(html) {
  return /<meta\b[^>]*http-equiv\s*=\s*(["'])refresh\1[^>]*>/i.test(html)
    || /location\.replace\s*\(/i.test(html);
}

function visibleBodyText(html) {
  const body = html.match(/<body\b[^>]*>([\s\S]*?)<\/body\s*>/i)?.[1] ?? '';
  return body
    .replace(/<script\b[\s\S]*?<\/script\s*>/gi, '')
    .replace(/<style\b[\s\S]*?<\/style\s*>/gi, '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

// Prosa visible: como visibleBodyText pero SIN <pre>/<code>. Un «"lazy"» dentro
// de un bloque de código es un valor de atributo y lleva comillas rectas con
// razón; lo que se vigila es la prosa que lee el visitante (DIS-28).
function prosaVisible(html) {
  const body = html.match(/<body\b[^>]*>([\s\S]*?)<\/body\s*>/i)?.[1] ?? '';
  return body
    .replace(/<(script|style|pre|code)\b[\s\S]*?<\/\1\s*>/gi, '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&quot;/g, '"').replace(/&#34;/g, '"')
    .replace(/&laquo;/g, '«').replace(/&raquo;/g, '»')
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    // Lo que va entre comillas invertidas es código en línea aunque el renderizador
    // no lo haya convertido en <code>: `rel="noopener noreferrer"` no es prosa.
    .replace(/`[^`\n]*`/g, ' ')
    .replace(/\s+/g, ' ');
}
// Comillas RECTAS alrededor de una frase de prosa. La casa escribe « » (2 700+
// usos); una recta suelta delata texto pegado de otra parte. No cuenta lo que
// parezca código ni un valor suelto de una palabra.
function comillasRectas(texto) {
  const malas = [];
  for (const m of texto.matchAll(/"([^"\n]{3,60})"/g)) {
    const t = m[1];
    if (!t.includes(' ')) continue;
    if (/[[\]{}<>/_=]|\.(astro|ts|css|mjs|json)\b/.test(t)) continue;
    malas.push(t);
  }
  return malas;
}

// Sitios ya sobre PageLayout.astro aplican DIS-30 y comillas tipográficas como
// error bloqueante; sitios pre-canon que reciben sync-core las reportan como aviso
// para no bloquear su despliegue desde el día uno.
const esCanon = existsSync(path.resolve('src/layouts/PageLayout.astro'));
const failures = [];
let checked = 0;
let avisosPreCanon = 0;

for (const file of htmlFiles(DIST)) {
  // /guia/capturas/*: escenarios internos de captura de módulos (noindex, fuera
  // del sitemap; el generador los borra). Montan UN componente: no son páginas
  // de contenido y el mínimo de texto visible no aplica.
  if (file.includes('guia/capturas/')) continue;
  const relativePath = path.relative(DIST, file).replaceAll(path.sep, '/');
  if (allowlist.has(relativePath) || isVerificationFile(file)) continue;

  const html = readFileSync(file, 'utf8');
  // Una redirección sólo queda exenta del mínimo de texto; <slot y comentarios se revisan siempre.
  const redirect = isRedirect(html);
  checked++;

  const reasons = [];
  // DIS-30: comprobar la ruta real, excluyendo las maquetas y el código de la guía.
  if (!redirect && !['index.html', '404.html'].includes(relativePath)) {
    const markup = html.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1\s*>|<!--[\s\S]*?-->/gi, '');
    const headerEnd = markup.indexOf('</header>');
    const main = markup.search(/<main\b/i);
    const trails = [...markup.matchAll(/<nav\b[^>]*\saria-label="Migas de pan"[^>]*>/g)];
    if (headerEnd < 0 || trails.length !== 1 || trails[0].index <= headerEnd || trails[0].index >= main) {
      if (esCanon) reasons.push('DIS-30: se espera una banda de migas entre el header y main');
      else avisosPreCanon++;
    }
  }
  if (html.includes('<slot')) reasons.push('contiene <slot sin procesar');

  const openComments = (html.match(/<!--/g) ?? []).length;
  const closeComments = (html.match(/-->/g) ?? []).length;
  // Solo un comentario sin cerrar oculta contenido; un "-->" suelto en texto o código no.
  if (openComments > closeComments) reasons.push(`comentario HTML sin cerrar (${openComments} abiertos, ${closeComments} cerrados)`);

  // Redirecciones y páginas 404 quedan exentas solo del mínimo de texto.
  const exemptFromMinimum = redirect || /(^|\/)404(\/index)?\.html$/.test(relativePath);
  const visibleCharacters = visibleBodyText(html).length;
  if (!exemptFromMinimum && visibleCharacters < 200) reasons.push(`texto visible del body insuficiente (${visibleCharacters}/200 caracteres)`);

  const rectas = comillasRectas(prosaVisible(html));
  if (rectas.length) {
    if (esCanon) reasons.push(`comillas rectas en prosa (usa « »): ${rectas.slice(0, 3).map((t) => `"${t}"`).join(', ')}${rectas.length > 3 ? ` y ${rectas.length - 3} más` : ''}`);
    else avisosPreCanon++;
  }

  if (reasons.length) failures.push(`${relativePath}: ${reasons.join('; ')}`);
}

for (const failure of failures) console.error(`check-dist-content: ${failure}`);
if (avisosPreCanon) console.log(`check-dist-content: ${avisosPreCanon} aviso(s) pre-canon de DIS-30/comillas (sin PageLayout.astro aún)`);
console.log(`check-dist-content: ${checked} páginas revisadas, ${failures.length} fallos`);
if (failures.length) process.exit(1);
