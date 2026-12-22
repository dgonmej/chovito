/*
 * Builds the 3D reconstruction as a standalone module for any site: npm run build:3d
 * Outputs dist-reconstruction/chovito-3d.js (ES module with Three.js bundled, no other dependencies).
 */
import { defineConfig } from 'vite';

export default defineConfig({
  publicDir: false,
  build: {
    outDir: 'dist-reconstruction',
    emptyOutDir: true,
    target: 'es2022',
    lib: {
      entry: 'src/reconstruction/index.ts',
      formats: ['es'],
      fileName: () => 'chovito-3d.js',
    },
  },
});
