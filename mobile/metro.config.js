// Lets the app import the web app's shared logic from ../src (recommendations, storage, TMDB client),
// and serves the TMDB proxy (/api/tmdb) from the Expo dev server itself, so the phone only needs to
// reach one address — that also makes `npx expo start --tunnel` work on networks that isolate devices.
const fs = require('fs')
const path = require('path')
const zlib = require('zlib')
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
      // The taste-vector catalog (built by scripts/catalog/build.mjs into ../public/catalog).
      if (request.url && /^\/catalog\/(catalog-v\d+|parents)\.json$/.test(request.url.split('?')[0])) {
        const file = path.join(root, 'public', request.url.split('?')[0])
        if (!fs.existsSync(file)) { response.writeHead(404); response.end(); return }
        // Compressed: the ~15 MB file shrinks to a few MB over the tunnel (the phone decompresses it itself).
        const gzip = /\bgzip\b/.test(request.headers['accept-encoding'] || '')
        response.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': request.url.includes('parents') ? 'no-cache' : 'public, max-age=3600', 'Access-Control-Allow-Origin': '*', ...(gzip ? { 'Content-Encoding': 'gzip', Vary: 'Accept-Encoding' } : {}) })
        const stream = fs.createReadStream(file)
        if (gzip) stream.pipe(zlib.createGzip()).pipe(response); else stream.pipe(response)
        return
      }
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
