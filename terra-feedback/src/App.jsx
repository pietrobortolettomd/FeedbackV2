import React, { useState, useEffect, useCallback, useRef } from 'react'
import { fetchAllSurveys, SURVEYS } from './graphService'
import {
  computeStats,
  buildTimeSeries,
  analyzeQuestions,
  filterByProvider,
  filterByDateRange,
  getTrendLabel,
  shortProvider,
} from './analytics'
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  BarElement,
  Title,
  Tooltip,
  Legend,
  Filler,
} from 'chart.js'
import { Line, Bar } from 'react-chartjs-2'

ChartJS.register(
  CategoryScale, LinearScale, PointElement, LineElement,
  BarElement, Title, Tooltip, Legend, Filler
)

const PROVIDERS = ['all', 'Dr. Bortoletto', 'Dr. Seidler', 'Dr. Vaughan']
const REFRESH_INTERVAL = 5 * 60 * 1000 // 5 minutes

function ConfigModal({ onSave }) {
  const [tenantId, setTenantId] = useState('')
  const [clientId, setClientId] = useState('')
  const [clientSecret, setClientSecret] = useState('')

  const handleSave = () => {
    if (!tenantId || !clientId || !clientSecret) return
    localStorage.setItem('terra_tenant_id', tenantId)
    localStorage.setItem('terra_client_id', clientId)
    localStorage.setItem('terra_client_secret', clientSecret)
    onSave({ tenantId, clientId, clientSecret })
  }

  return (
    <div className="modal-overlay">
      <div className="modal">
        <h2>Connect to Microsoft 365</h2>
        <p>
          Enter your Azure App credentials to connect to your OneDrive survey files.
          These are stored locally in your browser only.
        </p>
        <div className="form-group">
          <label>Tenant ID</label>
          <input
            type="text"
            value={tenantId}
            onChange={e => setTenantId(e.target.value)}
            placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"
          />
        </div>
        <div className="form-group">
          <label>Client ID</label>
          <input
            type="text"
            value={clientId}
            onChange={e => setClientId(e.target.value)}
            placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"
          />
        </div>
        <div className="form-group">
          <label>Client Secret</label>
          <input
            type="password"
            value={clientSecret}
            onChange={e => setClientSecret(e.target.value)}
            placeholder="Your Azure app client secret"
          />
        </div>
        <button className="modal-btn" onClick={handleSave}>
          Connect Dashboard
        </button>
      </div>
    </div>
  )
}

function StatCard({ label, value, sub, trend, className }) {
  const trendInfo = trend != null ? getTrendLabel(trend) : null
  return (
    <div className={`stat-card ${className || ''}`}>
      <div className="stat-label">{label}</div>
      <div className="stat-value">{value ?? '—'}</div>
      {sub && <div className="stat-sub">{sub}</div>}
      {trendInfo && (
        <div className={`trend-badge ${trendInfo.dir}`}>
          {trendInfo.dir === 'up' ? '↑' : trendInfo.dir === 'down' ? '↓' : '→'}{' '}
          {trendInfo.label}
        </div>
      )}
    </div>
  )
}

function TrendChart({ rows }) {
  const ts = buildTimeSeries(rows)
  if (!ts.labels.length) return <div className="empty-state">Not enough data for trends yet</div>

  const data = {
    labels: ts.labels,
    datasets: [
      {
        label: 'Avg Overall Rating',
        data: ts.values,
        borderColor: '#c2523b',
        backgroundColor: 'rgba(194,82,59,0.08)',
        borderWidth: 2,
        pointBackgroundColor: '#c2523b',
        pointRadius: 4,
        tension: 0.4,
        fill: true,
      },
    ],
  }

  const options = {
    responsive: true,
    maintainAspectRatio: true,
    plugins: {
      legend: { display: false },
      tooltip: {
        backgroundColor: '#0e1b0f',
        titleFont: { family: 'Montserrat', size: 11 },
        bodyFont: { family: 'Montserrat', size: 12 },
        callbacks: {
          label: ctx => ` ${ctx.parsed.y.toFixed(2)} avg (${ts.counts[ctx.dataIndex]} responses)`,
        },
      },
    },
    scales: {
      x: {
        grid: { display: false },
        ticks: { font: { family: 'Montserrat', size: 10 }, color: '#a9b39b' },
      },
      y: {
        min: 1,
        max: 5,
        grid: { color: 'rgba(92,102,93,0.08)' },
        ticks: { font: { family: 'Montserrat', size: 10 }, color: '#a9b39b', stepSize: 1 },
      },
    },
  }

  return <Line data={data} options={options} />
}

