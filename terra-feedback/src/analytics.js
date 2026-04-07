// Analytics helpers for survey data

export function computeStats(rows) {
  if (!rows || rows.length === 0) return null

  const withOverall = rows.filter(r => r.overall != null)
  const avgOverall = withOverall.length
    ? withOverall.reduce((s, r) => s + r.overall, 0) / withOverall.length
    : null

  // Provider breakdown
  const providerCounts = {}
  rows.forEach(r => {
    if (r.provider) {
      const short = shortProvider(r.provider)
      providerCounts[short] = (providerCounts[short] || 0) + 1
    }
  })

  // Recent trend: last 30 days vs prior 30 days
  const now = new Date()
  const recent = rows.filter(r => r.startTime && daysDiff(r.startTime, now) <= 30)
  const prior = rows.filter(r => r.startTime && daysDiff(r.startTime, now) > 30 && daysDiff(r.startTime, now) <= 60)

  const recentAvg = avgOfOverall(recent)
  const priorAvg = avgOfOverall(prior)
  const trend = recentAvg != null && priorAvg != null ? recentAvg - priorAvg : null

  return {
    total: rows.length,
    avgOverall,
    providerCounts,
    trend,
    recentCount: recent.length,
  }
}

function avgOfOverall(rows) {
  const w = rows.filter(r => r.overall != null)
  return w.length ? w.reduce((s, r) => s + r.overall, 0) / w.length : null
}

function daysDiff(date, now) {
  return (now - date) / (1000 * 60 * 60 * 24)
}

export function shortProvider(name) {
  if (!name) return 'Unknown'
  if (name.toLowerCase().includes('bortoletto')) return 'Dr. Bortoletto'
  if (name.toLowerCase().includes('seidler')) return 'Dr. Seidler'
  if (name.toLowerCase().includes('vaughan')) return 'Dr. Vaughan'
  return name
}

// Build time series data grouped by week
export function buildTimeSeries(rows, field = 'overall') {
  const byWeek = {}

  rows.forEach(r => {
    if (!r.startTime) return
    const val = field === 'overall' ? r.overall : r.rawData[field]
    if (val == null) return

    const weekStart = getWeekStart(r.startTime)
    const key = weekStart.toISOString().slice(0, 10)
    if (!byWeek[key]) byWeek[key] = []
    byWeek[key].push(parseFloat(val))
  })

  const sorted = Object.keys(byWeek).sort()
  return {
    labels: sorted.map(k => formatWeekLabel(k)),
    values: sorted.map(k => {
      const arr = byWeek[k]
      return arr.reduce((s, v) => s + v, 0) / arr.length
    }),
    counts: sorted.map(k => byWeek[k].length),
  }
}

function getWeekStart(date) {
  const d = new Date(date)
  const day = d.getDay()
  d.setDate(d.getDate() - day)
  d.setHours(0, 0, 0, 0)
  return d
}

function formatWeekLabel(isoDate) {
  const d = new Date(isoDate)
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
}

// Analyze all questions in rawData for a set of rows
export function analyzeQuestions(rows) {
  if (!rows || rows.length === 0) return []

  // Collect all question keys (skip metadata)
  const metaKeys = new Set(['ID', 'Start time', 'Completion time', 'Email', 'Name', 'Last modified time'])
  const allKeys = new Set()
  rows.forEach(r => {
    Object.keys(r.rawData).forEach(k => {
      if (!metaKeys.has(k)) allKeys.add(k)
    })
  })

  const results = []

  allKeys.forEach(key => {
    const values = rows.map(r => r.rawData[key]).filter(v => v != null && v !== '')
    if (values.length === 0) return

    const type = detectType(values)
    if (type === 'skip') return

    results.push({
      key,
      shortKey: shortenKey(key),
      type,
      values,
      analysis: analyzeValues(values, type),
    })
  })

  return results
}

function detectType(values) {
  // Check if numeric (rating scale)
  const numericCount = values.filter(v => !isNaN(parseFloat(v)) && isFinite(v)).length
  if (numericCount / values.length > 0.8) return 'rating'

  // Check if yes/no
  const ynVals = values.map(v => String(v).toLowerCase().trim())
  const ynCount = ynVals.filter(v => v === 'yes' || v === 'no').length
  if (ynCount / values.length > 0.7) return 'yesno'

  // Check if categorical (small unique set)
  const unique = new Set(values.map(v => String(v).toLowerCase().trim()))
  if (unique.size <= 6 && values.length >= 3) return 'categorical'

  // Free text (long strings)
  const avgLen = values.reduce((s, v) => s + String(v).length, 0) / values.length
  if (avgLen > 20) return 'freetext'

  return 'categorical'
}

function analyzeValues(values, type) {
  if (type === 'rating') {
    const nums = values.map(v => parseFloat(v)).filter(v => !isNaN(v))
    const avg = nums.reduce((s, v) => s + v, 0) / nums.length
    const max = Math.max(...nums)
    const dist = {}
    nums.forEach(v => {
      const k = Math.round(v)
      dist[k] = (dist[k] || 0) + 1
    })
    return { avg, max, dist, count: nums.length }
  }

  if (type === 'yesno') {
    const yes = values.filter(v => String(v).toLowerCase().trim() === 'yes').length
    const no = values.filter(v => String(v).toLowerCase().trim() === 'no').length
    return { yes, no, total: yes + no }
  }

  if (type === 'categorical') {
    const counts = {}
    values.forEach(v => {
      const k = String(v).trim()
      counts[k] = (counts[k] || 0) + 1
    })
    return { counts, total: values.length }
  }

  // freetext
  return { texts: values.slice(0, 50) }
}

function shortenKey(key) {
  if (key.length <= 60) return key
  return key.slice(0, 57) + '...'
}

export function filterByProvider(rows, provider) {
  if (!provider || provider === 'all') return rows
  return rows.filter(r => r.provider && shortProvider(r.provider) === provider)
}

export function filterByDateRange(rows, start, end) {
  return rows.filter(r => {
    if (!r.startTime) return true
    if (start && r.startTime < new Date(start)) return false
    if (end && r.startTime > new Date(end + 'T23:59:59')) return false
    return true
  })
}

export function getTrendLabel(trend) {
  if (trend == null) return { label: 'No comparison data', dir: 'flat' }
  if (trend > 0.05) return { label: `+${trend.toFixed(2)} vs prior 30d`, dir: 'up' }
  if (trend < -0.05) return { label: `${trend.toFixed(2)} vs prior 30d`, dir: 'down' }
  return { label: 'Stable vs prior 30d', dir: 'flat' }
}
