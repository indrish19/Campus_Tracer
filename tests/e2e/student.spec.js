import { test, expect } from '@playwright/test';

test.describe('Student User Journey', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/login');
  });

  test('signs in as student demo and navigates through core student modules', async ({ page }) => {
    // Check page title and login card
    await expect(page.locator('h1')).toContainText('Sign in to Campus Tracer');

    // Fast-sign in using Demo Student
    const studentDemoBtn = page.getByRole('button', { name: 'Student Demo' });
    await expect(studentDemoBtn).toBeVisible();
    await studentDemoBtn.click();

    // Verify redirection to student dashboard
    await expect(page).toHaveURL(/\/student/);
    await expect(page.locator('body')).toContainText('WELCOME BACK');

    // Verify KPI Cards Row
    await expect(page.getByText('TOTAL COMMITS')).toBeVisible();
    await expect(page.getByText('CURRENT STREAK')).toBeVisible();
    await expect(page.getByText('ACTIVE DAYS')).toBeVisible();

    // 1. Test Contribution Activity Page (Resolved screenshot bug)
    await page.goto('/student/activity');
    await expect(page).toHaveURL('/student/activity');
    await expect(page.locator('body')).not.toHaveText('');
    await expect(page.getByText('ACTIVITY DENSITY')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Contribution Graph' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Daily Heatmap' })).toBeVisible();

    // 2. Test Leaderboard Page (Resolved screenshot 404 bug)
    await page.goto('/student/leaderboard');
    await expect(page).toHaveURL('/student/leaderboard');
    await expect(page.locator('body')).not.toContainText('404');
    await expect(page.locator('body')).not.toContainText('Lost in the Cosmos');
    await expect(page.getByRole('heading', { name: 'Developer Leaderboard' })).toBeVisible();

    // 3. Test Repositories Page & Telemetry
    await page.goto('/student/repositories');
    await expect(page).toHaveURL('/student/repositories');
    await expect(page.getByText('CODEBASES')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Repositories' })).toBeVisible();

    // 4. Test Skills Matrix
    await page.goto('/student/skills');
    await expect(page).toHaveURL('/student/skills');
    await expect(page.locator('body')).toContainText('Skills');

    // 5. Test Data Passport modal trigger from navbar
    const dataPassportBtn = page.getByRole('button', { name: 'Data passport' });
    if (await dataPassportBtn.isVisible()) {
      await dataPassportBtn.click();
      await expect(page.getByRole('link', { name: 'Review Full Data Passport' })).toBeVisible();
    }
  });
});
