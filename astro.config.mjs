// @ts-check
import { defineConfig } from 'astro/config';

import tailwindcss from '@tailwindcss/vite';
import react from '@astrojs/react';
import keystatic from '@keystatic/astro';
import { mediaServer } from './keystatic/media-server.mjs';

// Keystatic (back-office sur /keystatic) et son téléversement de médias ne
// sont chargés qu'avec `astro dev` : en mode "local", ils écrivent dans les
// fichiers du projet, ce qui n'a de sens que sur ta machine. Le site publié
// reste 100 % statique, sans adaptateur.
const isDev = process.argv.includes('dev');

// https://astro.build/config
export default defineConfig({
  // Adresse du site en production : balises canonical, hreflang, sitemap
  site: 'https://www.matthiasbenoit.fr',
  prefetch: false, // Disable prefetching to avoid conflicts with Barba.js
  integrations: isDev ? [react(), keystatic()] : [],
  vite: {
    plugins: [tailwindcss(), ...(isDev ? [mediaServer()] : [])]
  }
});
