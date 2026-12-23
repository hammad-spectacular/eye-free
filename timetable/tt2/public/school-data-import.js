/* ==========================================================================
   tt2 — pure school-data import.

   The browser and the Node tests share this file. It maps persisted school
   records onto the wizard config without inventing a subject, teacher, class
   or room when the real record is absent.
   ========================================================================== */
'use strict'

function asArray(value) {
  return Array.isArray(value) ? value : []
}

function text(value) {
  return value === undefined || value === null ? '' : String(value).trim()
}

function activeRecords(list) {
  return asArray(list).filter(row => row && row.active !== false)
}

function resolveConfigId(rawId, records, prefix) {
  const id = text(rawId)
  if (!id) return null
  const candidates = new Set([id, `${prefix}_${id}`])
  for (const record of asArray(records)) {
    const recordId = text(record && record.id)
    if (recordId && candidates.has(recordId)) return recordId
    const name = text(record && record.name).toLowerCase()
    if (name && name === id.toLowerCase() && recordId) return recordId
  }
  return null
}

function importSchoolDataIntoConfig(config, schoolData, options) {
  const source = config && typeof config === 'object' ? config : {}
  const data = schoolData && typeof schoolData === 'object' ? schoolData : {}
  const opts = options && typeof options === 'object' ? options : {}
  const ignored = []

  const rooms = activeRecords(data.rooms)
    .filter(room => text(room.id) && text(room.name))
    .map(room => ({
      id: text(room.id),
      name: text(room.name),
      kind: text(room.kind) || 'classroom',
      capacity: room.capacity === undefined || room.capacity === null || room.capacity === '' ? null : Number(room.capacity),
      unavailableSlots: asArray(room.unavailableSlots).map(slot => ({
        day: slot && slot.day !== undefined ? slot.day : null,
        period: slot && slot.period !== undefined ? Number(slot.period) : null
      })).filter(slot => slot.day !== null && Number.isFinite(slot.period))
    }))
  const roomIds = new Set(rooms.map(room => room.id))

  const subjects = activeRecords(data.subjects)
    .filter(subject => text(subject.id) && text(subject.name))
    .map(subject => {
      const roomId = text(subject.roomId)
      const difficulty = ['easy', 'medium', 'difficult'].includes(text(subject.difficulty).toLowerCase())
        ? text(subject.difficulty).toLowerCase()
        : 'medium'
      return {
        id: text(subject.id),
        name: text(subject.name),
        code: text(subject.code),
        difficult: difficulty,
        difficulty,
        roomId: roomIds.has(roomId) ? roomId : null,
        minPerWeek: Number.isFinite(Number(subject.minPerWeek)) ? Math.max(0, Number(subject.minPerWeek)) : 0,
        maxPerWeek: Number.isFinite(Number(subject.maxPerWeek)) && Number(subject.maxPerWeek) > 0
          ? Number(subject.maxPerWeek) : null,
        locked: Boolean(subject.locked)
      }
    })
  const subjectIds = new Set(subjects.map(subject => subject.id))
  const subjectNames = new Map(subjects.map(subject => [subject.id.toLowerCase(), subject.id]))

  const teachers = asArray(source.teachers).map(teacher => ({
    ...teacher,
    // Keep qualifications that still point at real imported subjects.
    subjectIds: asArray(teacher.subjectIds).map(String).filter(id => subjectIds.has(id))
  }))
  const availableTeachers = asArray(opts.teachers).concat(teachers)

  let qualificationsApplied = 0
  for (const qualification of activeRecords(data.qualifications)) {
    if (qualification.qualified === false) continue
    const subjectId = resolveConfigId(
      qualification.subjectId,
      subjects.map(subject => ({ id: subject.id, name: subject.name })),
      'subject'
    ) || subjectNames.get(text(qualification.subjectId).toLowerCase()) || null
    if (!subjectId) {
      ignored.push(`Qualification for unknown subject "${text(qualification.subjectId)}" was ignored.`)
      continue
    }
    const teacher = teachers.find(candidate => {
      const raw = text(qualification.teacherId)
      return candidate.id === raw || candidate.id === `teacher_${raw}` ||
        text(candidate.name).toLowerCase() === text(qualification.teacherName || raw).toLowerCase()
    })
    if (!teacher) {
      ignored.push(`Qualification for teacher "${text(qualification.teacherId)}" was ignored because that teacher is not in this timetable.`)
      continue
    }
    if (!teacher.subjectIds.includes(subjectId)) teacher.subjectIds.push(subjectId)
    qualificationsApplied += 1
  }

  let requirementsApplied = 0
  const classIds = new Set(asArray(source.classes).map(cls => String(cls.id)))
  const curriculum = asArray(source.curriculum)
    .filter(row => row && classIds.has(String(row.classId)) && subjectIds.has(String(row.subjectId)))
    .map(row => ({
      ...row,
      teacherIds: asArray(row.teacherIds).map(String).filter(id => teachers.some(t => String(t.id) === id))
    }))
  for (const requirement of activeRecords(data.classSubjects)) {
    if (requirement.required === false) continue
    const classId = resolveConfigId(requirement.classId, source.classes, 'class')
    const subjectId = resolveConfigId(requirement.subjectId, subjects, 'subject') ||
      subjectNames.get(text(requirement.subjectId).toLowerCase()) || null
    if (!classId) {
      ignored.push(`Requirement for unknown class "${text(requirement.classId)}" was ignored.`)
      continue
    }
    if (!subjectId) {
      ignored.push(`Requirement for unknown subject "${text(requirement.subjectId)}" was ignored.`)
      continue
    }
    const periodsPerWeek = Math.max(0, Math.round(Number(requirement.periodsPerWeek) || 0))
    const existing = curriculum.find(row => row.classId === classId && row.subjectId === subjectId)
    const requestedRoomId = text(requirement.roomId)
    const roomId = roomIds.has(requestedRoomId) || roomIds.has(`room_${requestedRoomId}`)
      ? (roomIds.has(requestedRoomId) ? requestedRoomId : `room_${requestedRoomId}`)
      : null
    if (existing) {
      existing.periodsPerWeek = periodsPerWeek
      if (roomId) existing.roomId = roomId
    } else {
      curriculum.push({
        id: text(requirement.id) || `req_${classId}_${subjectId}`,
        classId,
        subjectId,
        periodsPerWeek,
        teacherIds: [],
        roomId
      })
    }
    requirementsApplied += 1
  }

  // If exactly one qualified teacher can teach a subject, use that teacher.
  // Never guess when several teachers are qualified; the review screen asks.
  for (const row of curriculum) {
    if (asArray(row.teacherIds).length) continue
    const qualified = teachers.filter(t => t.subjectIds.includes(row.subjectId))
    if (qualified.length === 1) row.teacherIds = [qualified[0].id]
  }

  return {
    config: {
      ...source,
      subjects,
      teachers,
      rooms,
      curriculum
    },
    diagnostics: {
      subjectsImported: subjects.length,
      roomsImported: rooms.length,
      qualificationsApplied,
      requirementsApplied,
      ignored
    }
  }
}

const tt2SchoolDataApi = { importSchoolDataIntoConfig }

if (typeof module !== 'undefined' && module.exports) module.exports = tt2SchoolDataApi
if (typeof window !== 'undefined') window.TT2_SCHOOL_DATA_IMPORT = tt2SchoolDataApi
