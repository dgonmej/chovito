/*
 * The history of Cho Vito with what has been published so far, told from the residents' side: what happened was an
 * injustice and the text says so. Each fact comes from a source in sources.ts (its id goes in «sources»); what is only
 * on record as a complaint by the residents is told as a complaint. Where the sources disagree, the text says so. When the photos and testimonies
 * of the residents arrive, they will go here (and later on, in the dgonmej-api panel).
 */
import type { SourceId } from './sources.ts';

export interface Chapter {
  id: string;
  number: number;
  /** Years it covers, for the index and the chapter header */
  period: string;
  title: string;
  /** Paragraphs of the text, in order */
  body: string[];
  /** The chapter photo; without «img», the gap for the missing one, and its caption says what will go there */
  photo?: ChapterPhoto;
  sources: SourceId[];
}

export interface ChapterPhoto {
  caption: string;
  credit?: string;
  /** Base name in public/img: «sea» -> /img/sea-672.avif, /img/sea-1000.webp… */
  img?: string;
  alt?: string;
  /** Creative Commons licence, if it has one: «CC BY-NC-SA 2.0» */
  license?: string;
  /** Page of the original photo */
  source?: string;
}

/** Photos by arribalasqueluchan! on Flickr (CC BY-NC-SA 2.0), turned into ink on paper: this must be stated and linked */
const flickr = (photo: string, album: string) => ({
  credit: 'arribalasqueluchan!, en blanco y negro',
  license: 'CC BY-NC-SA 2.0',
  source: `https://www.flickr.com/photos/arribalasqueluchan/${photo}/in/album-${album}`,
});
const PRESS_CONFERENCE = '72157631981899671';
const EVICTION = '72157632029185656';

export interface Milestone {
  year: string;
  /** Exact date, if known (for the datetime attribute) */
  date?: string;
  text: string;
}

export const intro = {
  title: 'Cho Vito',
  subtitle: 'La historia de un poblado marinero de Candelaria',
  lead:
    'Entre la playa de Las Caletillas y la central térmica hubo durante más de medio siglo un pueblo marinero levantado a mano por sus familias. ' +
    'Se llamaba Cho Vito. Entre 2008 y 2012, en nombre de la Ley de Costas, el Estado sacó a sus vecinos a la fuerza y derribó sus casas, ' +
    'mientras en otras orillas la misma ley se aplicaba con otra vara de medir. Esta es su historia, contada del lado de quienes lo perdieron todo.',
};

