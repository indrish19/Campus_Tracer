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
