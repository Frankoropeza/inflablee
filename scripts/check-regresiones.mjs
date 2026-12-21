// Mismas comprobaciones para el postbuild local y la tabla de conformance.
// true = cumple, null = no aplica, string = defecto reproducible.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const leer = (root, f) => fs.readFileSync(path.join(root, f), 'utf8');
const existe = (root, f) => fs.existsSync(path.join(root, f));
const limpio = s => s.replace(/\/\*[^]*?\*\/|<!--[^]*?-->/g, '');
const fuente = (r, f) => existe(r, f) ? limpio(leer(r, f)) : '';
function* archivos(r, dir, re) {
  if (!existe(r, dir)) return;
  for (const e of fs.readdirSync(path.join(r, dir), { withFileTypes: true })) {
    if (e.name.startsWith('.') || e.name === 'node_modules') continue;
    const f = path.join(dir, e.name);
    if (e.isDirectory()) yield* archivos(r, f, re);
    else if (e.isFile() && re.test(f)) yield f;
  }
}

function despeje(r) {
  const pie = fuente(r, 'src/components/Footer.astro');
  if (!pie || !/\.wa-float\s*\{[^}]*position:\s*fixed/.test(fuente(r, 'src/components/WhatsAppFloat.astro'))) return null;
  // Reserva del diseño probado (92 px a 16 px/rem), también en los cortes móviles.
  let encontrado = false;
  for (const [, bloque] of pie.matchAll(/\.footer__bottom\s*\{([^}]*)\}/g)) {
    for (const [, prop, valor] of bloque.matchAll(/\b(padding(?:-bottom|-block-end)?)\s*:\s*([^;]+)/g)) {
      const lados = valor.trim().split(/\s+/);
      const inferior = prop === 'padding' ? lados[2] ?? lados[0] : lados[0];
      if (!/^[\d.]+(?:rem|px)$/.test(inferior) || parseFloat(inferior) < (inferior.endsWith('rem') ? 5.75 : 92))
        return '.footer__bottom: revisar despeje inferior frente a .wa-float (' + valor + ')';
      encontrado = true;
    }
  }
  return encontrado || '.footer__bottom sin reserva inferior';
}

function minimo(r) {
  const sm = fuente(r, 'src/components/SectionMenu.astro');
  if (!sm) return null;
  for (const clase of ['secbtn', 'secbtn__top']) {
    const regla = new RegExp('\\.' + clase + '\\s*\\{[^}]*min-width:\\s*0\\s*(?:;|})');
    if (!regla.test(sm)) return '.' + clase + ' sin min-width: 0';
  }
  return true;
}

