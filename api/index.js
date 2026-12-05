/**
 * Vercel serverless entry point for The Eye.
 *
 * serverg.js builds the full Express app (all routes, middleware, static
 * files). On Vercel it is imported here instead of run directly, so no port
 * is bound — see the `if (!process.env.VERCEL)` guard in serverg.js.
 *
 * The table-creation DDL (createTables) is run once per function instance,
 * lazily on the first request, and shared across concurrent cold requests.
 * Local dev and Render are unaffected: they run `node serverg.js`, which
 * still calls startServer() -> createTables() -> app.listen().
 */

const { app, createTables } = require('../serverg.js')

let readyPromise = null

function ensureReady() {
  if (!readyPromise) {
    readyPromise = createTables().catch((err) => {
      // Allow a later request to retry if init failed (e.g. cold DB).
      readyPromise = null
      throw err
    })
  }
  return readyPromise
}

module.exports = async (req, res) => {
  try {
    await ensureReady()
  } catch (err) {
    console.error('[vercel] database init failed:', err)
    if (!res.headersSent) {
      res.status(500).json({ error: 'Service is still starting. Please retry.' })
    }
    return
  }
  app(req, res)
}
