import { defineConfig,devices } from '@playwright/test';
import { randomBytes } from 'node:crypto';
// Generated only for this run; no test code, password or seed endpoint in the app.
process.env.UG_TEST_PASSWORD??=randomBytes(24).toString('base64url');
process.env.UG_TEST_CODE??=randomBytes(3).toString('hex').toUpperCase();
process.env.UG_TEST_HTML_CODE??=randomBytes(3).toString('hex').toUpperCase();
export default defineConfig({
  testDir:'tests/browser',fullyParallel:false,workers:1,timeout:60000,expect:{timeout:10000},
  reporter:'list',use:{baseURL:'http://127.0.0.1:3198',viewport:{width:1440,height:900},screenshot:'only-on-failure',trace:'retain-on-failure'},
  projects:[{name:'chromium',use:{browserName:'chromium'}},{name:'firefox',use:{browserName:'firefox'}},{name:'webkit',use:{...devices['Desktop Safari'],viewport:{width:1440,height:900}}}],
  webServer:{command:'node --import tsx tests/browser-server.ts',url:'http://127.0.0.1:3198/health',reuseExistingServer:false,timeout:180000,gracefulShutdown:{signal:'SIGTERM',timeout:10000}},
});
