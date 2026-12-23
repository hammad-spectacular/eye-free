/* ==========================================================================
   tt2 — pure UI contracts shared by the browser and automated tests.

   Nothing here touches the DOM. The browser calls these through window.TT2_UI;
   Node tests require this file directly. Keeping the markup contracts here lets
   a test prove what the administrator can see before a browser ever opens.
   ========================================================================== */
'use strict'

function h(value) {
  return String(value === undefined || value === null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function classLabel(cls) {
  if (!cls) return 'Class'
  return cls.section ? `${cls.name} (${cls.section})` : String(cls.name)
}

/** Pick a teacher who actually appears in the generated grid. */
function pickActiveTeacherId(doc, preferredId) {
  const teachers = (doc && doc.config && Array.isArray(doc.config.teachers)) ? doc.config.teachers : []
  if (!teachers.length) return null

  const teacherIds = new Set(teachers.map(t => String(t.id)))
  const scheduled = new Set()
  for (const grid of Object.values((doc && doc.grids) || {})) {
    for (const cell of Object.values(grid || {})) {
      if (cell && cell.teacherId !== undefined && cell.teacherId !== null && cell.teacherId !== '') {
        scheduled.add(String(cell.teacherId))
      }
    }
  }

  const scheduledInConfig = teachers.map(t => String(t.id)).filter(id => scheduled.has(id))
  if (scheduledInConfig.length) {
    if (preferredId !== null && preferredId !== undefined && scheduledInConfig.includes(String(preferredId))) {
      return String(preferredId)
    }
    return scheduledInConfig[0]
  }

  if (preferredId !== null && preferredId !== undefined && teacherIds.has(String(preferredId))) {
    return String(preferredId)
  }
  return String(teachers[0].id)
}

/** The selected-class regeneration modal, including its confirmation step. */
function regenerateClassesMarkup(classes) {
  const list = Array.isArray(classes) ? classes : []
  return `
    <p class="muted" style="margin-bottom:12px;font-size:13px;">
      Select the classes to regenerate. Every other class and every locked period stays exactly as it is.
    </p>
    <div style="display:flex;justify-content:space-between;gap:8px;margin-bottom:8px;">
      <button type="button" class="btn btn-sm btn-ghost" id="regenSelectAll">Select All</button>
      <button type="button" class="btn btn-sm btn-ghost" id="regenClear">Clear Selection</button>
    </div>
    <div class="regen-class-list" style="display:flex;flex-direction:column;gap:8px;max-height:260px;overflow-y:auto;margin-bottom:16px;">
      ${list.length ? list.map(c => `
        <label class="checkbox-row" style="display:flex;align-items:center;gap:8px;padding:8px 10px;border:1px solid var(--border);border-radius:8px;">
          <input type="checkbox" class="regen-cls-cb" value="${h(c.id)}" style="margin:0">
          <span>${h(classLabel(c))}</span>
        </label>`).join('')
        : '<p class="muted">No classes are configured in this timetable.</p>'}
    </div>
    <div id="regenConfirmation" class="regen-confirmation" hidden></div>
    <div id="regenResult" class="regen-result" hidden></div>
    <div class="modal-foot" style="display:flex;justify-content:flex-end;gap:8px;">
      <button type="button" class="btn" id="regenCancelBtn">Cancel</button>
      <button type="button" class="btn btn-primary" id="regenReviewBtn">Review selection</button>
    </div>`
}

function versionHistoryMarkup(versions) {
  const list = Array.isArray(versions) ? versions : []
  if (!list.length) {
    return '<p class="muted">No saved versions yet. Generate, approve, or publish to create a snapshot.</p>'
  }
  return `<div class="version-list" style="max-height:340px;overflow-y:auto;">${list.map(v => {
    const created = v.createdAt ? new Date(v.createdAt) : null
    const date = created && !Number.isNaN(created.getTime()) ? created.toLocaleString() : 'Unknown date'
    const description = v.description || v.snapshotLabel || v.label || 'No description'
    return `
      <div class="version-item" style="padding:10px;border:1px solid var(--border);border-radius:10px;margin-bottom:8px;">
        <div style="font-weight:600;font-size:13px;">${h(v.label || 'Unnamed version')}</div>
        <div style="font-size:11px;color:var(--muted);margin-top:2px;">
          ${h(v.status || 'draft')} · ${h(date)}
        </div>
        <div style="font-size:11px;color:var(--muted);margin-top:2px;">
          ID: <code>${h(v.id)}</code>
        </div>
        <div style="font-size:12px;margin-top:4px;">${h(description)}</div>
        <button type="button" class="btn btn-sm restore-ver-btn" data-vid="${h(v.id)}" style="margin-top:8px;">Restore</button>
      </div>`
  }).join('')}</div>`
}

function conflictMarkup(report, title) {
  const violations = (report && (report.violations || report.hard)) || []
  const diagnostics = (report && report.diagnostics) || []
  const items = [
    ...violations.map(v => typeof v === 'string' ? v : (v.message || `${v.code || 'Conflict'}: ${v.reason || 'Could not place lesson.'}`)),
    ...diagnostics.map(d => typeof d === 'string' ? d : (d.message || d.reason || 'Could not place lesson.'))
  ]
  if (!items.length) return `<p class="muted">${h(title || 'No conflicts reported.')}</p>`
  return `<ul style="padding-left:18px;">${items.slice(0, 12).map(item => `<li>${h(item)}</li>`).join('')}</ul>`
}

function readinessMarkup(readiness) {
  const value = readiness || {}
  const groups = [
    { key: 'configurationErrors', title: 'Configuration errors', symbol: '✕', cls: 'err', action: 'Add the missing school data, then run the check again.' },
    { key: 'schedulingConflicts', title: 'Scheduling conflicts', symbol: '!', cls: 'warn', action: 'Adjust availability, workloads, rooms, or periods until the conflict clears.' },
    { key: 'softWarnings', title: 'Soft warnings', symbol: 'i', cls: 'warn', action: 'Optional: improve these to produce a more balanced timetable.' }
  ]
  const issuesFor = key => value[key] || (value.categories && value.categories[key]) || []
  const errors = value.errors || []
  const warnings = value.warnings || []
  if (!errors.length && !warnings.length && !groups.some(g => issuesFor(g.key).length)) {
    return '<div class="r-line ok"><span>✓</span><span>Everything is answered. Ready to generate.</span></div>'
  }
  return groups.map(group => {
    const issues = issuesFor(group.key)
    if (!issues.length) return ''
    return `<div class="r-group ${group.cls}">
      <div class="r-line ${group.cls}"><span>${group.symbol}</span><span>${h(group.title)} (${issues.length})</span></div>
      <ul>${issues.slice(0, 6).map(issue => {
        const msg = issue && issue.message ? issue.message : issue
        const step = issue && issue.step ? issue.step : null
        const jump = step ? ` <button class="btn btn-sm btn-ghost" data-act="goto-step" data-index="${h(step)}" style="margin-left:6px;padding:1px 6px;font-size:11px;">Fix</button>` : ''
        const action = issue && issue.action ? `<small style="display:block;color:var(--muted);">${h(issue.action)}</small>` : ''
        return `<li><span>${h(msg)}</span>${jump}${action}</li>`
      }).join('')}</ul>
      <small style="display:block;color:var(--muted);margin-top:2px;">${h(group.action)}</small>
    </div>`
  }).join('')
}

const tt2UiApi = {
  pickActiveTeacherId,
  regenerateClassesMarkup,
  versionHistoryMarkup,
  conflictMarkup,
  readinessMarkup,
  classLabel
}

if (typeof module !== 'undefined' && module.exports) module.exports = tt2UiApi
if (typeof window !== 'undefined') window.TT2_UI = tt2UiApi
