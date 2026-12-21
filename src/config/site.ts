export const SITE = {
  name: "INFLABLEE",
  shortName: "Inflablee",
  themeColor: "#1A1A2E",
  url: "https://inflablee.com",
  description: "Renta de inflables, juegos inflables, brincalines y castillos inflables para fiestas y eventos en México.",
  whatsapp: "525539048634",
  tel: "55 3904 8634",
  telHref: "+525539048634",
  // CON-01: inflablee.com no tiene MX. No publicar correo hasta verificar recepción.
  email: "",
  schedule: "Lun–Dom: 8:00 – 20:00 (con cita)",
  topbarClaim: "Renta de inflables en CDMX y Estado de México",
  address: "CDMX y Estado de México",
  coords: { lat: 19.4326, lng: -99.1332 },

  comercial: {
    anticipoPct: 50,
    anticipo: "Para apartar la fecha se deja un anticipo del 50%; el resto se paga el día del evento.",
    iva: "Los precios son netos. Si necesitas factura, se agrega el 16 % de IVA.",
    envio: {
      sinCosto: "Sin costo en Roma, Polanco, Narvarte, Doctores, Santa María la Ribera, Reforma y algunas zonas de Iztapalapa y Xochimilco.",
      cdmx: "De $100 a $300 en otras alcaldías de CDMX.",
      edomex: "De $150 a $600 en municipios del Estado de México.",
    },
    incluye: [
      "Entrega a domicilio e instalación de 15 a 30 minutos.",
      "Motor inflador y extensión eléctrica.",
      "Sanitización antes de cada evento.",
      "Recolección al terminar.",
    ],
    requisitos: [
      "Toma de corriente de 110 V a menos de 20 m del área de instalación.",
      "Superficie plana y despejada, sin vidrio ni objetos punzantes.",
      "Supervisión de una persona adulta durante todo el evento.",
    ],
    supervisor: "Un supervisor del proveedor está disponible con condiciones a confirmar al cotizar; no está incluido por defecto.",
  },
  social: {
    facebook: "",
    instagram: "",
  },
};

export const KEYWORDS = ["Renta de inflables en CDMX"];
export const CONTENIDO_PORTADA = {
  title: "Renta de inflables en CDMX y Estado de México",
};

export const CONTACT = SITE;
export const telUrl = () => `tel:${SITE.telHref}`;
export const waUrl = (message = "") =>
  `https://wa.me/${SITE.whatsapp}${message ? `?text=${encodeURIComponent(message)}` : ""}`;

export const SOCIAL = [
  { label: "Facebook", href: SITE.social.facebook },
  { label: "Instagram", href: SITE.social.instagram },
].filter(({ href }) => /^https:\/\/(?:www\.)?(?:facebook|instagram)\.com\/[\w.-]+\/?$/.test(href));

export const NAV = [
  { href: "/", label: "Inicio" },
  { href: "/inflables/", label: "Inflables" },
  { href: "/servicios/paquetes/", label: "Paquetes" },
  { href: "/zonas/", label: "Zonas" },
  { href: "/galeria/", label: "Galería" },
  { href: "/servicios/", label: "Servicios", mobileOnly: true },
  { href: "/precios/", label: "Precios", mobileOnly: true },
  { href: "/preguntas-frecuentes/", label: "Preguntas frecuentes", mobileOnly: true },
  { href: "/blog/", label: "Blog" },
  { href: "/nosotros/", label: "Nosotros", mobileOnly: true },
  { href: "/contacto/", label: "Contacto" },
];

export const LEGAL = [
  { href: "/aviso-de-privacidad/", label: "Aviso de privacidad" },
  { href: "/terminos-y-condiciones/", label: "Términos y condiciones" },
  { href: "/contacto/", label: "Contacto" },
  { href: "/rss.xml", label: "RSS del blog" },
];
