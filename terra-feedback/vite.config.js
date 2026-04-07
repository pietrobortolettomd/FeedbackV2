import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  define: {
    'import.meta.env.VITE_TENANT_ID': JSON.stringify(process.env.VITE_TENANT_ID),
    'import.meta.env.VITE_CLIENT_ID': JSON.stringify(process.env.VITE_CLIENT_ID),
    'import.meta.env.VITE_CLIENT_SECRET': JSON.stringify(process.env.VITE_CLIENT_SECRET),
  }
})
