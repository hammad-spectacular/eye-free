'use strict'

/**
 * tt2 — local dev wrapper (port 4012).
 *
 * Mirrors the standalone dev server but is the explicit "wrapper" entry point
 * used for browser verification with shared The Eye assets and nav.
 *
 *   node timetable/tt2/dev-wrapper.js      ->   http://127.0.0.1:4012/tt2/
 */

const express = require('express')
const path = require('path')
const { createFileStore } = require('./store')
const { createTt2Router } = require('./routes')

const PORT = Number(process.env.TT2_WRAPPER_PORT) || 4012
const HOST = process.env.TT2_HOST || '127.0.0.1'

function createWrapperApp(opts = {}) {
  const store = createFileStore({ persistPath: opts.persistPath || null })
  const app = express()
  app.use(express.json())

  const devIdentity = {
    id: 'dev-admin',
    role: 'admin',
    name: 'Development Admin',
    is_first_login: false,
    tenant_id: process.env.TT2_DEV_TENANT_ID || 'dev',
    token: ''
  }
  app.get('/api/auth/me', (req, res) => res.json({ ok: true, data: devIdentity }))
  app.post('/api/auth/logout', (req, res) => res.json({ ok: true }))

  let pool = null
  try { pool = require('../../db') } catch (_) {}
  app.use('/api/tt2', createTt2Router({ store, devAuth: true, pool }))

  app.use('/api', (err, req, res, next) => {
    if (res.headersSent) return next(err)
    console.error('[tt2 wrapper] API error:', err)
    res.status(err.status || 500).json({ error: err.message || 'Internal server error' })
  })
  app.use('/api', (req, res) => {
    res.status(404).json({ error: `Cannot ${req.method} ${req.originalUrl}` })
  })

  const uiDir = path.join(__dirname, 'public')
  const configDir = path.join(__dirname, 'config')
  const sharedDir = path.join(__dirname, '..', '..', 'public')
  app.use('/tt2/config', express.static(configDir))
  app.use('/config', express.static(configDir))
  app.use('/tt2', express.static(uiDir))
  app.use('/', express.static(uiDir))
  app.use('/', express.static(sharedDir))

  return app
}

function start() {
  const app = createWrapperApp({ persistPath: path.join(__dirname, 'dev-state.json') })
  return new Promise(resolve => {
    const server = app.listen(PORT, HOST, () => {
      console.log(`tt2 timetable dev wrapper: http://localhost:${PORT}/tt2/`)
      console.log(`  (bound to ${HOST}:${PORT}; data: timetable/tt2/dev-state.json)`)
      resolve(server)
    })
  })
}

if (require.main === module) {
  start().catch(err => {
    console.error('Failed to start tt2 dev wrapper:', err)
    process.exitCode = 1
  })
}

module.exports = { createWrapperApp, start }
