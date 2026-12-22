import { defineConfig } from 'astro/config';

// Static site for chovito.dgonmej.com
export default defineConfig({
  site: 'https://chovito.dgonmej.com',
  trailingSlash: 'always',
  devToolbar: { enabled: false },
});