function ProviderChart({ providerCounts }) {
  const labels = Object.keys(providerCounts)
  if (!labels.length) return <div className="empty-state">No provider data</div>

  const data = {
    labels,
    datasets: [{
      data: labels.map(l => providerCounts[l]),
      backgroundColor: ['#c2523b', '#5c665d', '#ba9661'],
      borderWidth: 0,
      borderRadius: 6,
    }],
  }

  const options = {
    responsive: true,
    plugins: {
      legend: { display: false },
      tooltip: {
        backgroundColor: '#0e1b0f',
        bodyFont: { family: 'Montserrat', size: 12 },
      },
    },
    scales: {
      x: {
        grid: { display: false },
        ticks: { font: { family: 'Montserrat', size: 10 }, color: '#a9b39b' },
      },
      y: {
        grid: { color: 'rgba(92,102,93,0.08)' },
        ticks: { font: { family: 'Montserrat', size: 10 }, color: '#a9b39b', stepSize: 1 },
      },
    },
  }

  return <Bar data={data} options={options} />
}

function QuestionCard({ q }) {
  if (q.type === 'rating') {
    const { avg, max, dist, count } = q.analysis
    const maxCount = Math.max(...Object.values(dist))
    const keys = Array.from({ length: max }, (_, i) => i + 1).reverse()
    return (
      <div className="question-card">
        <div className="question-text">{q.shortKey}</div>
        <div style={{ marginBottom: 10, fontSize: 13, fontWeight: 700, color: '#c2523b' }}>
          {avg.toFixed(2)} avg <span style={{ color: '#a9b39b', fontWeight: 500, fontSize: 11 }}>({count} responses)</span>
        </div>
        <div className="rating-dist">
          {keys.map(k => (
            <div key={k} className="rating-row">
              <div className="rating-num">{k}</div>
              <div className="rating-bar-track">
                <div
                  className="rating-bar-fill"
                  style={{ width: `${((dist[k] || 0) / maxCount) * 100}%` }}
                />
              </div>
              <div className="rating-pct">{dist[k] || 0}</div>
            </div>
          ))}
        </div>
      </div>
    )
  }

  if (q.type === 'yesno') {
    const { yes, no, total } = q.analysis
    return (
      <div className="question-card">
        <div className="question-text">{q.shortKey}</div>
        <div className="yn-row">
          <div className="yn-label">Yes</div>
          <div className="yn-bar-track">
            <div className="yn-bar-fill yes" style={{ width: `${(yes / total) * 100}%` }} />
          </div>
          <div className="yn-pct">{Math.round((yes / total) * 100)}%</div>
        </div>
        <div className="yn-row">
          <div className="yn-label">No</div>
          <div className="yn-bar-track">
            <div className="yn-bar-fill no" style={{ width: `${(no / total) * 100}%` }} />
          </div>
          <div className="yn-pct">{Math.round((no / total) * 100)}%</div>
        </div>
        <div style={{ fontSize: 10, color: '#a9b39b', marginTop: 4 }}>{total} responses</div>
      </div>
    )
  }

  if (q.type === 'categorical') {
    const { counts, total } = q.analysis
    const sorted = Object.entries(counts).sort((a, b) => b[1] - a[1])
    const maxCount = sorted[0]?.[1] || 1
    return (
      <div className="question-card">
        <div className="question-text">{q.shortKey}</div>
        {sorted.map(([label, count]) => (
          <div key={label} className="yn-row">
            <div className="yn-label" style={{ width: 70, fontSize: 10 }}>{label}</div>
            <div className="yn-bar-track">
              <div className="yn-bar-fill yes" style={{ width: `${(count / maxCount) * 100}%` }} />
            </div>
            <div className="yn-pct">{Math.round((count / total) * 100)}%</div>
          </div>
        ))}
        <div style={{ fontSize: 10, color: '#a9b39b', marginTop: 4 }}>{total} responses</div>
      </div>
    )
  }

  return null
}

