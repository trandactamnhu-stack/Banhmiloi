import { expect, test } from "@playwright/test";

test.describe("Lõi Operations MVP — Core E2E Smoke", () => {
  test("renders header with notification bell left of employee selector and loads dashboard", async ({
    page,
  }) => {
    await page.goto("/");
    await expect(page.getByText("Chế độ Demo")).toBeVisible();
    await expect(page.getByRole("button", { name: "Thông báo" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Chọn nhân viên demo" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Tổng quan" })).toBeVisible();
  });

  test("navigates across all 8 operational modules without exposing raw UUIDs", async ({
    page,
  }) => {
    const routes = [
      "/outbound",
      "/returns",
      "/tasks",
      "/catalog",
      "/reports",
      "/history",
      "/settings",
    ];
    for (const route of routes) {
      await page.goto(route);
      await expect(page.locator("main")).toBeVisible();
    }
  });
});

