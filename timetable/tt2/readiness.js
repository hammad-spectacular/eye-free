'use strict'

/** Pre-generation readiness, grouped by what the administrator can do about it. */

const { normaliseConfig, validateConfig } = require('./wizard')
const { buildConfigReview } = require('./review')

function messageOf(issue) {
  if (issue === null || issue === undefined) return ''
  if (typeof issue === 'string') return issue
  return String(issue.message || issue)
}

function withAction(message, step, action) {
  return { message, step: step || null, action }
}

function actionFor(message) {
  const m = message.toLowerCase()
  if (m.includes('school name')) return 'Enter the school name in Step 1.'
  if (m.includes('working day')) return 'Select at least one working day in Step 2.'
  if (m.includes('period') && m.includes('duration')) return 'Set a valid class duration in Step 3.'
  if (m.includes('dismissal')) return 'Extend the dismissal limit or shorten the day in Step 3.'
  if (m.includes('duplicate class')) return 'Remove the duplicate class in Step 4.'
  if (m.includes('add at least one class')) return 'Select real classes from the school database in Step 4.'
  if (m.includes('add at least one subject')) return 'Import or create real subjects in Step 5.'
  if (m.includes('add at least one teacher')) return 'Select real teachers from the school database in Step 6.'
  if (m.includes('no subject assigned')) return 'Assign every teacher at least one qualified subject in Step 6.'
  if (m.includes('no qualified teacher') || m.includes('no teacher')) return 'Assign a qualified teacher to the subject in Step 6.'
  if (m.includes('not qualified')) return 'Update teacher qualifications in Step 6.'
  if (m.includes('curriculum')) return 'Open Step 8 and set a weekly period count for every class and subject.'
  if (m.includes('periods per week')) return 'Set a positive weekly period count in Step 8.'
  if (m.includes('available slots')) return 'Use Auto-fill, or adjust periods and weekly requirements in Step 8.'
  if (m.includes('only eligible teacher') || m.includes('sharing teachers') || m.includes('teacher-slots')) return 'Assign another qualified teacher in Step 6, or reduce periods in Step 8.'
  if (m.includes('fitting slots') || m.includes('teaching periods') || m.includes('teaching slots')) return 'Reduce periods in Step 8, or add teaching periods in Step 3.'
  if (m.includes('capped') || m.includes('weekly limit') || m.includes('can only teach')) return 'Raise the teacher workload limit in Step 6, or reduce periods in Step 8.'
  if (m.includes('room')) return 'Check room availability in Step 7, or choose a different room in Step 8.'
  if (m.includes('unavailable')) return 'Remove the blocked slot from teacher or room availability.'
  return 'Review the highlighted step and correct the missing or inconsistent value.'
}

function categoryOf(message) {
  const m = message.toLowerCase()
  if (
    m.includes('capped') || m.includes('weekly limit') || m.includes('can only teach') ||
    m.includes('room') || m.includes('clash') || m.includes('conflict') ||
    m.includes('unavailable') || m.includes('overload') ||
    m.includes('only eligible teacher') || m.includes('sharing teachers') ||
    m.includes('teacher-slots') || m.includes('fitting slots')
  ) return 'schedulingConflicts'
  return 'configurationErrors'
}

function assessReadiness(rawConfig) {
  const config = normaliseConfig(rawConfig)
  const base = validateConfig(config)
  const categories = {
    configurationErrors: [],
    schedulingConflicts: [],
    softWarnings: []
  }

  for (const issue of base.errors) {
    const message = messageOf(issue)
    const step = issue && issue.step ? issue.step : null
    const category = categoryOf(message)
    categories[category].push(withAction(message, step, actionFor(message)))
  }

  for (const warning of base.warnings) {
    const message = messageOf(warning)
    const step = message.includes('subject') ? 'subjects' : 'teachers'
    categories.softWarnings.push(withAction(message, step, actionFor(message)))
  }

  const teachingSlots = config.days.length * config.periodCount
  for (const room of config.rooms) {
    const unavailable = new Set((room.unavailableSlots || [])
      .map(slot => {
        const day = typeof slot.day === 'number' ? config.days[slot.day] : slot.day
        return `${day}|${slot.period}`
      })
      .filter(v => !v.startsWith('undefined|')))
    if (teachingSlots > 0 && unavailable.size >= teachingSlots) {
      const message = `Room "${room.name}" is unavailable for every teaching slot.`
      categories.configurationErrors.push(withAction(message, 'rooms', 'Clear some room unavailability in Step 7, or do not require this room.'))
    }
  }

  // Ask the solver preflight (the same impossibility checks used before search)
  // so impossible multi-class configurations are reported as real conflicts.
  try {
    const review = buildConfigReview(config)
    for (const conflict of review.conflicts) {
      const message = conflict.message || 'Scheduling conflict.'
      if (categories.schedulingConflicts.some(i => i.message === message)) continue
      if (base.errors.some(e => messageOf(e) === message)) continue
      categories.schedulingConflicts.push(withAction(message, 'review', actionFor(message)))
    }
  } catch (_) {}

  if (config.teachers.length && config.teachers.every(t => !t.unavailableSlots || !t.unavailableSlots.length)) {
    categories.softWarnings.push(withAction(
      'No teacher unavailability has been recorded.',
      'teachers',
      'If teachers have fixed off periods, mark them in Step 6.'
    ))
  }

  const errors = [...base.errors]
  for (const item of categories.configurationErrors) {
    if (!errors.some(e => messageOf(e) === item.message)) errors.push(item.message)
  }
  for (const item of categories.schedulingConflicts) {
    if (!errors.some(e => messageOf(e) === item.message)) errors.push(item.message)
  }
  const warnings = [...base.warnings, ...categories.softWarnings.map(w => w.message)]

  return {
    errors,
    warnings,
    canGenerate: base.canGenerate && categories.configurationErrors.length === 0 && categories.schedulingConflicts.length === 0,
    categories
  }
}

module.exports = { assessReadiness, messageOf, actionFor, categoryOf }