function FreeTextFeed({ rows, questions }) {
  const freeTextQs = questions.filter(q => q.type === 'freetext')
  if (!freeTextQs.length) return null

  const responses = []
  rows.forEach(r => {
    freeTextQs.forEach(q => {
      const val = r.rawData[q.key]
      if (val && String(val).trim().length > 3) {
        responses.push({
          text: String(val).trim(),
          question: q.shortKey,
          provider: r.provider ? shortProvider(r.provider) : null,
          date: r.startTime,
        })
      }
    })
  })

  if (!responses.length) return null

  // Sort newest first
  responses.sort((a, b) => (b.date || 0) - (a.date || 0))

  return (
    <div className="feed-card">
      <h3>Patient Comments</h3>
      {responses.slice(0, 20).map((r, i) => (
        <div key={i} className="response-item">
          <div className="response-meta">
            {r.provider && <span className="response-provider">{r.provider}</span>}
            {r.date && (
              <span className="response-date">
                {r.date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
              </span>
            )}
          </div>
          <div className="response-q">{r.question}</div>
          <div className="response-text">"{r.text}"</div>
        </div>
      ))}
    </div>
  )
}

function SurveyDashboard({ surveyData, surveyId }) {
  const [provider, setProvider] = useState('all')
  const [tab, setTab] = useState('overview')
  const [dateStart, setDateStart] = useState('')
  const [dateEnd, setDateEnd] = useState('')

  const entry = surveyData[surveyId]
  if (!entry) return <div className="loading-state"><p>Select a survey from the sidebar</p></div>
  if (entry.error) return <div className="error-state">⚠ Could not load this survey: {entry.error}</div>

  let rows = entry.data || []
  rows = filterByProvider(rows, provider === 'all' ? null : provider)
  rows = filterByDateRange(rows, dateStart, dateEnd)

  const stats = computeStats(rows)
  const questions = analyzeQuestions(rows)
  const ratingQs = questions.filter(q => q.type === 'rating' && !q.key.toLowerCase().includes('overall'))
  const categoricalQs = questions.filter(q => q.type === 'categorical' || q.type === 'yesno')

  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 16, marginBottom: 20, flexWrap: 'wrap' }}>
        <div className="tabs">
          <button className={`tab ${tab === 'overview' ? 'active' : ''}`} onClick={() => setTab('overview')}>Overview</button>
          <button className={`tab ${tab === 'questions' ? 'active' : ''}`} onClick={() => setTab('questions')}>Questions</button>
          <button className={`tab ${tab === 'comments' ? 'active' : ''}`} onClick={() => setTab('comments')}>Comments</button>
        </div>
        <div className="date-range">
          <span className="date-label">From</span>
          <input type="date" value={dateStart} onChange={e => setDateStart(e.target.value)} />
          <span className="date-label">To</span>
          <input type="date" value={dateEnd} onChange={e => setDateEnd(e.target.value)} />
        </div>
      </div>

      <div className="filter-row">
        <span className="filter-label">Provider</span>
        {PROVIDERS.map(p => (
          <button
            key={p}
            className={`filter-pill ${provider === p ? 'active' : ''}`}
            onClick={() => setProvider(p)}
          >
            {p === 'all' ? 'All Providers' : p}
          </button>
        ))}
      </div>

      {tab === 'overview' && (
        <>
          <div className="stats-grid">
            <StatCard
              label="Total Responses"
              value={stats?.total ?? 0}
              sub={stats?.recentCount != null ? `${stats.recentCount} in last 30 days` : ''}
            />
            <StatCard
              label="Overall Satisfaction"
              value={stats?.avgOverall != null ? stats.avgOverall.toFixed(2) : '—'}
              sub="avg rating"
              trend={stats?.trend}
              className="gold"
            />
            {Object.entries(stats?.providerCounts || {}).map(([prov, cnt], i) => (
              <StatCard
                key={prov}
                label={prov}
                value={cnt}
                sub="responses"
                className={['sage', 'forest', ''][i]}
              />
            ))}
          </div>

          <div className="charts-grid">
            <div className="chart-card">
              <h3>Overall Satisfaction Over Time</h3>
              <div className="chart-sub">Weekly average rating</div>
              <TrendChart rows={rows} />
            </div>
            <div className="chart-card">
              <h3>Responses by Provider</h3>
              <div className="chart-sub">All time</div>
              <ProviderChart providerCounts={stats?.providerCounts || {}} />
            </div>
          </div>
        </>
      )}

      {tab === 'questions' && (
        <div className="questions-grid">
          {[...ratingQs, ...categoricalQs].map((q, i) => (
            <QuestionCard key={i} q={q} />
          ))}
          {ratingQs.length === 0 && categoricalQs.length === 0 && (
            <div className="empty-state">No structured question data found</div>
          )}
        </div>
      )}

      {tab === 'comments' && (
        <FreeTextFeed rows={rows} questions={questions} />
      )}
    </div>
  )
}

