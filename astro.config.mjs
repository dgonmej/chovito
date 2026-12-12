import { defineConfig } from 'astro/config';

// Web estática de chovito.dgonmej.com
export default defineConfig({
  site: 'https://chovito.dgonmej.com',
  trailingSlash: 'always',
  devToolbar: { enabled: false },
});
