// Nombre de producto -> carpeta de fotos dentro de
// docs/given-refs/Rosinelda .../FOTOS DE PRODUCTO/fotografias exportadas/.
// Lo usa el paso que sube las imágenes a Vercel Blob y rellena products.image_url.
export const PRODUCT_PHOTO_FOLDERS: Record<string, string> = {
  "Copa Rosinelda": "01 copa rosinelda",
  "Copa Tropical": "02 copa tropical",
  "Copa Amor": "03 copa amor",
  "Copa Mix": "04 copa mix",
  "Copa Payaso": "05 copa payaso",
  "Banana Split": "06 banana split",
  "Fresas con crema": "07 fresas con crema",
  "Duraznos con crema": "08 duraznos con crema",
  "Ensalada de frutas": "09 ensalada de frutas",
  "Copa Frisky": "10 copa frisky",
  "Frozen de sabores": "11 Frozen de sabores",
  "Granizados de sabores": "12 Granizados de sabores",
  "Granizado natural": "13 Granizado natural",
  "Helados de palo": "14 Helados de palo",
  "Sánduches": "15 sanduches",
  "Crepes": "16 crepes",
  "Waffles": "17 waffles",
  "Desayuno": "18 desayuno",
  "Afogato": "19 afogato",
  "Late frío": "20 late frio",
};

// Foto elegida cuando la carpeta tiene varias (mejor composición), y texto alternativo.
export const PRODUCT_PHOTOS: Record<string, { file: string; alt: string }> = {
  "Copa Rosinelda": { file: "P1145962.jpg", alt: "Copa Rosinelda: copa alta con helado de paila, fruta, crema, salsa de fresa y una fresa en la cima" },
  "Copa Tropical": { file: "P1146080.jpg", alt: "Copa Tropical con helado, fruta tropical, crema chantilly, salsa de fresa y dos barquillos" },
  "Copa Amor": { file: "P1146094.jpg", alt: "Copa Amor con bolas de helado de chocolate y fresa, trozos de fresa y dos barquillos" },
  "Copa Mix": { file: "P1146137.jpg", alt: "Copa Mix con helado de mora cubierto de queso rallado, una fresa y un barquillo" },
  "Copa Payaso": { file: "P1146156.jpg", alt: "Copa Payaso: helado con cara de payaso y cono de galleta sobre base de chocolate" },
  "Banana Split": { file: "P1145977.jpg", alt: "Banana Split con tres bolas de helado, queso rallado, salsa de mora y fresas en un bote metálico" },
  "Fresas con crema": { file: "P1146045.jpg", alt: "Copa de fresas con crema cubierta de queso rallado y una fresa" },
  "Duraznos con crema": { file: "P1146166.jpg", alt: "Copa de duraznos con crema chantilly y una fresa encima" },
  "Ensalada de frutas": { file: "P1144718.jpg", alt: "Ensalada de frutas en bol de vidrio con queso rallado y fresas" },
  "Copa Frisky": { file: "P1145865.jpg", alt: "Copa Frisky alta con helado, fruta picada, queso rallado y salsa de fresa" },
  "Frozen de sabores": { file: "P1144761.jpg", alt: "Dos jarras de frozen con crema batida y salsa de chocolate" },
  "Granizados de sabores": { file: "P1146120 Granizados de sabores.jpg", alt: "Granizado azul violeta en copa alta con una pajilla y una cuchara" },
  "Granizado natural": { file: "P1146110 Granizados de sabores.jpg", alt: "Granizado natural en jarra con capas de fruta, crema y una fresa" },
  "Helados de palo": { file: "P1144726.jpg", alt: "Tres helados de palo de distintos sabores sobre una bandeja blanca" },
  "Sánduches": { file: "P1144827.jpg", alt: "Sánduche club con jamón, queso y lechuga, acompañado de nachos" },
  "Crepes": { file: "P1146006.jpg", alt: "Crepe con fresas, arándanos, salsa de chocolate y una bola de helado de vainilla" },
  "Waffles": { file: "P1145909.jpg", alt: "Waffle con banana, fresas, arándanos y una bola de helado de vainilla" },
  "Desayuno": { file: "P1160659.jpg", alt: "Bandeja de desayuno con huevos revueltos, croissant, jugo de naranja y café" },
  "Afogato": { file: "P1144877.jpg", alt: "Afogato: vaso de café espresso con helado, junto a granos de café y crema" },
  "Late frío": { file: "P1144848.jpg", alt: "Vaso de latte frío con crema y granos de café a un lado" },
};
