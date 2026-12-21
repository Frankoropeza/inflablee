// IMG-02 para recursos importados de src/assets. Astro genera los derivados
// en /_astro/ durante el build, a diferencia de /images/r/ en la plantilla.
import { createHash } from "node:crypto";
import { readFile, readdir, writeFile } from "node:fs/promises";
import sharp from "sharp";

const fallos = [];
const variantes = new Map();
const huellas = new Map();
const archivos = await readdir("dist", { recursive: true });
for (const archivo of archivos.filter(f => f.startsWith("_astro/") && f.endsWith(".avif"))) {
  const bytes = await readFile("dist/" + archivo);
  const huella = createHash("sha256").update(bytes).digest("hex");
  if (huellas.has(huella)) fallos.push(archivo + " duplica " + huellas.get(huella));
  huellas.set(huella, archivo);
}

async function revisar(url, ancho, archivo) {
  if (!/^\/_astro\/[\w.-]+$/.test(url)) throw new Error(archivo + ": ruta de imagen inesperada " + url);
  if (!variantes.has(url)) {
    const buffer = await readFile("dist" + url);
    const { width, height, format } = await sharp(buffer).metadata();
    variantes.set(url, { width, height, format, bytes: buffer.length });
  }
  if (variantes.get(url).width !== ancho) fallos.push(archivo + ": ancho incorrecto en " + url);
}

let total = 0;
for (const archivo of archivos.filter(f => f.endsWith(".html")).sort()) {
  const html = await readFile("dist/" + archivo, "utf8");
  for (const [tag] of html.matchAll(/<(?:img|button)\b[^>]*>/g)) {
    const a = Object.fromEntries([...tag.matchAll(/\s([\w-]+)="([^"]*)"/g)].map(m => [m[1], m[2]]));
    const galeria = tag.startsWith("<button");
    if (galeria && !a["data-gallery-src"]) continue;
    if (!galeria && a.src?.endsWith(".svg")) continue;
    if (!galeria) total++;
    const lista = galeria ? a["data-gallery-srcset"] : a.srcset;
    if (!lista || (!galeria && (!a.sizes || !+a.width || !+a.height))) {
      fallos.push(archivo + ": faltan dimensiones o variantes de " + a.src);
      continue;
    }
    let previo = 0;
    for (const candidato of lista.split(/,\s*/)) {
      const [, url, ancho] = /^(\S+) (\d+)w$/.exec(candidato) ?? [];
      if (!url || +ancho <= previo) {
        fallos.push(archivo + ": candidato inválido " + candidato);
        continue;
      }
      await revisar(url, +ancho, archivo);
      previo = +ancho;
    }
  }
}
const og = await readFile("dist/img/og-inflablee.jpg");
const meta = await sharp(og).metadata();
if (meta.width !== 1200 || meta.height !== 630 || meta.format !== "jpeg" || og.length >= 150000)
  fallos.push("Open Graph debe ser un JPEG de 1200 × 630 menor de 150 KB");
if (fallos.length) {
  console.error(fallos.join("\n"));
  process.exitCode = 1;
} else {
  await writeFile(".astro/variantes-astro.json", JSON.stringify(Object.fromEntries(variantes), null, 2));
  console.log(`✓ img-variantes — ${total} imágenes responsivas, ${variantes.size} candidatos, ${huellas.size} AVIF únicos, OG ${og.length} bytes.`);
}
