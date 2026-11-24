// Lets the app import the web app's shared logic from ../src (recommendations, storage, TMDB client),
// and serves the TMDB proxy (/api/tmdb) from the Expo dev server itself, so the phone only needs to
// reach one address — that also makes `npx expo start --tunnel` work on networks that isolate devices.
const fs = require('fs')
const path = require('path')
const { getDefaultConfig } = require('expo/metro-config')

const root = path.resolve(__dirname, '..')

// Server-side only: read the TMDB credentials from the repo's .env.local (never bundled into the app).
function loadTmdbEnv() {
  for (const file of ['.env.local', '.env']) {
    const full = path.join(root, file)
    if (!fs.existsSync(full)) continue
    for (const line of fs.readFileSync(full, 'utf8').split('\n')) {
      const match = line.match(/^\s*([A-Z_]+)\s*=\s*(.*)\s*$/)
      if (!match) continue
      const [, key, rawValue] = match
      const value = rawValue.replace(/^['"]|['"]$/g, '')
      if (key === 'TMDB_READ_ACCESS_TOKEN' || key === 'VITE_TMDB_READ_ACCESS_TOKEN') process.env.TMDB_READ_ACCESS_TOKEN ||= value
      if (key === 'TMDB_API_KEY' || key === 'VITE_TMDB_API_KEY') process.env.TMDB_API_KEY ||= value
    }
  }
}
loadTmdbEnv()

const config = getDefaultConfig(__dirname)
config.watchFolders = [path.resolve(__dirname, '../src')]
config.resolver.nodeModulesPaths = [path.resolve(__dirname, 'node_modules')]

const tmdbHandler = import(path.join(root, 'api/tmdb.js')).then(module => module.default)
const expoEnhance = config.server?.enhanceMiddleware
config.server = {
  ...config.server,
  enhanceMiddleware: (middleware, server) => {
    const base = expoEnhance ? expoEnhance(middleware, server) : middleware
    return (request, response, next) => {
      if (request.url && request.url.startsWith('/api/tmdb')) {
        tmdbHandler.then(handler => handler(request, response)).catch(error => {
          response.writeHead(500, { 'Content-Type': 'application/json' })
          response.end(JSON.stringify({ error: String(error?.message || error) }))
        })
        return
      }
      return base(request, response, next)
    }
  },
}

module.exports = config
