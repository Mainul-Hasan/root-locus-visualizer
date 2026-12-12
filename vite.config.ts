import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

/** Keep only the WOFF2 KaTeX fonts (supported by every modern browser) so the single file stays small. */
const katexWoff2Only = (): Plugin => ({
  name: 'katex-woff2-only',
  enforce: 'pre',
  transform(code, id) {
    if (!id.includes('katex') || !id.endsWith('.css')) return null;
    return code.replace(/,\s*url\([^)]+\.woff\)\s*format\(["']woff["']\)/g, '').replace(/,\s*url\([^)]+\.ttf\)\s*format\(["']truetype["']\)/g, '');
  },
});

// Builds to a single self-contained HTML file (dist/index.html) that opens with a double-click.
export default defineConfig({
  base: './',
  plugins: [katexWoff2Only(), react(), tailwindcss(), viteSingleFile()],
  build: { assetsInlineLimit: 100_000_000, cssCodeSplit: false, chunkSizeWarningLimit: 5000 },
});
