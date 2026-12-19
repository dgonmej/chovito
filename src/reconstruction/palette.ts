/*
 * Colores de la escena, tomados de las fotos: cal blanca, carpintería verde, azoteas rojas y de teja, piedra volcánica casi negra,
 * tierra ocre de la ladera, verdes apagados del matorral y el azul oscuro del Atlántico.
 * Son colores de materiales 3D (no de la interfaz), en sRGB.
 */
export const PALETTE = {
  wall: { white: '#f2f0ea', cream: '#ece4d2', grey: '#dcdad4', pink: '#e9b9b0', ochre: '#dcb98a', blue: '#c3dde4' },
  plinthGreen: '#2f7a4c',
  plinthOchre: '#b5793f',
  /** Carpintería: casi toda verde */
  door: ['#1f6b3f', '#2a7a4a', '#1d5c38', '#256b45'],
  wood: '#7b5a3c',
  glass: '#1a1f24',
  roofRed: '#b24a37',
  roofTile: '#b85a3c',
  roofTin: '#a53d2e',
  roofGreen: '#86a98c',
  roofGrey: '#a8a49b',
  roofWhite: '#e6e2d8',
  concrete: '#b4afa5',
  concreteDark: '#8d887f',
  metal: '#26292b',

  basalt: '#35322e',
  basaltWet: '#1b1b1a',
  lavaStone: '#6d6054',
  blackSand: '#262524',
  pebble: '#55504a',
  earth: '#94795a',
  earthLight: '#b29a77',
  earthDark: '#6e5a44',
  scrubGround: '#6f6449',
  path: '#c4b9a5',
  asphalt: '#4a4a48',
  ridge: '#67694c',
  seabed: '#1d2b2f',

  shrubs: ['#4c5b30', '#5d683a', '#42512c', '#6c7146', '#76754f', '#4b5733'],
  trees: ['#3f5a2c', '#4a6533', '#36502a', '#55703a'],
  palm: '#4f6b2c',
  trunk: '#6b5a45',

  waterDeep: '#071a2b',
  waterMid: '#0f2f48',
  waterShallow: '#1f4f5f',
  foam: '#f4f6f6',
  fog: '#b9c4c9',
  sun: '#fff3df',
  skyLight: '#c5d6e4',
  groundLight: '#6b5a44',
} as const;
