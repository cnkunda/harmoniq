import { test } from "@playwright/test";
import { loadRouteDefinitions } from "../routes";
import { captureRouteArtifacts, writeCaptureManifest } from "./support/capture";
import {
  installUxAuditApiMocks,
  seedUxAuditState,
  waitForUxAuditDb,
} from "./support/uxSeed";

const routes = loadRouteDefinitions();
const captureResults: Awaited<ReturnType<typeof captureRouteArtifacts>>[] = [];

test.describe.configure({ mode: "serial" });
// Route crawl with full renders (AlphaTab scores, waveforms) — heavy routes
// run close to the default 30s budget.
test.setTimeout(120_000);

test.beforeEach(async ({ page }) => {
  // Seed by default: an unseeded capture silently records empty screens, and
  // the UX loop/Paper triage then audits screenshots that never showed the app.
  // Set UX_AUDIT_SEED=0 only when deliberately capturing empty states.
  if (process.env.UX_AUDIT_SEED === "0") return;
  await installUxAuditApiMocks(page);
  await page.goto("/");
  await waitForUxAuditDb(page);
  await seedUxAuditState(page);
});

for (const route of routes) {
  test(`capture route artifacts: ${route.path}`, async ({ page }) => {
    const capture = await captureRouteArtifacts(page, route);
    captureResults.push(capture);
  });
}

test.afterAll(async () => {
  writeCaptureManifest(captureResults);
});

