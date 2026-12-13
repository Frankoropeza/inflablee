// ============================================================================
// src/lib/anclas.ts — El texto de TODO enlace es la palabra clave del destino.
// ----------------------------------------------------------------------------
// Regla CON-02 (obligatoria, regla general de la flota, 2026-11-30): ningún
// enlace ni botón lleva texto genérico. Ni «Más inflables» ni «Ver equipos»: el ancla
// ES la palabra clave —«Sitios web profesionales», «Guía de la plantilla Astro»—.
// Prohibido abrir un ancla con un verbo o palabra de relleno («Ver», «Ir»,
// «Ficha», «Leer», «Clic», «Aquí», «Más», «Conoce», «Descubre»…).
// Única excepción: las acciones de contacto, que nombran canal y propósito
// («Cotizar por WhatsApp», «Llamar al 55 0000 0000»): ahí el verbo ES la keyword.
//
// USO
//   anclaDe('Sitio web base · negocio local')   → 'Sitio web base'
//   keywordDe('Consultoría: diagnóstico')      → 'Consultoría'
// El build lo vigila: scripts/check-anclas.mjs lee las dos listas de este archivo
// y falla si un enlace visible del HTML las incumple.
// ============================================================================

/**
 * Excepción declarada de CON-02: un enlace que CITA una fuente externa lleva el
 * título del documento tal como lo publicó su autor («Ficha de trámite SCT-03-032»,
 * «Consulta de licencias federales, DGAF»). Reescribirlo para que no abra con una
 * palabra prohibida falsearía la cita, así que esos enlaces se marcan con el
 * atributo `data-fuente` y check-anclas los cuenta aparte. No vale para enlaces
 * internos ni para CTAs: solo para la lista de fuentes de un contenido.
 */
export const ATRIBUTO_CITA = 'data-fuente';

/**
 * Excepción de CON-02 para las ACCIONES DE CONTACTO: «Cotizar por WhatsApp»,
 * «Llamar al 55 0000 0000», «Consulta por WhatsApp». Ahí el verbo sí va dentro
 * del ancla porque el texto nombra el canal y el propósito, que es justo lo que
 * decide el clic. Se reconoce por el canal, no por el verbo: si el texto nombra
 * WhatsApp, el teléfono o el correo, no se le aplica la lista de inicios.
 */
export const CANALES_CONTACTO = [
  'whatsapp', 'wa.me', 'teléfono', 'telefono', 'llamada', 'correo', 'email',
  'mail', 'chat', 'messenger', 'telegram',
] as const;

/** Palabras con las que NINGÚN ancla puede empezar (comparación sin mayúsculas). */
export const INICIOS_PROHIBIDOS = [
  'ver', 'ir', 'ficha', 'leer', 'lee', 'clic', 'click', 'haz', 'aquí', 'aqui', 'más', 'mas',
  'conoce', 'descubre', 'explora', 'explorar', 'entra', 'entrar', 'accede', 'visita',
  'mira', 'consulta', 'continuar', 'continúa', 'sigue', 'abrir', 'abre', 'saber', 'echa',
] as const;

/** Anclas genéricas completas (cuando el texto entero es relleno). */
export const ANCLAS_GENERICAS = [
  'más información', 'mas informacion', 'detalles', 'todo', 'todos', 'toda', 'todas',
  'aquí', 'aqui',
  'este enlace', 'esta página', 'esta pagina', 'enlace', 'link', 'página', 'pagina',
  'siguiente', 'anterior', 'inicio rápido',
] as const;

/**
 * Palabra clave de un título: el tramo antes de « · », « — », « | » o «: ».
 * «Sitio web base · negocio local» → «Sitio web base».
 */
export function keywordDe(titulo: string): string {
  return (titulo.split(/\s+[·—|]\s+|:\s+/)[0] ?? titulo).trim();
}

/** Ancla de un destino: su palabra clave, sin verbo delante. */
export function anclaDe(titulo: string): string {
  return keywordDe(titulo);
}

/**
 * Grupos SUSTANTIVOS que empiezan por una palabra de la lista de inicios pero no son
 * un verbo: «visita técnica» es el nombre de un servicio, no la orden «visita…». Solo
 * valen cuando el ancla ARRANCA con el grupo; «Visita nuestra tienda» sigue incumpliendo.
 */
export const INICIOS_SUSTANTIVOS = [
  'visita técnica', 'visita tecnica', 'visita guiada', 'visita de obra',
  'visita gratis', 'visita sin costo', 'visita de diagnóstico', 'visita de diagnostico',
] as const;

/** Normaliza un texto visible para compararlo con las listas. */
export function normalizarAncla(texto: string): string {
  return texto.toLocaleLowerCase('es-MX').replace(/[→←›‹»«…:.,;!¡¿?"“”]/g, '').replace(/\s+/g, ' ').trim();
}

/** ¿El ancla es genérica o abre con una palabra prohibida? Devuelve el motivo o null. */
export function motivoAnclaGenerica(texto: string): string | null {
  const t = normalizarAncla(texto);
  if (!t) return null;
  if ((ANCLAS_GENERICAS as readonly string[]).includes(t)) return `«${t}» es genérico`;
  if ((INICIOS_SUSTANTIVOS as readonly string[]).some((grupo) => t === grupo || t.startsWith(`${grupo} `))) return null;
  const primera = t.split(' ')[0] ?? '';
  if ((INICIOS_PROHIBIDOS as readonly string[]).includes(primera)) return `abre con «${primera}»`;
  return null;
}
