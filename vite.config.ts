import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  optimizeDeps: {
    include: [
      'react',
      'react-dom',
      'react-dom/client',
      'react/jsx-runtime',
      'react/jsx-dev-runtime',
      'lucide-react',
      'd3',
      'firebase/app',
      'firebase/auth',
    ],
  },
  server: {
    port: Number(process.env.PORT || 3000),
    host: '0.0.0.0',
    strictPort: true,
    // Required for Zo Site / reverse-proxy dev previews; dev server only.
    allowedHosts: true,
    hmr: false,
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    target: 'es2022',
    // Disabled by default in production to avoid shipping original source; set VITE_SOURCEMAP=true to debug.
    sourcemap: process.env.VITE_SOURCEMAP === 'true',
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            {
              name: 'vendor-react',
              test: /node_modules[\\/](react|react-dom|scheduler)[\\/]/,
              priority: 30,
            },
            {
              name: 'vendor-firebase',
              test: /node_modules[\\/](firebase|@firebase)[\\/]/,
              priority: 25,
            },
            {
              name: 'vendor-d3',
              test: /node_modules[\\/](d3|d3-[^\\/]+|internmap|delaunator|robust-predicates)[\\/]/,
              priority: 20,
            },
            {
              name: 'vendor-lucide',
              test: /node_modules[\\/]lucide-react[\\/]/,
              priority: 20,
            },
            {
              name: 'vendor-three',
              test: /node_modules[\\/]three[\\/]/,
              priority: 20,
            },
            {
              name: 'vendor-force-graph',
              test: /node_modules[\\/](3d-force-graph|three-forcegraph|three-render-objects|three-spritetext|force-graph|d3-force-3d|kapsule|ngraph\.[^\\/]+|accessor-fn|index-array-by|tinycolor2)[\\/]/,
              priority: 15,
            },
          ],
        },
      },
    },
  },
});
