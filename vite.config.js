import { defineConfig, loadEnv } from 'vite'
import tmdbHandler from './api/tmdb.js'

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  process.env.TMDB_READ_ACCESS_TOKEN ||= env.TMDB_READ_ACCESS_TOKEN || env.VITE_TMDB_READ_ACCESS_TOKEN
  process.env.TMDB_API_KEY ||= env.TMDB_API_KEY || env.VITE_TMDB_API_KEY

  return {
    plugins: [{
      name: 'local-tmdb-function',
      configureServer(server) {
        server.middlewares.use('/api/tmdb', (request, response) => void tmdbHandler(request, response))
      },
    }],
  }
})
