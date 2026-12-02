import { defineConfig, devices } from "@playwright/test";

const port = Number(process.env.PLAYWRIGHT_PORT ?? "8081");
const baseURL = process.env.PLAYWRIGHT_BASE_URL ?? `http://127.0.0.1:${port}`;
const useWebServer = process.env.PLAYWRIGHT_USE_WEBSERVER !== "0";
const viewport =
  process.env.UX_AUDIT_VIEWPORT === "mobile"
    ? { width: 390, height: 844 }
    : { width: 1440, height: 900 };

export default defineConfig({
  testDir: "./tests/ui",
  fullyParallel: false,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 1 : undefined,
  reporter: [
    ["list"],
    ["html", { outputFolder: "artifacts/playwright/report", open: "never" }],
  ],
  outputDir: "artifacts/playwright/results",
  snapshotPathTemplate: "{testDir}/__snapshots__/{testFilePath}/{arg}{ext}",
  // The web target boots a cold Metro bundle and several specs navigate the
  // full Expo app; 30s (the Playwright default) is too tight when two workers
  // share the dev server. 90s keeps failure detection prompt without timing
  // out healthy-but-slow renders.
  timeout: 90_000,
  expect: {
    timeout: 20_000,
    toHaveScreenshot: {
      maxDiffPixelRatio: 0.02,
      threshold: 0.2,
    },
  },
  use: {
    baseURL,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    video: "retain-on-failure",
    viewport,
    navigationTimeout: 60_000,
    actionTimeout: 20_000,
  },
  webServer: useWebServer
    ? {
        command: `npx expo start --web --port ${port}`,
        url: baseURL,
        timeout: 300_000,
        reuseExistingServer: !process.env.CI,
        env: {
          ...process.env,
          // Set here (not as a `VAR=` command prefix) so the server also
          // starts from Windows shells, which do not understand that syntax.
          CI: '1',
          EXPO_NO_DEV_TOOLS: '1',
        },
      }
    : undefined,
  projects: [
    {
      name: "chromium",
      // `devices["Desktop Chrome"]` carries its own 1280x720 viewport; apply
      // the configured viewport after the spread so `UX_AUDIT_VIEWPORT=mobile`
      // and the default 1440x900 actually take effect.
      use: { ...devices["Desktop Chrome"], viewport },
    },
  ],
});
