'use strict'

const test = require('node:test')
const assert = require('node:assert/strict')
const { createTt2FeatureCheck } = require('../timetable/tt2/feature-check')

function response() {
  return {
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code
      return this
    },
    json(body) {
      this.body = body
      return this
    }
  }
}

test('tt2 feature gate honors the catalogue default when no grant exists', async () => {
  const calls = []
  const middleware = createTt2FeatureCheck({
    async query(sql, params) {
      calls.push({ sql, params })
      return { rows: [{ enabled: true }] }
    }
  })
  const res = response()
  let continued = false

  await middleware({ user: { tenant_id: 'KHATTACK' } }, res, () => { continued = true })

  assert.equal(continued, true)
  assert.deepEqual(calls[0].params, ['KHATTACK', 'timetable'])
  assert.match(calls[0].sql, /COALESCE\(g\.enabled, f\.default_enabled\)/)
})

test('tt2 feature gate respects an explicit disabled grant', async () => {
  const middleware = createTt2FeatureCheck({
    async query() { return { rows: [{ enabled: false }] } }
  })
  const res = response()
  let continued = false

  await middleware({ user: { tenant_id: 'KHATTACK' } }, res, () => { continued = true })

  assert.equal(continued, false)
  assert.equal(res.statusCode, 403)
  assert.match(res.body.error, /not enabled/)
})

test('tt2 feature gate reports database errors instead of failing open', async () => {
  const middleware = createTt2FeatureCheck({
    async query() { throw new Error('database unavailable') }
  })
  const res = response()
  let continued = false
  const originalError = console.error
  console.error = () => {}

  try {
    await middleware({ user: { tenant_id: 'KHATTACK' } }, res, () => { continued = true })
  } finally {
    console.error = originalError
  }

  assert.equal(continued, false)
  assert.equal(res.statusCode, 500)
  assert.match(res.body.error, /Could not check timetable access/)
})
