import type { Page } from "@playwright/test";

/**
 * Hide Expo's web dev-only chrome before visual captures.
 *
 * `.__expo_fast_refresh` is rendered by `expo/src/environment/DevLoadingView.web.tsx`
 * and appears/disappears with dev-server state, so it must never be part of a
 * committed baseline.
 */
export async function hideDevOverlay(page: Page): Promise<void> {
  await page.addStyleTag({
    content:
      '[class*="__expo_fast_refresh"] { display: none !important; }' +
      ' #expo-dev-menu, .expo-dev-menu, [data-testid="expo-dev-menu"] { display: none !important; }' +
      // Shadow-DOM LogBox error toast (dev-only, not design surface).
      ' #error-toast, #expo-error-overlay, .expo-error-overlay { display: none !important; visibility: hidden !important; }',
  });
}