export const chapters: Chapter[] = [
  {
    id: 'el-mar',
    number: 1,
    period: 'De la posguerra a los años sesenta',
    title: 'El mar y las primeras casas',
    body: [
      'Las primeras casas de Cho Vito se levantaron a pie de costa, en el litoral de Candelaria, en los años de la posguerra y de los cincuenta. Las crónicas no coinciden en la fecha exacta, pero todas hablan de un poblado hecho poco a poco, casa a casa, por familias que vivían del mar o que encontraron allí su sitio junto a él.',
      'Llegó a tener treinta y una casas. Eran casas humildes, hechas con el trabajo de varias generaciones: para unas familias, el hogar de todo el año; para otras, el sitio de los fines de semana y los veranos junto al mar.',
    ],
    photo: {
      caption: 'Las casas que quedaban sobre el callao, el 11 de noviembre de 2012.',
      img: 'sea',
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
      'Durante décadas, Cho Vito fue un pueblo como tantos de la costa canaria: casas bajas, barcas, la orilla a unos pasos de la puerta. Sus vecinos tenían agua y luz, pagaban sus impuestos y guardaban escrituras, cédulas de habitabilidad y recibos de la contribución. Para la Administración existían a la hora de cobrar; dejaron de existir cuando hubo que defender sus casas.',
      'De esa vida cotidiana se ha publicado poco. Es la parte que mejor pueden contar quienes la vivieron, y la que esta web irá recogiendo con sus fotos y sus recuerdos.',
    ],
    photo: {
      caption: 'Dos vecinos llevan una tabla por la orilla, el 11 de noviembre de 2012.',
      img: 'life',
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
      'En 1988 se aprobó la Ley de Costas, que declara de dominio público la franja más próxima al mar. Para saber hasta dónde llega esa franja, el Estado traza una línea, el deslinde. Según los vecinos, el deslinde de 1969 dejaba sus casas fuera; el de 2001, trazado de nuevo, las metió dentro.',
      'Su destino se decidió lejos de allí y sin contar con ellos. En 1998, el convenio de obras en la costa entre el Gobierno central y el de Canarias incluyó un paseo y la demolición de Cho Vito. Los vecinos no lo supieron hasta años después, al conocer el Plan General de Candelaria.',
    ],
    sources: ['tw-2021', 'da-2012-noviembre', 'da-2012-octubre'],
  },
  {
    id: 'la-lucha',
    number: 4,
    period: '2005 – 2012',
    title: 'La lucha de los vecinos',
    body: [
      'Los vecinos no se rindieron. Recurrieron el deslinde en los tribunales, llevaron su caso a la Comisión de Peticiones del Parlamento Europeo y viajaron a Bruselas. Hubo concentraciones, pancartas y, en los últimos días, una huelga de hambre. Cho Vito llenó páginas de periódicos y se convirtió en un símbolo para todos los pueblos de la costa canaria amenazados por la misma ley.',
      'Denunciaron también la doble vara de medir: mientras se iba a por sus casas humildes, en la misma costa seguían en pie hoteles, urbanizaciones y chalets con piscina dentro del dominio público. No pedían privilegios; pedían que la ley fuera igual para todos.',
      'En 2011, la Audiencia Nacional dio la razón a la Administración. En mayo de 2012, el Tribunal Supremo ni siquiera estudió su recurso: sus casas no valían lo bastante para llegar al mínimo que se exigía. La modestia de los vecinos les cerró la última puerta.',
    ],
    photo: {
      caption: 'Vecinos cuelgan una pancarta en el muro del paseo, el 11 de noviembre de 2012.',
      img: 'struggle',
      alt: 'Vecinos cuelgan en un muro de piedra una pancarta: «¡No a los derribos! Salvemos nuestras costas».',
      ...flickr('8175568507', PRESS_CONFERENCE),
    },
    sources: ['rebelion-2008', 'eldiario-2012-mayo', 'da-2012-octubre', 'eldiario-2012-noviembre'],
  },
  {
    id: 'los-derribos',
    number: 5,
    period: '2008 – 2012',
    title: 'Los derribos',
    body: [
      'El 7 de octubre de 2008, Cho Vito amaneció tomado por fuerzas especiales de la Guardia Civil traídas de Sevilla. Por tierra, por mar y por aire, con un helicóptero y una zodiac, según contaron quienes lo vivieron, se desplegó un operativo desproporcionado contra unas pocas familias. A quienes resistieron en paz los sacaron a rastras. Ese día se desalojó a unas sesenta personas y cayó la mayor parte del poblado: más de una veintena de casas, según las crónicas.',
      'Las últimas familias resistieron cuatro años más. El 16 de noviembre de 2012, antes del amanecer, unos cincuenta agentes del GRS de la Guardia Civil cortaron los accesos y entraron en las casas, algunas a golpe de martillo. Los vecinos denunciaron que no había orden judicial. Sacaron en volandas a mayores y a jóvenes; hubo desmayos, crisis de ansiedad y heridos. Las familias denunciaron golpes incluso a menores: un joven acabó en el hospital y a otro le rompieron dos dedos del pie. Para atender a todos había una sola ambulancia.',
      'Esa misma mañana las máquinas derribaron las últimas ocho o nueve casas, según la crónica. Las familias se quedaron en la calle con lo poco que pudieron sacar. Unas buscaron refugio en casa de familiares y amigos. Una veintena de vecinos se encerró en el salón de plenos del Ayuntamiento de Candelaria, porque no tenía otro sitio donde dormir y para que nadie pudiera mirar hacia otro lado. Pasaron allí cuatro noches, hasta que el Ayuntamiento les ofreció ayudas al alquiler.',
    ],
    photo: {
      caption: 'Las máquinas en Cho Vito, el 16 de noviembre de 2012.',
      img: 'demolitions',
      alt: 'Una excavadora derriba una casa entre una nube de polvo, ante una fila de agentes de la Guardia Civil.',
      ...flickr('8192144368', EVICTION),
    },
    sources: [
      'spi-2008',
      'maspalomas-2008',
      'rebelion-2008',
      'eldiario-2012-desalojo',
      'eldiario-2012-noviembre',
      'da-2012-noviembre',
      'eldiario-2012-encierro',
      'eldiario-2012-acuerdo',
      'da-2022',
    ],
  },
  {
    id: 'hoy',
    number: 6,
    period: 'Desde 2014',
    title: 'Hoy',
    body: [
      'Donde estaba el pueblo hay hoy un paseo peatonal de unos 225 metros, terminado en 2014. Costó en torno a 924.000 euros. Termina en los muros de la central y, según la prensa, apenas tiene uso.',
      'Medio año después del último derribo, en mayo de 2013, se reformó la Ley de Costas. La reforma sacó del dominio público doce núcleos de las costas del Mediterráneo y de Galicia, y dio a Formentera un deslinde propio. Ningún pueblo canario entró en esa lista. En el Parlamento de Canarias se recordó a Cho Vito para denunciar el agravio: lo que se negó a sus familias se concedió a otros. En 2022, el Estado traspasó a Canarias las competencias de costas. Para Cho Vito, ya era tarde.',
      'Años después, las familias seguían esperando las viviendas que se les prometieron cerca de allí. Cho Vito no se olvida: su nombre vuelve cada vez que la Ley de Costas amenaza otro pueblo de las islas.',
    ],
    sources: ['parcan-2013', 'da-2016', 'tw-2021', 'atlantico-2022', 'da-2022'],
  },
];

export const milestones: Milestone[] = [
  { year: '1969', text: 'Primer deslinde de la costa. Según los vecinos, sus casas quedaban fuera.' },
  { year: '1988', date: '1988-07-28', text: 'Se aprueba la Ley de Costas.' },
  { year: '1998', text: 'El convenio de obras en la costa incluye el paseo y la demolición de Cho Vito.' },
  { year: '2001', text: 'Nuevo deslinde: las casas quedan dentro del dominio público.' },
  { year: '2008', date: '2008-10-07', text: 'El 7 de octubre, un gran operativo de la Guardia Civil desaloja el poblado y se derriba la mayor parte de las casas.' },
  { year: '2011', text: 'La Audiencia Nacional da la razón a la Administración.' },
  { year: '2012', date: '2012-05', text: 'El Tribunal Supremo no admite el recurso de los vecinos.' },
  { year: '2012', date: '2012-11-16', text: 'El 16 de noviembre, la Guardia Civil saca a la fuerza a las últimas familias y se derriban sus casas. Hay heridos.' },
  { year: '2012', date: '2012-11-16', text: 'Sin casa, una veintena de vecinos se encierra cuatro noches en el salón de plenos del Ayuntamiento de Candelaria.' },
  { year: '2013', date: '2013-05-29', text: 'La reforma de la Ley de Costas saca del dominio público doce núcleos de otras costas. Ninguno canario.' },
  { year: '2014', text: 'Se termina el paseo peatonal.' },
  { year: '2022', date: '2022-07', text: 'El Estado traspasa a Canarias las competencias de costas.' },
];
