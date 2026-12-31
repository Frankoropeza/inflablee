import type { ImageMetadata } from "astro";
import patioEscolar from "@/assets/blog/patio-escolar-puestos-kermes-sin-inflables.avif";
import blanco from "@/assets/inflables/castillo-blanco/alquiler-castillo-blanco-bodas-decoracion.avif";
import princesas from "@/assets/inflables/castillo-princesas/castillo-princesas-resbaladilla-patio.avif";
import barco from "@/assets/inflables/barco-pirata/barco-pirata-en-area-verde-de-condominio.avif";
import baby from "@/assets/inflables/mini-castillo/mini-castillo-torres-de-colores-en-salon.avif";
import jungla from "@/assets/inflables/mini-jungla/mini-jungla-frontal-jardin.avif";
import dragones from "@/assets/inflables/dragones-rojos/castillo-dragones-lateral-cdmx.avif";
import extremo from "@/assets/inflables/pista-extremo/extremo-en-area-verde-de-condominio.avif";
import gusanitos from "@/assets/inflables/gusanitos/gusanitos-en-area-verde-de-condominio.avif";

export const fotos = {
  blanco: { image: blanco, imageAlt: "Castillo Blanco con cuatro torres sobre el pasto" },
  princesas: { image: princesas, imageAlt: "Castillo de Princesas de torres azules con resbaladilla al frente" },
  barco: { image: barco, imageAlt: "Barco Pirata inflable con mástiles de colores en un jardín" },
  baby: { image: baby, imageAlt: "Castillo Baby con torres de colores instalado dentro de un salón" },
  jungla: { image: jungla, imageAlt: "Inflable Jungla con palmeras y resbaladilla en forma de dinosaurio" },
  dragones: { image: dragones, imageAlt: "Castillo Dragones Rojos con dos dragones al pie de la resbaladilla" },
  extremo: { image: extremo, imageAlt: "Circuito Extremo con dos túneles y doble resbaladilla sobre el pasto" },
  gusanitos: { image: gusanitos, imageAlt: "Inflable Gusanitos con túnel y dos resbaladillas amarillas en el jardín" },
};

export const fotosDeArticulos: Record<string, { image: ImageMetadata; imageAlt: string }> = {
  "checklist-15-dias-fiesta": fotos.baby,
  "como-elegir-inflable-fiesta-infantil": fotos.gusanitos,
  "comparar-cotizaciones-de-inflables": fotos.baby,
  "cuanto-cuesta-rentar-inflable-mexico": fotos.blanco,
  "cumpleanos-1-a-3-anos": fotos.baby,
  "errores-al-rentar-un-inflable": fotos.dragones,
  "fiesta-infantil-benito-juarez": fotos.baby,
  "fiesta-infantil-coyoacan": fotos.princesas,
  "fiesta-infantil-cuauhtemoc": fotos.baby,
  "fiesta-infantil-ecatepec": fotos.extremo,
  "fiesta-infantil-gustavo-a-madero": fotos.gusanitos,
  "fiesta-infantil-iztapalapa": fotos.dragones,
  "fiesta-infantil-miguel-hidalgo": fotos.blanco,
  "fiesta-infantil-perfecta-cdmx": fotos.baby,
  "fiestas-8-a-12-anos": fotos.extremo,
  "fiestas-naucalpan-tlalnepantla": fotos.jungla,
  "inflables-3-a-8-anos": fotos.dragones,
  "inflables-acuaticos-verano-cdmx": fotos.barco,
  "inflables-para-interiores": fotos.baby,
  "jardin-patio-o-salon": fotos.jungla,
  "kermes-escolar-con-inflables": fotos.extremo,
  "kermes-escolar-puestos-boletos-y-premios": {
    image: patioEscolar,
    imageAlt: "Patio escolar vacío con toldos de colores, mesas cubiertas con manteles lisos y banderines listos antes de iniciar una kermés",
  },
  "paquetes-inflables-eventos-escolares": fotos.extremo,
  "posadas-con-inflables": fotos.blanco,
  "presupuesto-fiesta-infantil": fotos.blanco,
  "que-inflable-cabe-en-tu-casa": fotos.jungla,
  "seguridad-inflables-ninos": fotos.dragones,
};
