import { defineConfig } from '@playwright/test';
import { existsSync } from 'node:fs';
import { loadEnvFile } from 'node:process';

if (existsSync('.env.local')) loadEnvFile('.env.local');
const baseURL = process.env.CICLO_TEST_BASE_URL || 'http://127.0.0.1:3000';
export default defineConfig({
  testDir: './tests/e2e',
  workers: 1,
  timeout: 70_000,
  expect: { timeout: 12_000 },
  use: {
    baseURL,
    ...(process.env.CICLO_TEST_CHROME ? { channel: 'chrome' } : {}),
    viewport: { width: 1440, height: 900 },
    screenshot: 'only-on-failure',
    trace: 'off',
    video: 'off',
  },
  webServer: process.env.CICLO_TEST_BASE_URL ? undefined : {
    command: 'npm run dev -- --hostname 127.0.0.1',
    url: baseURL,
    reuseExistingServer: !process.env.CI,
  },
});
