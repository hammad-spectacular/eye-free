'use strict'

/**
 * tt2 — pre-generation configuration review.
 *
 * Builds a per-class view of subjects, assigned teachers, missing teacher
 * assignments, qualification warnings and solver preflight conflicts. Pure and
 * derived only from real configuration data — nothing is invented.
 */

const { normaliseConfig, validateConfig } = require('./wizard')
const { buildSolverInput } = require('./model')
const { buildModel, preflight } = require('../solver')

function asArray(value) {
  return Array.isArray(value) ? value : []
}

function teacherLabel(teacher) {
  return teacher && teacher.name ? teacher.name : null
}

function buildConfigReview(rawConfig) {
  const config = normaliseConfig(rawConfig)
  const validation = validateConfig(config)
  const teacherIds = new Set(config.teachers.map(t => String(t.id)))

  const missingAssignments = []
  const qualificationWarnings = []
  const classes = config.classes.map(cls => {
    const rows = config.curriculum.filter(r => String(r.classId) === String(cls.id))
    const subjects = []
    for (const row of rows) {
      const subject = config.subjects.find(s => String(s.id) === String(row.subjectId))
      if (!subject) continue
      const qualified = config.teachers.filter(t => asArray(t.subjectIds).map(String).includes(String(subject.id)))
      const pinned = asArray(row.teacherIds).map(String)
      const unqualifiedPinned = pinned
        .map(id => config.teachers.find(t => String(t.id) === id))
        .filter(t => t && !asArray(t.subjectIds).map(String).includes(String(subject.id)))
      for (const t of unqualifiedPinned) {
        const warning = {
          classId: cls.id,
          className: cls.name,
          section: cls.section || '',
          subjectId: subject.id,
          subjectName: subject.name,
          teacherId: t.id,
          teacherName: t.name,
          message: `${t.name} is not qualified for ${subject.name} in ${cls.name}${cls.section ? ` (${cls.section})` : ''}.`
        }
        qualificationWarnings.push(warning)
      }
      const validPinned = pinned.filter(id => qualified.some(t => String(t.id) === id))
      let status = 'missing'
      let assignedTeachers = []
      if (validPinned.length) {
        status = 'assigned'
        assignedTeachers = validPinned.map(id => {
          const t = qualified.find(x => String(x.id) === id)
          return { id: t.id, name: t.name }
        })
      } else if (qualified.length === 1) {
        status = 'auto'
        assignedTeachers = [{ id: qualified[0].id, name: qualified[0].name, auto: true }]
      } else if (qualified.length > 1) {
        status = 'needs-selection'
      } else {
        status = 'missing'
      }
      if (status === 'missing' || status === 'needs-selection') {
        const message = qualified.length === 0
          ? `No qualified teacher is assigned to ${subject.name} for ${cls.name}${cls.section ? ` (${cls.section})` : ''}.`
          : `${subject.name} for ${cls.name}${cls.section ? ` (${cls.section})` : ''} has no teacher selected. Choose one of the ${qualified.length} qualified teachers.`
        missingAssignments.push({
          classId: cls.id,
          className: cls.name,
          section: cls.section || '',
          subjectId: subject.id,
          subjectName: subject.name,
          reason: qualified.length === 0 ? 'no-qualified-teacher' : 'not-selected',
          message,
          candidates: qualified.map(t => ({ id: t.id, name: t.name }))
        })
      }
      const candidates = qualified.map(t => ({
        id: t.id,
        name: t.name,
        qualified: true
      }))
      subjects.push({
        requirementId: row.id || null,
        subjectId: subject.id,
        subjectName: subject.name,
        difficult: subject.difficult || 'medium',
        periodsPerWeek: Number(row.periodsPerWeek) || 0,
        teacherIds: pinned,
        assignedTeachers,
        status,
        candidates,
        unqualifiedTeachers: unqualifiedPinned.map(t => ({ id: t.id, name: t.name })),
        message: status === 'missing' || status === 'needs-selection'
          ? (qualified.length === 0
            ? `No qualified teacher is available for ${subject.name}.`
            : `Select a qualified teacher for ${subject.name}.`)
          : (unqualifiedPinned.length
            ? `${unqualifiedPinned.map(t => t.name).join(', ')} is not qualified for ${subject.name}.`
            : '')
      })
    }
    const totalPeriods = subjects.reduce((sum, s) => sum + s.periodsPerWeek, 0)
    const totalSlots = config.days.length * config.periodCount
    return {
      id: cls.id,
      name: cls.name,
      section: cls.section || '',
      subjects,
      totalPeriods,
      availableSlots: totalSlots,
      overCapacity: totalPeriods > totalSlots,
      hasMissingTeacher: subjects.some(s => s.status === 'missing' || s.status === 'needs-selection'),
      hasQualificationWarning: subjects.some(s => s.unqualifiedTeachers.length > 0)
    }
  })

  let conflicts = []
  if (config.classes.length && config.subjects.length && config.teachers.length && config.curriculum.length && config.days.length && config.periodCount > 0) {
    const input = buildSolverInput(config)
    const built = buildModel(input)
    if (!built.errors.length) {
      conflicts = preflight(built.model).map(d => {
        const detail = d.detail || {}
        const classId = detail.classId || null
        const subjectId = detail.subjectId || null
        const teacherId = detail.teacherId || null
        const cls = classId ? config.classes.find(c => String(c.id) === String(classId)) : null
        const subject = subjectId ? config.subjects.find(s => String(s.id) === String(subjectId)) : null
        const teacher = teacherId ? config.teachers.find(t => String(t.id) === String(teacherId)) : null
        return {
          code: d.code || 'CONFLICT',
          message: d.message || 'Scheduling conflict.',
          classId,
          className: cls ? cls.name : (detail.className || null),
          subjectId,
          subjectName: subject ? subject.name : (detail.subjectName || null),
          teacherId,
          teacherName: teacher ? teacher.name : (detail.teacherName || null),
          groups: Array.isArray(detail.groups) ? detail.groups : [],
          detail
        }
      })
    }
  }

  const validationErrors = asArray(validation.errors).map(e => (typeof e === 'string' ? e : (e && e.message) || String(e)))
  const validationWarnings = asArray(validation.warnings).map(e => (typeof e === 'string' ? e : (e && e.message) || String(e)))

  return {
    schoolName: config.schoolName,
    classes,
    selectedClasses: classes.map(c => ({
      id: c.id,
      name: c.name,
      section: c.section,
      subjectCount: c.subjects.length,
      totalPeriods: c.totalPeriods,
      availableSlots: c.availableSlots
    })),
    missingAssignments,
    qualificationWarnings,
    conflicts,
    validationErrors,
    validationWarnings,
    summary: {
      classCount: classes.length,
      subjectCount: config.subjects.length,
      teacherCount: config.teachers.length,
      totalRequiredPeriods: classes.reduce((sum, c) => sum + c.totalPeriods, 0),
      missingAssignmentCount: missingAssignments.length,
      qualificationWarningCount: qualificationWarnings.length,
      conflictCount: conflicts.length,
      canGenerate: validationErrors.length === 0 && conflicts.length === 0 && classes.length > 0 && !classes.some(c => c.overCapacity)
    }
  }
}

module.exports = { buildConfigReview }
