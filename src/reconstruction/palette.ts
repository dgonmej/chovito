/*
 * Colores de la escena, tomados de la foto: cal blanca, azoteas rojas y de teja, piedra volcánica casi negra,
 * tierra ocre de la ladera, verdes apagados del matorral y el azul oscuro del Atlántico.
 * Son colores de materiales 3D (no de la interfaz), en sRGB.
 */
export const PALETTE = {
  wall: { white: '#f2f0ea', cream: '#ece4d2', grey: '#dcdad4', pink: '#e9b9b0', ochre: '#e2cfa6' },
  plinth: ['#3f6b4a', '#2f5a6e', '#7d7a72', '#f2f0ea', '#4d7a57'],
  door: ['#2f5d3a', '#2b4f6e', '#5a3b26', '#2f6b66', '#3d6b2f', '#7a2e25'],
  glass: '#1a1f24',
  roofRed: '#b24a37',
  roofTile: '#b85a3c',
  roofGrey: '#a8a49b',
  roofWhite: '#e6e2d8',
  concrete: '#b4afa5',
  concreteDark: '#8d887f',
  metal: '#26292b',

  basalt: '#35322e',
  basaltWet: '#1b1b1a',
  lavaShelf: '#3a3734',
  blackSand: '#262524',
  earth: '#94795a',
  earthLight: '#b29a77',
  earthDark: '#6e5a44',
  scrubGround: '#6f6449',
  path: '#c4b9a5',
  asphalt: '#4a4a48',
  seabed: '#1d2b2f',

  shrubs: ['#5c6b3c', '#6f7a48', '#4f5e36', '#7d8257', '#8a8a62', '#5a6640'],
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
