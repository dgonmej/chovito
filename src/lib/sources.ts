/*
 * Lo publicado sobre Cho Vito que usa esta web. Se enlaza, no se copia. «kind» separa la información de la
 * opinión y de los textos de parte, para que quien lee sepa qué está leyendo.
 */
export interface Source {
  title: string;
  outlet: string;
  /** Fecha de publicación (AAAA-MM-DD) */
  date: string;
  url: string;
  kind: 'noticia' | 'opinión' | 'asociación' | 'diario de sesiones';
  lang?: 'en';
}

export const sources = {
  'linares-2008': {
    title: 'Cho Vito y la aplicación de la ley de costas',
    outlet: 'Canarias Ahora (elDiario.es)',
    date: '2008-10-07',
    url: 'https://www.eldiario.es/canariasahora/opinion/cho-vito-aplicacion-ley-costas_132_5433460.html',
    kind: 'opinión',
  },
  'spi-2008': {
    title: 'Bulldozers start to demolish illegal homes in Tenerife',
    outlet: 'Spanish Property Insight',
    date: '2008-10-08',
    url: 'https://www.spanishpropertyinsight.com/2008/10/08/bulldozers-start-to-demolish-illegal-homes-in-tenerife/',
    kind: 'noticia',
    lang: 'en',
  },
  'maspalomas-2008': {
    title: 'La pesadilla de Cho Vito',
    outlet: 'Maspalomas Ahora (carta de un lector)',
    date: '2008-10-09',
    url: 'https://maspalomasahora.com/archive/7907/la-pesadilla-de-cho-vito',
    kind: 'opinión',
  },
  'rebelion-2008': {
    title: '«Cho Vito es dignidad»',
    outlet: 'Rebelión (publicado antes en Diagonal)',
    date: '2008-10-22',
    url: 'https://rebelion.org/cho-vito-es-dignidad/',
    kind: 'opinión',
  },
  'eldiario-2012-mayo': {
    title: 'El Supremo dice su última palabra sobre Cho Vito',
    outlet: 'Canarias Ahora (elDiario.es)',
    date: '2012-05-21',
    url: 'https://www.eldiario.es/canariasahora/politica/supremo-ultima-palabra-cho-vito_1_5349628.html',
    kind: 'noticia',
  },
  'da-2012-octubre': {
    title: 'Cho Vito no se rinde y pedirá reabrir su caso',
    outlet: 'Diario de Avisos',
    date: '2012-10-13',
    url: 'https://www.diariodeavisos.com/2012/10/cho-vito-se-rinde-pedira-reabrir-su-caso/',
    kind: 'noticia',
  },
  'eldiario-2012-noviembre': {
    title: 'Cho Vito ya es historia',
    outlet: 'Canarias Ahora (elDiario.es)',
    date: '2012-11-16',
    url: 'https://www.eldiario.es/canariasahora/politica/cho-vito-historia_1_5496164.html',
    kind: 'noticia',
  },
  'eldiario-2012-desalojo': {
    title: 'La Guardia Civil inicia el desalojo del poblado marinero de Cho Vito (Tenerife)',
    outlet: 'Canarias Ahora (elDiario.es), con Europa Press',
    date: '2012-11-16',
    url: 'https://www.eldiario.es/canariasahora/politica/guardia-civil-cho-vito-tenerife_1_5495773.html',
    kind: 'noticia',
  },
  'eldiario-2012-encierro': {
    title: 'Los desalojados de Cho Vito se encierran en el Ayuntamiento',
    outlet: 'Canarias Ahora (elDiario.es)',
    date: '2012-11-17',
    url: 'https://www.eldiario.es/canariasahora/politica/desalojados-cho-vito-encierran-ayuntamiento_1_5497684.html',
    kind: 'noticia',
  },
  'eldiario-2012-acuerdo': {
    title: 'Vecinos de Cho Vito y Ayuntamiento de Candelaria pactan ayudas al alquiler y posibilidad de construir junto al barrio',
    outlet: 'Canarias Ahora (elDiario.es), con Europa Press',
    date: '2012-11-19',
    url: 'https://www.eldiario.es/canariasahora/politica/vecinos-cho-vito-ayuntamiento-candelaria_1_5499538.html',
    kind: 'noticia',
  },
  'parcan-2013': {
    title: 'Comparecencia sobre la reforma de la Ley de Costas y los núcleos tradicionales del litoral',
    outlet: 'Parlamento de Canarias, Diario de Sesiones n.º 83',
    date: '2013-06-12',
    url: 'https://www.parcan.es/pub/ds.py/2013/83/5/',
    kind: 'diario de sesiones',
  },
  'atlantico-2022': {
    title: 'La transferencia de las competencias de Costas puede ser la solución para más de 150.000 canarios',
    outlet: 'Atlántico Hoy',
    date: '2022-07-27',
    url: 'https://www.atlanticohoy.com/politica/transferencia-competencias-ley-costas-solucion-canarias_1506743_102.html',
    kind: 'noticia',
  },
  'da-2012-noviembre': {
    title: 'Cho Vito cae bajo los golpes de las excavadoras',
    outlet: 'Diario de Avisos',
    date: '2012-11-17',
    url: 'https://www.diariodeavisos.com/2012/11/cho-vito-denuncia-demolicion-ante-guardia-civil-porque-habia-orden-judicial/',
    kind: 'noticia',
  },
  'aeplc-2014': {
    title: 'Cho Vito: los ecos de una demolición',
    outlet: 'El Espíritu de Cho Vito (Asociación Europea de Perjudicados por la Ley de Costas)',
    date: '2014-11-03',
    url: 'https://elespritudechovito.blogspot.com/2014/11/cho-vito-los-ecos-de-una-demolicion.html',
    kind: 'asociación',
  },
  'da-2016': {
    title: 'Reaparece el espíritu de Cho Vito',
    outlet: 'Diario de Avisos',
    date: '2016-03-28',
    url: 'https://diariodeavisos.elespanol.com/2016/03/reaparece-espiritu-cho-vito/',
    kind: 'noticia',
  },
  'tw-2021': {
    title: 'Cho Vito is still waiting',
    outlet: 'Tenerife Weekly (a partir de El Día)',
    date: '2021-11-15',
    url: 'https://tenerifeweekly.com/2021/11/15/cho-vito-is-still-waiting',
    kind: 'noticia',
    lang: 'en',
  },
  'da-2022': {
    title: 'Cho Vito: 10 años de la desaparición bajo las palas',
    outlet: 'Diario de Avisos',
    date: '2022-11-16',
    url: 'https://diariodeavisos.elespanol.com/2022/11/cho-vito/',
    kind: 'noticia',
  },
} satisfies Record<string, Source>;

export type SourceId = keyof typeof sources;

/** Las fuentes de más antigua a más reciente */
export const sourceList = (Object.entries(sources) as [SourceId, Source][]).sort(([, a], [, b]) => a.date.localeCompare(b.date));

const months = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
/** «13 de octubre de 2012» */
export const longDate = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number);
  return `${d} de ${months[m - 1]} de ${y}`;
};
