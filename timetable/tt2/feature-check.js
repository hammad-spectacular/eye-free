'use strict'

function createTt2FeatureCheck(pool) {
  return async function tt2FeatureCheck(req, res, next) {
    const tenantId = req.user && req.user.tenant_id
    if (!tenantId) {
      return res.status(401).json({ error: 'Your session ended. Please sign in again.' })
    }

    try {
      const featureResult = await pool.query(
        `SELECT COALESCE(g.enabled, f.default_enabled) AS enabled
         FROM tenant_features f
         LEFT JOIN tenant_grants g ON g.feature_key = f.key AND g.school_id = $1
         WHERE f.key = $2`,
        [tenantId, 'timetable']
      )

      if (featureResult.rows.length === 0 || featureResult.rows[0].enabled !== true) {
        return res.status(403).json({
          error: 'This feature is not enabled for your academy. Please contact the administrator.'
        })
      }

      return next()
    } catch (error) {
      console.error('tt2 feature check error:', error)
      return res.status(500).json({ error: 'Could not check timetable access. Please try again.' })
    }
  }
}

module.exports = { createTt2FeatureCheck }
