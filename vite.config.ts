/// <reference types="vitest/config" />
import { defineConfig, loadEnv, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

/** In development, serve the API (server/app.ts) from the Vite dev server itself. */
function apiDevServer(): Plugin {
  return {
    name: 'api-dev-server',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        if (!req.url?.startsWith('/api/')) return next()
        try {
          const { default: app } = await server.ssrLoadModule('/server/app.ts')
          const { getRequestListener } = await import('@hono/node-server')
          await getRequestListener(app.fetch)(req, res)
        } catch (err) {
          next(err)
        }
      })
    },
  }
}

export default defineConfig(({ mode }) => {
  // Make .env values (MONGODB_URI, SESSION_SECRET, …) available to the dev API.
  // Only VITE_* variables are ever exposed to the browser.
  Object.assign(process.env, loadEnv(mode, process.cwd(), ''))

  return {
    plugins: [react(), tailwindcss(), apiDevServer()],
    test: {
      environment: 'node',
      include: ['src/**/*.test.ts', 'server/**/*.test.ts'],
      testTimeout: 60_000,
      hookTimeout: 120_000,
    },
    build: { chunkSizeWarningLimit: 700 },
  }
})
