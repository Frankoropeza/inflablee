import { FAQS_TODAS, FAQS_CASTILLOS, type Faq } from "@/data/faq";

export function completarFaq(pathname: string): Faq[] {
  if (pathname === "/preguntas-frecuentes/") return FAQS_TODAS;
  const primeras = pathname === "/inflables/castillos-inflables/" ? FAQS_CASTILLOS : [];
  const preguntas = [...new Set([...primeras, ...FAQS_TODAS])];
  return preguntas.slice(0, 8);
}
