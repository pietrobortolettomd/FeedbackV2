// Microsoft Graph API service for fetching survey data from OneDrive

const TENANT_ID = import.meta.env.VITE_TENANT_ID
const CLIENT_ID = import.meta.env.VITE_CLIENT_ID
const CLIENT_SECRET = import.meta.env.VITE_CLIENT_SECRET
const USER_ID = 'pbortoletto@terrafertility.com'

// File IDs extracted from SharePoint URLs
export const SURVEYS = [
  {
    id: 'post-iui',
    name: 'Post-IUI',
    color: '#c2523b',
    fileId: 'FB2FD9E0-8082-451A-846F-0A419E21AC02',
  },
  {
    id: 'post-transfer',
    name: 'Post-Embryo Transfer',
    color: '#5c665d',
    fileId: 'C33603B3-D508-400F-85DC-77D1F52ED026',
  },
  {
    id: 'new-patient',
    name: 'New Patient Visit',
    color: '#ba9661',
    fileId: '98674D03-5FB8-4874-8527-3DF0AEA0F73F',
  },
  {
    id: 'post-production',
    name: 'Post-Production',
    color: '#0e1b0f',
    fileId: '59310FAF-EC67-429A-97A5-EEDB31F7BCE2',
  },
  {
    id: 'post-procedure',
    name: 'Post-Office Procedure',
    color: '#a9b39b',
    fileId: 'D90B7322-1518-4E11-AE01-36CBE14474BF',
  },
]

let cachedToken = null
let tokenExpiry = 0

export async function getAccessToken() {
  if (cachedToken && Date.now() < tokenExpiry) return cachedToken

  const url = `https://login.microsoftonline.com/${TENANT_ID}/oauth2/v2.0/token`
  const body = new URLSearchParams({
    grant_type: 'client_credentials',
    client_id: CLIENT_ID,
    client_secret: CLIENT_SECRET,
    scope: 'https://graph.microsoft.com/.default',
  })

  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
  })

  if (!res.ok) {
    const err = await res.text()
    throw new Error(`Token fetch failed: ${err}`)
  }

  const data = await res.json()
  cachedToken = data.access_token
  tokenExpiry = Date.now() + (data.expires_in - 60) * 1000
  return cachedToken
}

async function graphFetch(path) {
  const token = await getAccessToken()
  const res = await fetch(`https://graph.microsoft.com/v1.0${path}`, {
    headers: { Authorization: `Bearer ${token}` },
  })
  if (!res.ok) {
    const err = await res.text()
    throw new Error(`Graph API error: ${res.status} ${err}`)
  }
  return res.json()
}

// Download file content as ArrayBuffer
async function downloadFile(fileId) {
  const token = await getAccessToken()
  const url = `https://graph.microsoft.com/v1.0/users/${USER_ID}/drive/items/${fileId}/content`
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${token}` },
  })
  if (!res.ok) throw new Error(`File download failed: ${res.status}`)
  return res.arrayBuffer()
}

// Parse Excel ArrayBuffer using SheetJS (loaded via CDN in index.html)
function parseExcel(buffer) {
  const XLSX = window.XLSX
  if (!XLSX) throw new Error('SheetJS not loaded')
  const wb = XLSX.read(buffer, { type: 'array', cellDates: true })
  const ws = wb.Sheets[wb.SheetNames[0]]
  const rows = XLSX.utils.sheet_to_json(ws, { defval: null, raw: false })
  return rows
}

// Normalize column names across different survey formats
function normalizeRow(row) {
  const normalized = {}
  for (const [key, val] of Object.entries(row)) {
    normalized[key.trim()] = val
  }

  // Extract common fields
  const out = {
    id: normalized['ID'],
    startTime: normalized['Start time'] ? new Date(normalized['Start time']) : null,
    completionTime: normalized['Completion time'] ? new Date(normalized['Completion time']) : null,
    provider: extractProvider(normalized),
    overall: extractOverall(normalized),
    rawData: normalized,
  }

  return out
}

function extractProvider(row) {
  const providerKeys = Object.keys(row).filter(k =>
    k.toLowerCase().includes('who performed') ||
    k.toLowerCase().includes('provider') ||
    k.toLowerCase().includes('physician') ||
    k.toLowerCase().includes('doctor')
  )
  for (const k of providerKeys) {
    if (row[k]) return row[k]
  }
  return null
}

function extractOverall(row) {
  const overallKeys = Object.keys(row).filter(k =>
    k.toLowerCase().includes('overall') ||
    k.toLowerCase().includes('overall satisfaction') ||
    k.toLowerCase().includes('how satisfied')
  )
  for (const k of overallKeys) {
    const v = row[k]
    if (v != null) {
      const num = parseFloat(v)
      if (!isNaN(num)) return num
    }
  }
  return null
}

export async function fetchSurveyData(survey) {
  const buffer = await downloadFile(survey.fileId)
  const rows = parseExcel(buffer)
  return rows.map(normalizeRow)
}

export async function fetchAllSurveys() {
  const results = {}
  await Promise.all(
    SURVEYS.map(async (survey) => {
      try {
        const data = await fetchSurveyData(survey)
        results[survey.id] = { data, error: null, survey }
      } catch (err) {
        results[survey.id] = { data: [], error: err.message, survey }
      }
    })
  )
  return results
}