export default function App() {
  const [surveyData, setSurveyData] = useState({})
  const [activeSurvey, setActiveSurvey] = useState(SURVEYS[0].id)
  const [loading, setLoading] = useState(false)
  const [lastUpdated, setLastUpdated] = useState(null)
  const [error, setError] = useState(null)
  const [needsConfig, setNeedsConfig] = useState(false)
  const refreshTimer = useRef(null)

  const hasEnvCreds = import.meta.env.VITE_TENANT_ID && import.meta.env.VITE_CLIENT_ID && import.meta.env.VITE_CLIENT_SECRET

  useEffect(() => {
    if (!hasEnvCreds) {
      const stored = localStorage.getItem('terra_tenant_id')
      if (!stored) setNeedsConfig(true)
    }
  }, [])

  const loadData = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const results = await fetchAllSurveys()
      setSurveyData(results)
      setLastUpdated(new Date())
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    if (needsConfig) return
    loadData()
    refreshTimer.current = setInterval(loadData, REFRESH_INTERVAL)
    return () => clearInterval(refreshTimer.current)
  }, [needsConfig, loadData])

  const handleConfigSave = () => {
    setNeedsConfig(false)
  }

  const activeSurveyMeta = SURVEYS.find(s => s.id === activeSurvey)
  const activeEntry = surveyData[activeSurvey]
  const responseCount = (id) => surveyData[id]?.data?.length ?? null

  return (
    <div className="app-layout">
      {needsConfig && <ConfigModal onSave={handleConfigSave} />}

      <aside className="sidebar">
        <div className="sidebar-logo">
          <h1>Terra</h1>
          <p>Patient Feedback</p>
        </div>

        <div className="sidebar-section">
          <div className="sidebar-section-label">Surveys</div>
          {SURVEYS.map(s => (
            <button
              key={s.id}
              className={`survey-btn ${activeSurvey === s.id ? 'active' : ''}`}
              onClick={() => setActiveSurvey(s.id)}
            >
              <span className="dot" style={activeSurvey !== s.id ? { background: s.color } : {}} />
              {s.name}
              {responseCount(s.id) != null && (
                <span className="count">{responseCount(s.id)}</span>
              )}
            </button>
          ))}
        </div>

        <div className="sidebar-footer">
          <button
            className={`refresh-btn ${loading ? 'spinning' : ''}`}
            onClick={loadData}
            disabled={loading}
          >
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
              <polyline points="23 4 23 10 17 10" />
              <path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10" />
            </svg>
            {loading ? 'Refreshing...' : 'Refresh Now'}
          </button>
          {lastUpdated && (
            <div className="last-updated">
              Updated {lastUpdated.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}
            </div>
          )}
        </div>
      </aside>

      <main className="main-content">
        <div className="page-header">
          <h2>{activeSurveyMeta?.name || 'Survey'} Feedback</h2>
          <p>
            Auto-refreshes every 5 minutes · Terra Fertility · Dedham, MA
            {activeEntry?.data?.length != null && ` · ${activeEntry.data.length} total responses`}
          </p>
        </div>

        {error && <div className="error-state">⚠ {error}</div>}

        {loading && !Object.keys(surveyData).length ? (
          <div className="loading-state">
            <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="#c2523b" strokeWidth="2">
              <path d="M21 12a9 9 0 1 1-6.219-8.56" />
            </svg>
            <p>Loading survey data from OneDrive...</p>
          </div>
        ) : (
          <SurveyDashboard
            surveyData={surveyData}
            surveyId={activeSurvey}
          />
        )}
      </main>
    </div>
  )
}
