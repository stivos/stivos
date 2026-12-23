import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';

const script = fileURLToPath(new URL('./scripts/optimize-images.mjs', import.meta.url));
const optimized = spawnSync(process.execPath, [script], { stdio: 'inherit' });
if (optimized.status !== 0) {
  throw new Error('Could not optimize product images');
}

// Canonical URLs and the sitemap use this origin.
export default defineConfig({
  site: 'https://stivos.vercel.app',
  output: 'static',
  trailingSlash: 'always',
  redirects: {
    '/shop/home-prints/': '/shop/wall-art/',
  },
  integrations: [sitemap()],
  build: {
    format: 'directory',
  },
});
