import { defineConfig } from '@playwright/test';
// Set CHROMIUM_PATH to use an already-installed Chromium; otherwise run `npx playwright install chromium` once.
const executablePath = process.env.CHROMIUM_PATH;
export default defineConfig({
  testDir: 'tests', timeout: 60_000, fullyParallel: false, workers: 1, retries: 0,
  webServer: { command: 'npx vite preview --host 127.0.0.1 --port 4173 --strictPort', url: 'http://127.0.0.1:4173',  reuseExistingServer: true },
  use: { baseURL: 'http://127.0.0.1:4173', viewport: { width: 1360, height: 900 }, launchOptions: { executablePath, args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] } },
});
