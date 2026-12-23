'use strict'

/**
 * tt2 — tenant/branch-scoped school data.
 *
 * The timetable document still owns the active config. These records are the
 * school's source of truth for subjects, qualifications, weekly curriculum
 * requirements and rooms; the wizard imports them into the config.
 */

const crypto = require('crypto')

const DIFFICULTIES = ['easy', 'medium', 'difficult']
const ROOM_KINDS = ['classroom', 'science_lab', 'computer_lab', 'other']

function newId(prefix) {
  return `${prefix}_${Date.now().toString(36)}_${crypto.randomBytes(5).toString('hex')}`
}

function text(value, max = 200) {
  return String(value === undefined || value === null ? '' : value).trim().slice(0, max)
}

function branchValue(value) {
  if (value === undefined || value === null || value === '' || value === 'null') return null
  const n = Number(value)
  return Number.isInteger(n) && n > 0 ? n : null
}

function difficultyValue(value) {
  const v = text(value, 16).toLowerCase()
  return DIFFICULTIES.includes(v) ? v : 'medium'
}

function roomKindValue(value) {
  const v = text(value, 40).toLowerCase()
  return ROOM_KINDS.includes(v) ? v : 'classroom'
}

function capacityValue(value) {
  if (value === undefined || value === null || value === '') return null
  const n = Number(value)
  return Number.isInteger(n) && n > 0 ? n : null
}

function periodsValue(value) {
  const n = Number(value)
  return Number.isFinite(n) ? Math.max(0, Math.round(n)) : 0
}

function slotsValue(value) {
  if (!Array.isArray(value)) return []
  return value.map(slot => ({
    day: slot && slot.day !== undefined ? slot.day : null,
    period: slot && slot.period !== undefined ? Number(slot.period) : null
  })).filter(slot => slot.day !== null && Number.isFinite(slot.period))
}

function scopeOf(scope) {
  const tenantId = text(scope && scope.tenantId, 10)
  if (!tenantId) return null
  return { tenantId, branchId: branchValue(scope && scope.branchId) }
}

function subjectRow(row) {
  if (!row) return null
  return {
    id: row.id,
    tenantId: row.tenant_id,
    branchId: row.branch_id,
    name: row.name,
    code: row.code || '',
    difficulty: row.difficulty,
    active: row.active !== false,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  }
}

function qualificationRow(row) {
  if (!row) return null
  return {
    id: row.id,
    tenantId: row.tenant_id,
    branchId: row.branch_id,
    teacherId: row.teacher_id,
    subjectId: row.subject_id,
    qualified: row.qualified !== false,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  }
}

function classSubjectRow(row) {
  if (!row) return null
  return {
    id: row.id,
    tenantId: row.tenant_id,
    branchId: row.branch_id,
    classId: row.class_id,
    subjectId: row.subject_id,
    periodsPerWeek: row.periods_per_week,
    roomId: row.room_id || null,
    required: row.required !== false,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  }
}

function roomRow(row) {
  if (!row) return null
  let unavailableSlots = []
  try { unavailableSlots = slotsValue(typeof row.unavailable_slots === 'string' ? JSON.parse(row.unavailable_slots) : row.unavailable_slots) } catch (_) {}
  return {
    id: row.id,
    tenantId: row.tenant_id,
    branchId: row.branch_id,
    name: row.name,
    kind: row.kind,
    capacity: row.capacity,
    unavailableSlots,
    active: row.active !== false,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  }
}

