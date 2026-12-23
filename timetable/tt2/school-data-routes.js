'use strict'

/** School-data APIs. Mounted inside the tt2 router after auth and role guards. */

const express = require('express')
const {
  createSchoolDataStore,
  scopeOf,
  branchValue,
  difficultyValue,
  roomKindValue,
  slotsValue,
  DIFFICULTIES,
  ROOM_KINDS
} = require('./school-data')

function resolveScope(req, devAuth) {
  if (devAuth) {
    return {
      tenantId: req.query.tenant_id || process.env.TT2_DEV_TENANT_ID || 'dev',
      branchId: req.query.branch_id
    }
  }
  return {
    tenantId: req.user && req.user.tenant_id,
    branchId: req.query.branch_id !== undefined ? req.query.branch_id : (req.user && req.user.branch_id)
  }
}

function createSchoolDataRouter(options = {}) {
  const router = express.Router()
  const devAuth = options.devAuth === true
  const pool = options.pool || require('../../db')
  const store = createSchoolDataStore(pool)

  const scopeFor = req => {
    const scope = scopeOf(resolveScope(req, devAuth))
    if (!scope) {
      const err = new Error('No tenant scope is available for school data.')
      err.status = 403
      throw err
    }
    return scope
  }

  const handle = fn => async (req, res, next) => {
    try { await fn(req, res) } catch (err) { next(err) }
  }

  router.get('/', handle(async (req, res) => {
    const scope = scopeFor(req)
    res.json({ ok: true, scope, ...(await store.getSchoolData(scope)) })
  }))

  router.get('/subjects', handle(async (req, res) => {
    res.json({ ok: true, subjects: await store.listSubjects(scopeFor(req)) })
  }))

  router.post('/subjects', handle(async (req, res) => {
    const scope = scopeFor(req)
    const body = req.body || {}
    const name = String(body.name || '').trim()
    if (!name) return res.status(400).json({ error: 'Subject name is required.' })
    if (body.difficulty && !DIFFICULTIES.includes(String(body.difficulty).toLowerCase())) {
      return res.status(400).json({ error: `Difficulty must be one of: ${DIFFICULTIES.join(', ')}.` })
    }
    const subject = await store.saveSubject(scope, { ...body, name, difficulty: difficultyValue(body.difficulty) })
    res.status(201).json({ ok: true, subject })
  }))

  router.put('/subjects/:id', handle(async (req, res) => {
    const scope = scopeFor(req)
    const current = await store.findSubject(scope, req.params.id)
    if (!current) return res.status(404).json({ error: 'Subject not found.' })
    const body = req.body || {}
    const name = body.name === undefined ? current.name : String(body.name).trim()
    if (!name) return res.status(400).json({ error: 'Subject name is required.' })
    const subject = await store.saveSubject(scope, {
      ...current, ...body, id: current.id, name,
      difficulty: difficultyValue(body.difficulty === undefined ? current.difficulty : body.difficulty)
    })
    res.json({ ok: true, subject })
  }))

  router.delete('/subjects/:id', handle(async (req, res) => {
    const removed = await store.deleteSubject(scopeFor(req), req.params.id)
    if (!removed) return res.status(404).json({ error: 'Subject not found.' })
    res.json({ ok: true })
  }))

  router.get('/qualifications', handle(async (req, res) => {
    res.json({ ok: true, qualifications: await store.listQualifications(scopeFor(req)) })
  }))

  router.post('/qualifications', handle(async (req, res) => {
    const scope = scopeFor(req)
    const body = req.body || {}
    const teacherId = String(body.teacherId || '').trim()
    const subjectId = String(body.subjectId || '').trim()
    if (!teacherId || !subjectId) return res.status(400).json({ error: 'teacherId and subjectId are required.' })
    if (!await store.findSubject(scope, subjectId)) return res.status(404).json({ error: 'Subject not found.' })
    const qualification = await store.saveQualification(scope, body)
    res.status(201).json({ ok: true, qualification })
  }))

  router.delete('/qualifications', handle(async (req, res) => {
    const removed = await store.deleteQualification(
      scopeFor(req), req.query.teacherId, req.query.subjectId
    )
    if (!removed) return res.status(404).json({ error: 'Qualification not found.' })
    res.json({ ok: true })
  }))

  router.get('/class-subjects', handle(async (req, res) => {
    res.json({ ok: true, classSubjects: await store.listClassSubjects(scopeFor(req)) })
  }))

  router.post('/class-subjects', handle(async (req, res) => {
    const scope = scopeFor(req)
    const body = req.body || {}
    const classId = String(body.classId || '').trim()
    const subjectId = String(body.subjectId || '').trim()
    if (!classId || !subjectId) return res.status(400).json({ error: 'classId and subjectId are required.' })
    if (!await store.findSubject(scope, subjectId)) return res.status(404).json({ error: 'Subject not found.' })
    if (body.roomId && !await store.findRoom(scope, body.roomId)) {
      return res.status(404).json({ error: 'Room not found.' })
    }
    const classSubject = await store.saveClassSubject(scope, body)
    res.status(201).json({ ok: true, classSubject })
  }))

  router.delete('/class-subjects', handle(async (req, res) => {
    const removed = await store.deleteClassSubject(
      scopeFor(req), req.query.classId, req.query.subjectId
    )
    if (!removed) return res.status(404).json({ error: 'Class subject not found.' })
    res.json({ ok: true })
  }))

  router.get('/rooms', handle(async (req, res) => {
    res.json({ ok: true, rooms: await store.listRooms(scopeFor(req)) })
  }))

  router.post('/rooms', handle(async (req, res) => {
    const scope = scopeFor(req)
    const body = req.body || {}
    const name = String(body.name || '').trim()
    if (!name) return res.status(400).json({ error: 'Room name is required.' })
    if (body.kind && !ROOM_KINDS.includes(String(body.kind).toLowerCase())) {
      return res.status(400).json({ error: `Room kind must be one of: ${ROOM_KINDS.join(', ')}.` })
    }
    const room = await store.saveRoom(scope, {
      ...body, name, kind: roomKindValue(body.kind), unavailableSlots: slotsValue(body.unavailableSlots)
    })
    res.status(201).json({ ok: true, room })
  }))

  router.put('/rooms/:id', handle(async (req, res) => {
    const scope = scopeFor(req)
    const current = await store.findRoom(scope, req.params.id)
    if (!current) return res.status(404).json({ error: 'Room not found.' })
    const body = req.body || {}
    const name = body.name === undefined ? current.name : String(body.name).trim()
    if (!name) return res.status(400).json({ error: 'Room name is required.' })
    const room = await store.saveRoom(scope, {
      ...current, ...body, id: current.id, name,
      kind: roomKindValue(body.kind === undefined ? current.kind : body.kind),
      unavailableSlots: slotsValue(body.unavailableSlots === undefined ? current.unavailableSlots : body.unavailableSlots)
    })
    res.json({ ok: true, room })
  }))

  router.delete('/rooms/:id', handle(async (req, res) => {
    const removed = await store.deleteRoom(scopeFor(req), req.params.id)
    if (!removed) return res.status(404).json({ error: 'Room not found.' })
    res.json({ ok: true })
  }))

  router.use((err, req, res, next) => {
    if (res.headersSent) return next(err)
    if (err.status) return res.status(err.status).json({ error: err.message })
    if (err.code === '23505') return res.status(409).json({ error: 'That record already exists.' })
    console.error('[tt2 school-data] error:', err)
    res.status(500).json({ error: 'Could not update school data.' })
  })

  return router
}

module.exports = {
  createSchoolDataRouter,
  resolveScope,
  branchValue
}
