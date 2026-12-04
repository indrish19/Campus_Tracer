import { test, expect } from '@playwright/test';

test.describe('Landing & Styleguide Journey', () => {
  test('renders landing page with live statistics and hero typography', async ({ page }) => {
    await page.goto('/');

    // Check title and Brand
    await expect(page.locator('body')).toContainText('Campus Tracer');

    // Verify Outlined Display title in Hero
    await expect(page.locator('.outlined-title-box, h1')).toBeVisible();

    // Verify Public Telemetry Stats strip
    await expect(page.getByText(/Students Tracked/i)).toBeVisible();
    await expect(page.getByText(/Repositories Synced/i)).toBeVisible();
    await expect(page.getByText(/Commits Analyzed/i)).toBeVisible();

    // Verify Sign In CTA navigates to /login
    const signInCta = page.getByRole('link', { name: /Sign in/i }).first();
    await expect(signInCta).toBeVisible();
    await signInCta.click();
    await expect(page).toHaveURL('/login');
  });

  test('renders typography styleguide token reference', async ({ page }) => {
    await page.goto('/styleguide');

    // Verify Styleguide Header & Design Tokens
    await expect(page.getByText('DESIGN SYSTEM // STYLEGUIDE')).toBeVisible();
    await expect(page.getByText('DEVELOPER SPECIFICATION')).toBeVisible();
    await expect(page.getByRole('heading', { name: /Font Families/i })).toBeVisible();
    await expect(page.getByText('Montserrat', { exact: true })).toBeVisible();
    await expect(page.getByText('Inter', { exact: true })).toBeVisible();
    await expect(page.getByText('JetBrains Mono', { exact: true })).toBeVisible();
  });
});
