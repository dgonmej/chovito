/*
 * La historia de Cho Vito con lo publicado hasta ahora. Cada dato sale de una fuente de sources.ts (su id va
 * en «sources»). Donde las fuentes no coinciden, el texto lo dice. Cuando lleguen las fotos y los testimonios
 * de los vecinos, irán aquí (y más adelante, en el panel de dgonmej-api).
 */
import type { SourceId } from './sources.ts';

export interface Chapter {
  id: string;
  number: number;
  /** Años que cubre, para el índice y la cabecera del capítulo */
  period: string;
  title: string;
  /** Párrafos del texto, en orden */
  body: string[];
  /** La foto del capítulo; sin «img», el hueco de la que falta, y su pie dice qué irá en él */
  photo?: ChapterPhoto;
  sources: SourceId[];
}

export interface ChapterPhoto {
  caption: string;
  credit?: string;
  /** Nombre base en public/img: «mar» -> /img/mar-672.avif, /img/mar-1000.webp… */
  img?: string;
  alt?: string;
  /** Licencia Creative Commons, si la tiene: «CC BY-NC-SA 2.0» */
  license?: string;
  /** Página de la foto original */
  source?: string;
}

/** Fotos de arribalasqueluchan! en Flickr (CC BY-NC-SA 2.0), pasadas a tinta sobre papel: hay que decirlo y enlazar */
const flickr = (photo: string, album: string) => ({
  credit: 'arribalasqueluchan!, en blanco y negro',
  license: 'CC BY-NC-SA 2.0',
  source: `https://www.flickr.com/photos/arribalasqueluchan/${photo}/in/album-${album}`,
});
const PRESS_CONFERENCE = '72157631981899671';
const EVICTION = '72157632029185656';

export interface Milestone {
  year: string;
  /** Fecha exacta, si se conoce (para el atributo datetime) */
  date?: string;
  text: string;
}

export const intro = {
  title: 'Cho Vito',
  subtitle: 'La historia de un poblado marinero de Candelaria',
  lead:
    'Entre la playa de Las Caletillas y la central térmica hubo durante más de medio siglo un pequeño poblado junto al mar. ' +
    'Se llamaba Cho Vito. Entre 2008 y 2012 sus casas fueron derribadas en aplicación de la Ley de Costas. ' +
    'Esta es su historia, contada con calma y con lo que se ha publicado sobre ella.',
};

