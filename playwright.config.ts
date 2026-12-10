import { defineConfig, devices } from "@playwright/test";

const { CI } = process.env;

export default defineConfig({
  testDir: "./tests",
  testMatch: "**/*.spec.ts",
  timeout: 30000,
  expect: { timeout: 7000 },
  fullyParallel: true,
  forbidOnly: !!CI,
  retries: CI ? 1 : 0,
  workers: 1,
  reporter: "list",
  use: {
    baseURL: "http://admin.localhost:5175",
    channel: "chromium",
    ...devices["Desktop Chrome"],
    viewport: { width: 1440, height: 1000 },
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  webServer: {
    command: "npm run dev",
    url: "http://127.0.0.1:5175/favicon.svg",
    reuseExistingServer: false,
    env: {
      NEXT_PUBLIC_DEMO_MODE: "false",
      NEXT_PUBLIC_API_BASE_URL: "http://api.localhost:5175",
      RESQ_ROOT_DOMAIN: "localhost",
      RESQ_PLATFORM_HOST: "admin.localhost",
    },
    timeout: 120000,
  },
});