function cascada(r) {
  const css = fuente(r, 'src/styles/layout.css');
  if (!/\.reticula\s*\{/.test(css)) return null;
  const filas = [...css.matchAll(/\.reticula[^{}]*:has\([^{}]*\{[^{}]*grid-template-columns[^{}]*\}/g)];
  const cortes = [...css.matchAll(/@container\s+contenido\s*\([^)]*\)\s*\{\s*\.reticula\s*\{[^}]*grid-template-columns:\s*repeat\((\d+)/g)];
  if (filas.some(([s]) => !/^\.reticula:where\(\s*:has\(/.test(s) || /!important/.test(s)))
    return 'encapsular :has en .reticula:where(:has(...)) sin !important';
  for (const n of [3, 5, 6]) {
    if (!filas.some(([s]) => s.includes(':nth-child(' + n + '):last-child'))) return 'falta equilibrar la fila de ' + n;
  }
  if (!filas.some(([s]) => s.includes(':nth-child(5):last-child') && /repeat\(\s*5\s*,/.test(s)))
    return 'falta la fila de 5 en escritorio ancho';
  if (cortes.map(m => m[1]).join() !== '2,3' || cortes[0].index < filas.at(-1).index)
    return '@container contenido debe fijar 2 y 3 columnas después de las excepciones';
  return true;
}

function retirados(r) {
  for (const f of archivos(r, 'src', /\.(astro|[cm]?[jt]sx?|mdx)$/)) {
    const s = leer(r, f);
    if (!s.includes('TrustBar')) continue;
    const js = f.endsWith('.astro') ? [
      s.split(/^---\s*$/m)[1],
      ...Array.from(s.matchAll(/<script\b[^>]*>([^]*?)<\/script>/g), m => m[1]),
    ].join('\n') : s;
    if (ts.preProcessFile(js, true, true).importedFiles.some(m => /(?:^|\/)TrustBar(?:\.astro)?(?:\?|$)/.test(m.fileName)))
      return f + ' importa TrustBar';
  }
  return true;
}

function prefetch(r) {
  const cfg = fuente(r, 'astro.config.mjs') || fuente(r, 'astro.config.ts');
  const config = cfg.replace(/^\s*\/\/.*$/gm, '');
  if (!/\bprefetch\s*:\s*(?:true|\{)/.test(config) || /\bprefetchAll\s*:\s*true/.test(config)) return true;
  const compilado = existe(r, 'dist/index.html');
  for (const f of archivos(r, compilado ? 'dist' : 'src', compilado ? /\.html$/ : /\.(astro|mdx)$/)) {
    if (/<a\b[^>]*\sdata-astro-prefetch(?=[\s=>])(?!\s*=\s*["']false["'])/i.test(fuente(r, f))) return true;
  }
  return 'prefetch activo sin enlaces data-astro-prefetch';
}

function alias(r) {
  const tokens = fuente(r, 'src/styles/tokens.css');
  if (!tokens) return null;
  const pendientes = new Set([...tokens.matchAll(/(--(?:color-[\w-]+|space-(?!fluid-)[\w-]+))\s*:/g)].map(m => m[1]));
  for (const f of archivos(r, 'src', /\.(css|astro|[cm]?[jt]sx?|vue|svelte)$/)) {
    if (!pendientes.size) break;
    if (f.startsWith('src/guia/')) continue; // Los ejemplos publicados no son consumidores.
    const s = fuente(r, f).replace(/^\s*\/\/.*$/gm, '');
    for (const [, nombre] of s.matchAll(/(?:var\(\s*|getPropertyValue\(\s*['"])(--[\w-]+)/g)) pendientes.delete(nombre);
  }
  return [...pendientes].join(', ') || true;
}

async function imagenes(r) {
  const post = JSON.parse(existe(r, 'package.json') ? leer(r, 'package.json') : '{}').scripts?.postbuild ?? '';
  const json = '.astro/variantes.json';
  // Un script copiado pero aún sin activar no obliga a migrar imágenes de la flota.
  const activo = post.includes('scripts/variantes.mjs');
  if (!activo && !existe(r, json) && !/\bvariantes\s*\(/.test(fuente(r, 'src/components/Img.astro'))) return null;
  if (!activo || post.indexOf('scripts/check-regresiones.mjs') < post.indexOf('scripts/variantes.mjs')) return 'postbuild sin variantes o sin check-regresiones';
  if (!existe(r, 'dist')) return null; // conformance también visita repos sin compilar.
  if (!existe(r, json)) return 'falta ' + json;
  const { default: sharp } = await import('sharp');
  const manifest = JSON.parse(leer(r, json));
  if (!manifest || Array.isArray(manifest) || typeof manifest !== 'object') return 'variantes.json inválido';
  const vistos = new Set(), originales = new Map();
  const archivo = url => path.join(r, 'dist', url);
  const local = url => /^\/images\/(?:[\w.-]+\/)*[\w.-]+$/.test(url) && !url.split('/').includes('..');
  for (const f of archivos(r, 'dist', /\.html$/)) {
    for (const [tag] of leer(r, f).matchAll(/<img\b[^>]*>/g)) {
      const a = Object.fromEntries([...tag.matchAll(/\s([\w-]+)="([^"]*)"/g)].map(m => [m[1], m[2]]));
      if (!local(a.src) || a.src.endsWith('.svg')) continue;
      if (!originales.has(a.src)) originales.set(a.src, await sharp(archivo(a.src)).metadata());
      const { width, height } = originales.get(a.src);
      const donde = f + ' ' + a.src + ': ';
      if (+a.width !== width || +a.height !== height) return donde + 'dimensiones incorrectas';
      const minimo = /(?:^| )(asb__mini-img|fsb__prod-img)(?: |$)/.test(a.class) ? 192 : 480;
      if (width <= minimo && !a.srcset && !a.sizes) continue;
      if (!a.srcset || !a.sizes?.trim()) return donde + 'falta srcset o sizes';
      const lista = a.srcset.split(/\s*,\s*/);
      if (lista.pop() !== a.src + ' ' + width + 'w' || !lista.length) return donde + 'srcset sin variante u original';
      let previo = 0;
      for (const item of lista) {
        const [, url, w] = item.match(/^(\/images\/r\/[a-f0-9]{16}-(\d+)\.avif) \2w$/) ?? [];
        const m = manifest[url];
        if (!url || !m || m.width !== +w || +w >= width || +w <= previo || !local(m.src))
          return donde + 'candidato inválido o ausente de variantes.json: ' + item;
        previo = +w;
        // Dos rutas con el mismo contenido pueden compartir un derivado.
        if (a.src !== m.src && !fs.readFileSync(archivo(a.src)).equals(fs.readFileSync(archivo(m.src))))
          return donde + 'origen incorrecto de ' + url;
        if (vistos.has(url)) continue;
        if (!existe(r, 'dist' + url)) return donde + 'falta ' + url;
        const meta = await sharp(archivo(url)).metadata();
        if (meta.width !== +w || meta.format !== 'heif') return donde + 'formato o ancho incorrecto de ' + url;
        if (fs.statSync(archivo(url)).size !== m.bytes) return donde + 'bytes incorrectos de ' + url;
        vistos.add(url);
      }
    }
  }
  const sobra = Object.keys(manifest).find(url => !vistos.has(url));
  return sobra ? 'variante sin uso: ' + sobra : true;
}

export const regresiones = [
  { id: 'dis12-despeje', por: 'DIS-12: los legales quedan libres del flotante', run: despeje },
  { id: 'dis10-minimo', por: 'DIS-10: la franja admite etiquetas largas', run: minimo },
  { id: 'dis18-cascada', por: 'DIS-18: el contenedor manda sobre el equilibrio de filas', run: cascada },
  { id: 'sin-trustbar', por: 'componente retirado del núcleo', run: retirados },
  { id: 'prefetch-activo', por: 'COD-10: evitar JS sin consumidores', run: prefetch },
  { id: 'tokens-consumidos', por: 'alias legacy sin consumidor en src', run: alias },
  { id: 'img-variantes', por: 'IMG-02: cobertura, originales y manifiesto AVIF', run: imagenes },
];

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  for (const c of regresiones) {
    const resultado = await c.run('.');
    if (resultado === null || resultado === true) continue;
    console.error('✗ ' + c.id + ' — ' + resultado);
    process.exitCode = 1;
  }
  if (!process.exitCode) console.log('✓ check-regresiones — chrome, retícula, imports, prefetch, alias y variantes.');
}
