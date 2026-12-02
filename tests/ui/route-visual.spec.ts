import { expect, test } from "@playwright/test";
import { loadRouteDefinitions } from "../routes";
import { hideDevOverlay } from "./support/hideDevOverlay";

const routes = loadRouteDefinitions();

test.describe.configure({ mode: "serial", timeout: 300_000 });
// First navigation pays for the cold Metro bundle; give it the same budget as
// the @smoke suite so a cold CI runner does not time out before paint.
test.use({ navigationTimeout: 240_000 });

for (const route of routes) {
  test(`@visual visual baseline: ${route.path}`, async ({ page }) => {
    await page.goto(route.path, { waitUntil: "domcontentloaded" });
    try {
      await page.waitForLoadState("networkidle", { timeout: 15_000 });
    } catch {
      // Ignore when the app keeps long-lived requests open.
    }
    await page.waitForTimeout(500);
    await hideDevOverlay(page);

    const routeKey = route.path === "/" ? "root" : route.path.replaceAll("/", "__").replaceAll(":", "_");
    await expect(page).toHaveScreenshot(`${routeKey}-viewport.png`, {
      fullPage: false,
      timeout: 30_000,
    });
    await expect(page).toHaveScreenshot(`${routeKey}-fullpage.png`, {
      fullPage: true,
      timeout: 30_000,
    });
  });
}

