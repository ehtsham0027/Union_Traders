import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { chromium, expect } from "@playwright/test";
import { createServer } from "vite";

// Layout-only acceptance: intercept every API request; never start a backend or access a database.
const vite = await createServer({ server: { host: "127.0.0.1", port: 0 } });
await vite.listen();
const browser = await chromium.launch({ headless: true, channel: process.env.PLAYWRIGHT_CHANNEL || "chrome" });
try {
  const page = await browser.newPage({ reducedMotion: "reduce" });
  let setup = false;
  await page.route("**/api/v1/**", route => {
    const path = new URL(route.request().url()).pathname;
    const unauthenticated = path.endsWith("/auth/me");
    const login = path.endsWith("/auth/login");
    return route.fulfill({
      status: unauthenticated || login ? 401 : 200,
      contentType: "application/json",
      body: JSON.stringify(path.endsWith("/installation/status") ? { installed: true }
        : path.endsWith("/auth/status") ? { setupRequired: setup }
        : { error: "The email address or password is incorrect. Please check your details and try again." }),
    });
  });
  const base = vite.resolvedUrls!.local[0];
  await mkdir("artifacts/login-layout", { recursive: true });
  for (const [width, height] of [[1920, 875], [1280, 583], [1366, 768], [1024, 600], [768, 600], [390, 844], [375, 667]]) {
    await page.setViewportSize({ width, height });
    await page.goto(base);
    const submit = page.getByRole("button", { name: "Sign in to your account", exact: true });
    await expect(submit).toBeEnabled();
    // Motion's initial translation is transient; test the settled layout.
    await page.locator(".ut-login-card").evaluate(async () => {
      await new Promise(resolve => setTimeout(resolve, 900));
    });
    const dimensions = await page.evaluate(() => ({
      height: document.documentElement.scrollHeight, width: document.documentElement.scrollWidth,
    }));
    assert.ok(dimensions.height <= height + 1, `${width}x${height}: vertical overflow ${dimensions.height}`);
    assert.ok(dimensions.width <= width, `${width}x${height}: horizontal overflow`);
    for (const selector of ["#email", "#password", ".ut-login-submit", ".ut-login-panel-footer"]) {
      const rect = await page.locator(selector).boundingBox();
      assert.ok(rect && rect.y >= 0 && rect.y + rect.height <= height + 1, `${selector} fits ${width}x${height}`);
    }
    await page.screenshot({ path: `artifacts/login-layout/login-${width}x${height}.png` });
    await page.getByLabel("Email address", { exact: true }).fill("synthetic@example.test");
    await page.getByLabel("Password", { exact: true }).fill("synthetic-password");
    await submit.click();
    await expect(page.getByRole("alert")).toContainText("incorrect");
    await submit.scrollIntoViewIfNeeded();
    await expect(submit).toBeInViewport();
    await page.getByRole("button", { name: "Forgot password?", exact: true }).click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await page.getByRole("button", { name: "Back to sign in", exact: true }).click();
    console.log(`PASS ${width}x${height}: no login scroll; fields, error and recovery accessible`);
  }
  setup = true;
  await page.setViewportSize({ width: 375, height: 667 });
  await page.goto(base);
  await expect(page.getByLabel("Installation key", { exact: true })).toBeVisible();
  await page.getByLabel("Installation key", { exact: true }).scrollIntoViewIfNeeded();
  await expect(page.getByLabel("Installation key", { exact: true })).toBeInViewport();
  await page.getByRole("button", { name: "Create administrator", exact: true }).scrollIntoViewIfNeeded();
  await expect(page.getByRole("button", { name: "Create administrator", exact: true })).toBeInViewport();
  console.log("PASS expanded administrator setup remains scrollable and accessible on small screens");
} finally {
  await browser.close();
  await vite.close();
}
