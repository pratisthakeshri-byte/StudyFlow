import { test, expect } from "@playwright/test";

test.describe("StudyFlow End-to-End Verification", () => {
  test("desktop & mobile flows, manual subject entry, undo/redo, back/forward, and dark mode", async ({ page }) => {
    const errors = [];
    page.on("pageerror", (err) => errors.push(err.message));
    page.on("console", (msg) => {
      if (msg.type() === "error") errors.push(msg.text());
    });

    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/");

    // Dismiss Welcome Intro via Get Started CTA
    await page.click("#wi-get-started-btn");
    await expect(page.locator("#welcome-intro")).toBeHidden();

    // Add Assignment with manual subject (no datalist)
    await page.click('[data-page="add-assignment"]');
    await expect(page.locator("#subject-suggestions")).toHaveCount(0);
    await page.fill("#assignment-title", "Neural Networks Project");
    await page.fill("#assignment-subject", "Artificial Intelligence 410");
    await page.click("#form-submit-btn");

    await expect(page.locator("#assignments-list")).toContainText("Neural Networks Project");
    await expect(page.locator("#assignments-list")).toContainText("Artificial Intelligence 410");

    // Browser Back and Forward navigation
    await page.goBack();
    await expect(page.locator("#view-add-assignment")).toHaveClass(/active/);
    await page.goForward();
    await expect(page.locator("#view-assignments")).toHaveClass(/active/);

    // Undo and Redo
    await page.click("#undo-btn");
    await expect(page.locator("#assignments-list")).not.toContainText("Neural Networks Project");
    await page.click("#redo-btn");
    await expect(page.locator("#assignments-list")).toContainText("Neural Networks Project");

    // Dark Mode toggle + 8-Theme Studio verification
    await page.click("#theme-toggle-btn");
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    await page.click('[data-page="settings"]');
    await page.click('[data-set-theme="midnight-purple"]');
    await expect(page.locator("html")).toHaveAttribute("data-theme", "midnight-purple");
    await page.click('[data-set-theme="ocean-blue"]');
    await expect(page.locator("html")).toHaveAttribute("data-theme", "ocean-blue");

    // Interactive profile dropdown check
    await page.click("#topbar-avatar-btn");
    await expect(page.locator("#profile-menu-popover")).toBeVisible();

    // Mobile viewport overflow check
    await page.setViewportSize({ width: 375, height: 812 });
    const hasOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth
    );
    expect(hasOverflow).toBe(false);
    expect(errors).toEqual([]);
  });
});