function createSchoolDataStore(pool) {
  if (!pool) throw new Error('createSchoolDataStore requires a pg pool')

  const scoped = scope => {
    const s = scopeOf(scope)
    if (!s) throw new Error('A tenant scope is required for school data.')
    return s
  }

  async function listSubjects(scope) {
    const s = scopeOf(scope)
    if (!s) return []
    const q = await pool.query(
      `SELECT * FROM tt2_subjects
        WHERE tenant_id = $1 AND branch_id IS NOT DISTINCT FROM $2
        ORDER BY name, id`,
      [s.tenantId, s.branchId]
    )
    return q.rows.map(subjectRow)
  }

  async function findSubject(scope, id) {
    const s = scopeOf(scope)
    if (!s || !id) return null
    const q = await pool.query(
      `SELECT * FROM tt2_subjects
        WHERE tenant_id = $1 AND branch_id IS NOT DISTINCT FROM $2 AND id = $3
        LIMIT 1`,
      [s.tenantId, s.branchId, String(id)]
    )
    return subjectRow(q.rows[0])
  }

  async function saveSubject(scope, input) {
    const s = scoped(scope)
    const data = input || {}
    const id = text(data.id) || newId('subj')
    const existing = await findSubject(s, id)
    const values = [
      s.tenantId, s.branchId, text(data.name, 120), text(data.code, 40) || null,
      difficultyValue(data.difficulty), data.active === undefined ? true : Boolean(data.active)
    ]
    const sql = existing
      ? `UPDATE tt2_subjects SET tenant_id=$1, branch_id=$2, name=$3, code=$4,
           difficulty=$5, active=$6, updated_at=CURRENT_TIMESTAMP
         WHERE tenant_id=$1 AND branch_id IS NOT DISTINCT FROM $2 AND id=$7
         RETURNING *`
      : `INSERT INTO tt2_subjects
           (id, tenant_id, branch_id, name, code, difficulty, active)
         VALUES ($7, $1, $2, $3, $4, $5, $6)
         RETURNING *`
    const q = await pool.query(sql, [...values, id])
    return subjectRow(q.rows[0])
  }

  async function deleteSubject(scope, id) {
    const s = scopeOf(scope)
    if (!s || !id) return false
    const client = await pool.connect()
    try {
      await client.query('BEGIN')
      const q = await client.query(
        `DELETE FROM tt2_subjects
          WHERE tenant_id=$1 AND branch_id IS NOT DISTINCT FROM $2 AND id=$3`,
        [s.tenantId, s.branchId, String(id)]
      )
      if (q.rowCount) {
        await client.query(
          `DELETE FROM tt2_teacher_subjects
            WHERE tenant_id=$1 AND branch_id IS NOT DISTINCT FROM $2 AND subject_id=$3`,
          [s.tenantId, s.branchId, String(id)]
        )
        await client.query(
          `DELETE FROM tt2_class_subjects
            WHERE tenant_id=$1 AND branch_id IS NOT DISTINCT FROM $2 AND subject_id=$3`,
          [s.tenantId, s.branchId, String(id)]
        )
      }
      await client.query('COMMIT')
      return q.rowCount > 0
    } catch (err) {
      await client.query('ROLLBACK')
      throw err
    } finally {
      client.release()
    }
  }

  async function listQualifications(scope) {
    const s = scopeOf(scope)
    if (!s) return []
    const q = await pool.query(
      `SELECT * FROM tt2_teacher_subjects
        WHERE tenant_id=$1 AND branch_id IS NOT DISTINCT FROM $2
        ORDER BY teacher_id, subject_id`,
      [s.tenantId, s.branchId]
    )
    return q.rows.map(qualificationRow)
  }

  async function saveQualification(scope, input) {
    const s = scoped(scope)
    const data = input || {}
    const teacherId = text(data.teacherId)
    const subjectId = text(data.subjectId)
    if (!teacherId || !subjectId) throw new Error('teacherId and subjectId are required.')
    const values = [
      s.tenantId, s.branchId, teacherId, subjectId,
      data.qualified === undefined ? true : Boolean(data.qualified)
    ]
    const q = await pool.query(
      `INSERT INTO tt2_teacher_subjects
         (id, tenant_id, branch_id, teacher_id, subject_id, qualified)
       VALUES ($6, $1, $2, $3, $4, $5)
       ON CONFLICT (tenant_id, COALESCE(branch_id, 0), teacher_id, subject_id)
       DO UPDATE SET qualified = EXCLUDED.qualified, updated_at = CURRENT_TIMESTAMP
       RETURNING *`,
      [...values, text(data.id) || newId('qual')]
    )
    return qualificationRow(q.rows[0])
  }

  async function deleteQualification(scope, teacherId, subjectId) {
    const s = scopeOf(scope)
    if (!s || !teacherId || !subjectId) return false
    const q = await pool.query(
      `DELETE FROM tt2_teacher_subjects
        WHERE tenant_id=$1 AND branch_id IS NOT DISTINCT FROM $2
          AND teacher_id=$3 AND subject_id=$4`,
      [s.tenantId, s.branchId, String(teacherId), String(subjectId)]
    )
    return q.rowCount > 0
  }

  async function listClassSubjects(scope) {
    const s = scopeOf(scope)
    if (!s) return []
    const q = await pool.query(
      `SELECT * FROM tt2_class_subjects
        WHERE tenant_id=$1 AND branch_id IS NOT DISTINCT FROM $2
        ORDER BY class_id, subject_id`,
      [s.tenantId, s.branchId]
    )
    return q.rows.map(classSubjectRow)
  }

  async function saveClassSubject(scope, input) {
    const s = scoped(scope)
    const data = input || {}
    const classId = text(data.classId)
    const subjectId = text(data.subjectId)
    if (!classId || !subjectId) throw new Error('classId and subjectId are required.')
    const values = [
      s.tenantId, s.branchId, classId, subjectId,
      periodsValue(data.periodsPerWeek), text(data.roomId, 200) || null
    ]
    const q = await pool.query(
      `INSERT INTO tt2_class_subjects
         (id, tenant_id, branch_id, class_id, subject_id, periods_per_week, room_id, required)
       VALUES ($7, $1, $2, $3, $4, $5, $6, $8)
       ON CONFLICT (tenant_id, COALESCE(branch_id, 0), class_id, subject_id)
       DO UPDATE SET
         periods_per_week = EXCLUDED.periods_per_week,
         room_id = EXCLUDED.room_id,
         required = EXCLUDED.required,
         updated_at = CURRENT_TIMESTAMP
       RETURNING *`,
      [...values, text(data.id) || newId('cs'), data.required === undefined ? true : Boolean(data.required)]
    )
    return classSubjectRow(q.rows[0])
  }

  async function deleteClassSubject(scope, classId, subjectId) {
    const s = scopeOf(scope)
    if (!s || !classId || !subjectId) return false
    const q = await pool.query(
      `DELETE FROM tt2_class_subjects
        WHERE tenant_id=$1 AND branch_id IS NOT DISTINCT FROM $2
          AND class_id=$3 AND subject_id=$4`,
      [s.tenantId, s.branchId, String(classId), String(subjectId)]
    )
    return q.rowCount > 0
  }

  async function listRooms(scope) {
    const s = scopeOf(scope)
    if (!s) return []
    const q = await pool.query(
      `SELECT * FROM tt2_rooms
        WHERE tenant_id=$1 AND branch_id IS NOT DISTINCT FROM $2
        ORDER BY name, id`,
      [s.tenantId, s.branchId]
    )
    return q.rows.map(roomRow)
  }

  async function findRoom(scope, id) {
    const s = scopeOf(scope)
    if (!s || !id) return null
    const q = await pool.query(
      `SELECT * FROM tt2_rooms
        WHERE tenant_id=$1 AND branch_id IS NOT DISTINCT FROM $2 AND id=$3
        LIMIT 1`,
      [s.tenantId, s.branchId, String(id)]
    )
    return roomRow(q.rows[0])
  }

  async function saveRoom(scope, input) {
    const s = scoped(scope)
    const data = input || {}
    const id = text(data.id) || newId('room')
    const existing = await findRoom(s, id)
    const values = [
      s.tenantId, s.branchId, text(data.name, 120), roomKindValue(data.kind),
      capacityValue(data.capacity), JSON.stringify(slotsValue(data.unavailableSlots)),
      data.active === undefined ? true : Boolean(data.active)
    ]
    const sql = existing
      ? `UPDATE tt2_rooms SET tenant_id=$1, branch_id=$2, name=$3, kind=$4,
           capacity=$5, unavailable_slots=$6, active=$7, updated_at=CURRENT_TIMESTAMP
         WHERE tenant_id=$1 AND branch_id IS NOT DISTINCT FROM $2 AND id=$8
         RETURNING *`
      : `INSERT INTO tt2_rooms
           (id, tenant_id, branch_id, name, kind, capacity, unavailable_slots, active)
         VALUES ($8, $1, $2, $3, $4, $5, $6, $7)
         RETURNING *`
    const q = await pool.query(sql, [...values, id])
    return roomRow(q.rows[0])
  }

  async function deleteRoom(scope, id) {
    const s = scopeOf(scope)
    if (!s || !id) return false
    const client = await pool.connect()
    try {
      await client.query('BEGIN')
      const q = await client.query(
        `DELETE FROM tt2_rooms
          WHERE tenant_id=$1 AND branch_id IS NOT DISTINCT FROM $2 AND id=$3`,
        [s.tenantId, s.branchId, String(id)]
      )
      if (q.rowCount) {
        await client.query(
          `UPDATE tt2_class_subjects SET room_id = NULL, updated_at = CURRENT_TIMESTAMP
            WHERE tenant_id=$1 AND branch_id IS NOT DISTINCT FROM $2 AND room_id=$3`,
          [s.tenantId, s.branchId, String(id)]
        )
      }
      await client.query('COMMIT')
      return q.rowCount > 0
    } catch (err) {
      await client.query('ROLLBACK')
      throw err
    } finally {
      client.release()
    }
  }

  async function getSchoolData(scope) {
    const [subjects, qualifications, classSubjects, rooms] = await Promise.all([
      listSubjects(scope), listQualifications(scope), listClassSubjects(scope), listRooms(scope)
    ])
    return { subjects, qualifications, classSubjects, rooms }
  }

  return {
    listSubjects, findSubject, saveSubject, deleteSubject,
    listQualifications, saveQualification, deleteQualification,
    listClassSubjects, saveClassSubject, deleteClassSubject,
    listRooms, findRoom, saveRoom, deleteRoom,
    getSchoolData
  }
}

module.exports = {
  createSchoolDataStore,
  scopeOf,
  branchValue,
  difficultyValue,
  roomKindValue,
  slotsValue,
  DIFFICULTIES,
  ROOM_KINDS
}
