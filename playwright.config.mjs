import fs from 'node:fs';
import path from 'node:path';
import { defineConfig, devices } from '@playwright/test';

/**
 * E2E runs against an isolated config + data root (`.orbit-e2e/`, gitignored)
 * on port 5819 so the real `data/` and port 5800 are never touched.
 */
const e2eDir = path.join(process.cwd(), '.orbit-e2e');
const configFile = path.join(e2eDir, 'orbit.config.yaml');
const dataRoot = path.join(e2eDir, 'data');

if (!fs.existsSync(e2eDir)) fs.mkdirSync(e2eDir, { recursive: true });
if (!fs.existsSync(configFile)) {
  fs.writeFileSync(
    configFile,
    `defaultTheme: linear-dark
accentColor: theme
fontStyle: sans
language: zh-CN
storage:
  dataRoot: "${dataRoot.split(path.sep).join('/')}"
notes:
  autosaveDelayMs: 600
  maxKeywords: 10
  enableLocalHistory: false
`,
    'utf8',
  );
}
process.env.ORBIT_E2E_CONFIG = configFile;

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: [['list']],
  globalSetup: './e2e/global-setup.mjs',
  use: {
    baseURL: 'http://127.0.0.1:5819',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } },
    },
  ],
  webServer: {
    command: 'npx next dev -H 127.0.0.1 -p 5819',
    url: 'http://127.0.0.1:5819',
    reuseExistingServer: false,
    timeout: 180_000,
    env: {
      ...process.env,
      ORBIT_CONFIG_FILE: configFile,
    },
  },
});
