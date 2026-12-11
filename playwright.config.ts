import { defineConfig, devices } from "@playwright/test";
import { BASE_URL } from "./e2e/base-url";

// En esta máquina: PLAYWRIGHT_CHROMIUM_PATH=/home/siramong/.cache/ms-playwright/chromium_headless_shell-1254/chrome-headless-shell-linux64/chrome-headless-shell
const executablePath = process.env.PLAYWRIGHT_CHROMIUM_PATH;

export default defineConfig({
  testDir: "./e2e",
  // Un solo worker: los casos son una secuencia contra una base compartida (ventas, stock, facturas).
  workers: 1,
  fullyParallel: false,
  retries: 0,
  timeout: 180_000,
  expect: { timeout: 20_000 },
  reporter: [["list"]],
  outputDir: "test-results",
  use: {
    ...devices["Desktop Chrome"],
    baseURL: BASE_URL,
    viewport: { width: 1280, height: 900 },
    locale: "es-EC",
    timezoneId: "America/Guayaquil",
    actionTimeout: 30_000,
    navigationTimeout: 45_000,
    trace: "retain-on-failure",
    launchOptions: executablePath ? { executablePath } : {},
  },
});