export const chapters: Chapter[] = [
  {
    id: 'el-mar',
    number: 1,
    period: 'De la posguerra a los años sesenta',
    title: 'El mar y las primeras casas',
    body: [
      'Las primeras casas de Cho Vito se levantaron a pie de costa, en el litoral de Candelaria, en los años de la posguerra y de los cincuenta. Las crónicas no coinciden en la fecha exacta, pero todas hablan de un poblado hecho poco a poco, casa a casa, por familias que vivían del mar o que encontraron allí su sitio junto a él.',
      'Llegó a tener treinta y una casas. Algunas eran la vivienda de todo el año; otras, las de los fines de semana y los veranos.',
    ],
    photo: {
      caption: 'Las casas que quedaban sobre el callao, el 11 de noviembre de 2012.',
      img: 'mar',
      alt: 'Las casas blancas de Cho Vito escalonadas sobre la playa de callaos, con palmeras en la ladera y la central térmica al fondo.',
      ...flickr('8175568632', PRESS_CONFERENCE),
    },
    sources: ['spi-2008', 'aeplc-2014', 'eldiario-2012-mayo', 'linares-2008'],
  },
  {
    id: 'la-vida',
    number: 2,
    period: 'Décadas de vida junto al mar',
    title: 'La vida en Cho Vito',
    body: [
      'Durante décadas, Cho Vito fue un lugar como tantos otros de la costa canaria: casas bajas, barcas, la orilla a unos pasos de la puerta. Los vecinos tenían agua y luz, pagaban sus impuestos y, según contaron después, guardaban escrituras, cédulas de habitabilidad y recibos de la contribución.',
      'De esa vida cotidiana se ha publicado poco. Es la parte que mejor pueden contar quienes la vivieron, y la que esta web irá recogiendo con sus fotos y sus recuerdos.',
    ],
    photo: {
      caption: 'Dos vecinos llevan una tabla por la orilla, el 11 de noviembre de 2012.',
      img: 'vida',
      alt: 'Dos hombres llevan una tabla por la orilla, a contraluz, con el mar brillante y un cielo de nubes al fondo.',
      ...flickr('8175556997', PRESS_CONFERENCE),
    },
    sources: ['da-2012-octubre', 'spi-2008'],
  },
  {
    id: 'la-ley',
    number: 3,
    period: '1969 – 2006',
    title: 'La Ley de Costas y el deslinde',
    body: [
      'En 1988 se aprobó la Ley de Costas, que declara de dominio público la franja más próxima al mar. Para saber hasta dónde llega esa franja, el Estado traza una línea, el deslinde. Según los vecinos, el deslinde de 1969 dejaba sus casas fuera; el que se aprobó en 2001 las dejó dentro.',
      'En 1998, el convenio de obras en la costa entre el Gobierno central y el de Canarias incluyó un proyecto de paseo y la demolición de Cho Vito. Los vecinos dicen que lo supieron años después, al conocer el Plan General de Candelaria.',
    ],
    sources: ['tw-2021', 'da-2012-noviembre', 'da-2012-octubre'],
  },
  {
    id: 'la-lucha',
    number: 4,
    period: '2005 – 2012',
    title: 'La lucha de los vecinos',
    body: [
      'Los vecinos se organizaron. Recurrieron el deslinde en los tribunales, llevaron su caso a la Comisión de Peticiones del Parlamento Europeo y viajaron a Bruselas. Hubo concentraciones, pancartas y, en los últimos días, una huelga de hambre. La historia de Cho Vito llenó páginas de periódicos, y se convirtió en un símbolo para otros afectados por la Ley de Costas en Canarias.',
      'En 2011, la Audiencia Nacional dio la razón a la Administración. En mayo de 2012, el Tribunal Supremo no admitió el recurso de los vecinos, porque el valor de los terrenos y de las casas no llegaba al mínimo para estudiarlo.',
    ],
    photo: {
      caption: 'Vecinos cuelgan una pancarta en el muro del paseo, el 11 de noviembre de 2012.',
      img: 'lucha',
      alt: 'Vecinos cuelgan en un muro de piedra una pancarta: «¡No a los derribos! Salvemos nuestras costas».',
      ...flickr('8175568507', PRESS_CONFERENCE),
    },
    sources: ['eldiario-2012-mayo', 'da-2012-octubre', 'eldiario-2012-noviembre'],
  },
  {
    id: 'los-derribos',
    number: 5,
    period: '2008 – 2012',
    title: 'Los derribos',
    body: [
      'El 7 de octubre de 2008 llegaron las máquinas. Ese día se desalojó a unas sesenta personas y se derribó la mayor parte del poblado: más de una veintena de casas, según las crónicas.',
      'Las últimas resistieron cuatro años más. El 16 de noviembre de 2012, desde antes del amanecer, los agentes cortaron los accesos y desalojaron a las familias que quedaban. Las crónicas hablan de ocho o de nueve casas. Esa misma mañana se derribaron.',
    ],
    photo: {
      caption: 'Las máquinas en Cho Vito, el 16 de noviembre de 2012.',
      img: 'derribos',
      alt: 'Una excavadora derriba una casa entre una nube de polvo, ante una fila de agentes de la Guardia Civil.',
      ...flickr('8192144368', EVICTION),
    },
    sources: ['spi-2008', 'da-2022', 'eldiario-2012-noviembre', 'da-2012-noviembre'],
  },
  {
    id: 'hoy',
    number: 6,
    period: 'Desde 2014',
    title: 'Hoy',
    body: [
      'Donde estaba el poblado hay hoy un paseo peatonal de unos 225 metros, terminado en 2014. Costó en torno a 924.000 euros. Termina en los muros de la central y, según la prensa, apenas tiene uso.',
      'Años después, las familias seguían esperando las viviendas que se les prometieron cerca de allí. El nombre de Cho Vito sigue apareciendo cada vez que se habla de la Ley de Costas en las islas.',
    ],
    sources: ['da-2016', 'tw-2021', 'da-2022'],
  },
];

export const milestones: Milestone[] = [
  { year: '1969', text: 'Primer deslinde de la costa. Según los vecinos, sus casas quedaban fuera.' },
  { year: '1988', date: '1988-07-28', text: 'Se aprueba la Ley de Costas.' },
  { year: '1998', text: 'El convenio de obras en la costa incluye el paseo y la demolición de Cho Vito.' },
  { year: '2001', text: 'Nuevo deslinde: las casas quedan dentro del dominio público.' },
  { year: '2008', date: '2008-10-07', text: 'El 7 de octubre se derriba la mayor parte del poblado.' },
  { year: '2011', text: 'La Audiencia Nacional da la razón a la Administración.' },
  { year: '2012', date: '2012-05', text: 'El Tribunal Supremo no admite el recurso de los vecinos.' },
  { year: '2012', date: '2012-11-16', text: 'El 16 de noviembre se derriban las últimas casas.' },
  { year: '2014', text: 'Se termina el paseo peatonal.' },
];
