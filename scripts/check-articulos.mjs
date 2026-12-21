// En este sitio las fichas se enlazan directamente en el cuerpo Markdown.
import { readdirSync, readFileSync, existsSync } from "node:fs";
import { join } from "node:path";

const carpeta = "src/content/blog";
const fallos = [];
let revisados = 0;
for (const archivo of readdirSync(carpeta).filter(nombre => /\.mdx?$/.test(nombre))) {
  const fuente = readFileSync(join(carpeta, archivo), "utf8");
  const [, cabecera, ...partes] = fuente.split(/^---\s*$/m);
  if (/^draft:\s*true\s*$/m.test(cabecera)) continue;
  revisados++;
  const cuerpo = partes.join("---");
  const enlaces = [...cuerpo.matchAll(/(?<!!)\[[^\]]+\]\((\/inflables\/[a-z0-9-]+\/|\/(?:servicios\/)?paquetes\/)\)/g)];
  if (!enlaces.length) fallos.push(archivo + " sin enlace a una ficha, categoría o paquete");
  for (const [, ruta] of enlaces) {
    if (!existsSync(join("dist", ruta, "index.html"))) fallos.push(archivo + " enlaza a " + ruta + " sin página publicada");
  }
  if (!/^##\s+\S/m.test(cuerpo)) fallos.push(archivo + " sin subtítulos");
  if (/!\[\s*\]\(/.test(cuerpo)) fallos.push(archivo + " con imagen sin texto alternativo");
}
if (!revisados) fallos.push("No se encontraron artículos publicados.");
if (fallos.length) {
  console.error(fallos.join("\n"));
  process.exitCode = 1;
} else {
  console.log(`✓ check-articulos — ${revisados} artículos con subtítulos, imágenes revisadas y destino comercial publicado.`);
}
