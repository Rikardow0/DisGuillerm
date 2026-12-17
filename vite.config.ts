import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';

const rootDir = import.meta.dirname;

export default defineConfig(() => {
  const isGitHubPages = process.env.GITHUB_PAGES === 'true';
  const isGhBundle = process.env.GH_BUNDLE === 'true';

  return {
    base: isGitHubPages || isGhBundle ? './' : '/',
    plugins: [
      react(),
      tailwindcss(),
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error || isGhBundle) {
            return;
          }
          const distDir = path.resolve(rootDir, 'dist');
          const srcAssets = path.resolve(rootDir, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
          if (isGitHubPages && fs.existsSync(distDir)) {
            fs.writeFileSync(path.resolve(distDir, '.nojekyll'), '');
            const indexHtml = path.resolve(distDir, 'index.html');
            if (fs.existsSync(indexHtml)) {
              fs.copyFileSync(indexHtml, path.resolve(distDir, '404.html'));
            }
          }
        },
      },
    ],
    ...(isGhBundle
      ? {
          build: {
            outDir: 'gh-bundle',
            emptyOutDir: true,
            copyPublicDir: false,
            cssCodeSplit: false,
            rollupOptions: {
              input: path.resolve(rootDir, 'src/main.tsx'),
              output: {
                entryFileNames: 'app.js',
                chunkFileNames: 'chunk-[name].js',
                assetFileNames: (assetInfo: { names?: string[]; name?: string }) => {
                  if (
                    assetInfo.names?.some((n: string) => n.endsWith('.css')) ||
                    assetInfo.name?.endsWith('.css')
                  ) {
                    return 'app.css';
                  }
                  return '[name][extname]';
                },
              },
            },
          },
        }
      : {}),
    // Pre-bundle pre-installed React hook libraries at boot so lazy discovery
    // with HMR disabled cannot split React across mismatched .vite/deps hashes.
    optimizeDeps: {
      include: ['react', 'react-dom', 'react-dom/client', 'lucide-react', 'xlsx'],
    },
    resolve: {
      dedupe: ['react', 'react-dom'],
      alias: {
        '@': path.resolve(rootDir, '.'),
      },
    },
    server: {
      // Allow AI Studio preview and Cloud Run proxy hostnames.
      allowedHosts: true as const,
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
