import assert from 'node:assert/strict';
import { chromium } from '@playwright/test';

// Run against the development frontend; all API calls are mocked, so no email is sent.
const browser = await chromium.launch({ headless: true, channel: process.env.PLAYWRIGHT_CHANNEL || 'chrome' });
try {
  const page = await browser.newPage();
  let fail = false;
  let unknown = false;
  await page.route('**/api/v1/**', async route => {
    const path = new URL(route.request().url()).pathname;
    const recovery = path.endsWith('/forgot-password');
    await route.fulfill({
      status: path.endsWith('/me') ? 401 : recovery && unknown ? 400 : recovery && fail ? 503 : recovery ? 202 : 200,
      json: path.endsWith('/installation/status') ? { installed: true }
        : path.endsWith('/auth/status') ? { setupRequired: false }
        : recovery ? unknown ? { error: 'This email is not registered. Enter the email address for your Union Traders account.' }
          : fail ? { error: 'Email recovery is unavailable. Contact your Super Admin to reset your password.' }
          : { message: 'Your password reset email has been sent. Check your inbox and spam folder.' }
        : {},
    });
  });
  await page.goto(process.env.RECOVERY_UI_URL || 'http://127.0.0.1:5173');
  await page.getByRole('button', { name: 'Forgot password?' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Account email').fill('registered@example.test');
  await dialog.getByRole('button', { name: 'Send reset link' }).click();
  const confirmation = dialog.getByRole('status');
  await confirmation.waitFor();
  assert.match(await confirmation.innerText(), /Your password reset email has been sent/);
  const colors = await confirmation.evaluate(el => ({ color: getComputedStyle(el).color, background: getComputedStyle(el).backgroundColor }));
  assert.equal(colors.color, 'rgb(35, 118, 83)');
  assert.equal(colors.background, 'rgb(239, 250, 244)');
  assert.equal(await dialog.getByRole('button', { name: 'Send reset link' }).isDisabled(), true);
  await dialog.getByRole('button', { name: 'Back to sign in' }).click();
  await dialog.waitFor({ state: 'hidden' });
  fail = true;
  await page.getByRole('button', { name: 'Forgot password?' }).click();
  await dialog.getByLabel('Account email').fill('test@example.test');
  await dialog.getByRole('button', { name: 'Send reset link' }).click();
  const error = dialog.getByRole('alert');
  await error.waitFor();
  assert.match(await error.innerText(), /Email recovery is unavailable/);
  assert.equal(await error.evaluate(el => getComputedStyle(el).color), 'rgb(184, 74, 67)');
  assert.equal(await dialog.getByRole('button', { name: 'Send reset link' }).isEnabled(), true);
  fail = false;
  unknown = true;
  await dialog.getByLabel('Account email').fill('unknown@example.test');
  await dialog.getByRole('button', { name: 'Send reset link' }).click();
  await page.getByText('This email is not registered. Enter the email address for your Union Traders account.', { exact: true }).waitFor();
  assert.equal(await dialog.getByRole('status').count(), 0);
  assert.equal(await dialog.getByRole('button', { name: 'Send reset link' }).isEnabled(), true);
  console.log('PASS: recovery confirmation is readable; errors are visible and allow retry.');
} finally {
  await browser.close();
}
