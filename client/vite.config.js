import { fileURLToPath } from 'node:url'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      // Ensure ../shared/schemas.js resolves zod from client/node_modules on Vercel
      zod: fileURLToPath(new URL('./node_modules/zod', import.meta.url)),
    },
  },
  define: {
    'import.meta.env.VITE_FEATURE_LEADERBOARD': JSON.stringify(process.env.VITE_FEATURE_LEADERBOARD || 'true'),
  },
  build: {
    outDir: 'dist',
    modulePreload: {
      resolveDependencies: (_filename, deps) =>
        deps.filter((dep) => !dep.includes('three-') && !dep.includes('recharts-')),
    },
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            {
              name: 'react-vendor',
              test: /node_modules[\\/](?:react|react-dom|react-router|react-router-dom|scheduler)[\\/]/,
              priority: 30,
            },
            {
              name: 'three-addons',
              test: /node_modules[\\/]three[\\/]examples[\\/]/,
              maxSize: 400000,
              priority: 27,
            },
            {
              name: 'three-vendor',
              test: /node_modules[\\/]three[\\/]/,
              maxSize: 400000,
              priority: 26,
            },
            {
              name: 'three-r3f',
              test: /node_modules[\\/](?:@react-three|three-stdlib|troika-|suspend-react)/,
              maxSize: 400000,
              priority: 25,
            },
            {
              name: 'recharts-vendor',
              test: /node_modules[\\/](?:recharts|d3-|victory-vendor)[\\/]/,
              priority: 20,
            },
            {
              name: 'motion-vendor',
              test: /node_modules[\\/]framer-motion[\\/]/,
              priority: 15,
            },
            {
              name: 'icons-vendor',
              test: /node_modules[\\/]lucide-react[\\/]/,
              priority: 12,
            },
            {
              name: 'vendor',
              test: /node_modules[\\/]/,
              maxSize: 450000,
              priority: 10,
            },
          ],
        },
      },
    },
  },
  server: {
    port: 5173,
    host: '0.0.0.0',
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:5000',
        changeOrigin: true,
        secure: false,
        configure: (proxy) => {
          proxy.removeAllListeners('error')
          proxy.on('error', (err, _req, res) => {
            if (res && !res.headersSent && typeof res.writeHead === 'function') {
              res.writeHead(503, { 'Content-Type': 'application/json' })
              res.end(
                JSON.stringify({
                  success: false,
                  message:
                    err.code === 'ECONNREFUSED'
                      ? 'Backend server is starting up on port 5000. Please wait a moment and retry.'
                      : 'Proxy connection error while contacting backend.',
                })
              )
            }
          })
        },
      },
    },
  },
})
