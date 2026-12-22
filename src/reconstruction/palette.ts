/*
 * Scene colours, taken from the photos: white lime, green joinery, red and tiled roofs, almost black volcanic stone,
 * ochre earth on the slope, muted scrub greens and the dark blue of the Atlantic.
 * They are 3D material colours (not interface ones), in sRGB.
 */
export const PALETTE = {
  wall: { white: '#f2f0ea', cream: '#ece4d2', grey: '#dcdad4', pink: '#e9b9b0', ochre: '#dcb98a', blue: '#c3dde4' },
  plinthGreen: '#2f7a4c',
  plinthOchre: '#b5793f',
  /** Joinery: almost all green */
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

  basalt: '#3f3a35',
  basaltWet: '#1b1b1a',
  lavaStone: '#6d6054',
  blackSand: '#3d3a37',
  pebble: '#6a635b',
  earth: '#94744f',
  earthLight: '#ad8e62',
  earthDark: '#6e5a44',
  scrubGround: '#6f6449',
  path: '#c4b9a5',
  asphalt: '#4a4a48',
  /** The cut of the block */
  cut: '#4a4036',
  seabed: '#1d2b2f',

  shrubs: ['#66753f', '#788349', '#596a39', '#8b8d58', '#97905e', '#64713f'],
  trees: ['#6a7f38', '#788b40', '#5f7533', '#869548'],
  palm: '#6d8040',
  palmDry: '#9a7f52',
  grass: ['#b99a5b', '#c7ab6c', '#a88a50', '#9c8f55'],
  agave: '#7d9a86',
  clay: '#a9603f',
  /** The wall of the palm tree road */
  roadWall: '#e0c98d',
  trunk: '#6b5a45',

  waterDeep: '#0a3049',
  waterMid: '#13506b',
  waterShallow: '#2f8a8f',
  foam: '#f4f3ee',
  sun: '#fff3df',
  skyLight: '#dfe3e2',
  groundLight: '#8a7355',
} as const;
