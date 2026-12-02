import { defineConfig } from 'astro/config';
import svelte from '@astrojs/svelte';

// Fully static output: Vercel serves it from the edge with no functions needed.
export default defineConfig({
  site: 'https://linewise.pages.dev',
  integrations: [svelte()],
  build: {
    // Lite page must arrive in one round trip, so its CSS is inlined.
    inlineStylesheets: 'always',
  },
  compressHTML: true,
  devToolbar: { enabled: false },
});
