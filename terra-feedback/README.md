# Terra Fertility — Patient Feedback Dashboard

## Setup

### 1. Azure Credentials (Netlify Environment Variables)
In Netlify → Site Configuration → Environment Variables, add:
- `VITE_TENANT_ID` = 6aa7b4c9-14aa-4f24-8403-ef5699454f98
- `VITE_CLIENT_ID` = 8f77ab0e-bdac-4d76-93ec-ab29289ee180
- `VITE_CLIENT_SECRET` = (your Azure app client secret)

### 2. Deploy to Netlify
Push this repo to GitHub, then connect to Netlify.
Build command: `npm run build`
Publish directory: `dist`

### 3. Local Development
cp .env.example .env.local
# Edit .env.local with your client secret
npm install
npm run dev

## Survey Files
All 5 surveys are pre-configured to read from pbortoletto@terrafertility.com's OneDrive:
- Post-IUI Survey
- Post-Embryo Transfer Survey
- New Patient Visit Survey
- Post-Production Survey
- Post-Office Procedure Survey

## Auto-Refresh
Data refreshes every 5 minutes automatically. Manual refresh available in sidebar.
