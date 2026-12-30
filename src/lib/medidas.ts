// Medidas de los inflables: las lee del texto publicado («5×3×2.80m») para poder
// filtrar por espacio y dibujar la escala. Si el texto no trae tres números, la compilación falla.
export interface Medidas { mayor: number; menor: number; alto: number }

export function leerMedidas(texto: string): Medidas {
  const n = (texto.match(/\d+(?:\.\d+)?/g) ?? []).map(Number);
  if (n.length !== 3) throw new Error(`Medidas sin largo, ancho y alto: «${texto}»`);
  return { mayor: Math.max(n[0], n[1]), menor: Math.min(n[0], n[1]), alto: n[2] };
}

/** «5 × 3 × 2.8 m», igual en tarjetas, tablas y fichas. */
export const medidasTexto = (texto: string) =>
  `${(texto.match(/\d+(?:\.\d+)?/g) ?? []).map(Number).join(" × ")} m`;

/** Espacios que alguien puede medir en casa. `clave` es el valor del filtro. */
export const ESPACIOS = [
  { clave: "3x3", etiqueta: "3 × 3 m", mayor: 3, menor: 3 },
  { clave: "5x4", etiqueta: "5 × 4 m", mayor: 5, menor: 4 },
  { clave: "7x5", etiqueta: "7 × 5 m", mayor: 7, menor: 5 },
  { clave: "8x5", etiqueta: "8 × 5 m", mayor: 8, menor: 5 },
];

export const espaciosDonde = (texto: string) => {
  const m = leerMedidas(texto);
  return ESPACIOS.filter((e) => m.mayor <= e.mayor && m.menor <= e.menor).map((e) => e.clave);
};
