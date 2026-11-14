import { defineConfig } from '@playwright/test'
import process from 'node:process'

const python = process.env.LUNASITE_PYTHON ?? 'python'
export default defineConfig({
  testDir: './e2e',
  use: { baseURL: 'http://127.0.0.1:8010', channel: process.env.LUNASITE_BROWSER },
  webServer: {
    command: `"${python}" -m uvicorn backend.app.server:app --host 127.0.0.1 --port 8010`,
    cwd: '..',
    url: 'http://127.0.0.1:8010/api/health',
    timeout: 20000,
    reuseExistingServer: false,
  },
})
