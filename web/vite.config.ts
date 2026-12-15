import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

// `vite build` makes dist/ (static hosting). `SINGLE=1 vite build` inlines everything into one HTML file that opens from disk.
const single = process.env.SINGLE === '1';
export default defineConfig({
  base: './',
  plugins: single ? [viteSingleFile()] : [],
  build: { target: 'es2020', outDir: single ? 'dist-single' : 'dist', chunkSizeWarningLimit: 1200 }
});
