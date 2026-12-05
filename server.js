/**
 * Entry point for hosts that run `node server.js` directly (legacy/Railway
 * fallback) and for Vercel's Express entrypoint detection.
 *
 * The Express app is built by serverg.js. Requiring it is enough to boot the
 * persistent server locally/on Render/Railway — serverg.js calls startServer()
 * itself whenever VERCEL is not set. On Vercel, serverg.js skips listening and
 * we simply export the app so it can be mounted as a serverless function.
 */
const express = require('express') // marks this file as the Express entrypoint for Vercel's detector
const { app } = require('./serverg.js')

module.exports = app
