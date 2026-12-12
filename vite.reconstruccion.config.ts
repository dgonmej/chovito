/*
 * Compila la reconstrucción 3D como un módulo suelto para cualquier web: npm run compilar:3d
 * Sale dist-reconstruccion/chovito-3d.js (ES module con Three.js dentro, sin más dependencias).
 */
import { defineConfig } from 'vite';

export default defineConfig({
  publicDir: false,
  build: {
    outDir: 'dist-reconstruccion',
    emptyOutDir: true,
    target: 'es2022',
    lib: {
      entry: 'src/reconstruction/index.ts',
      formats: ['es'],
      fileName: () => 'chovito-3d.js',
    },
  },
});
