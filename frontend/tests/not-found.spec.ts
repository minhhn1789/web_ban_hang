import { expect, test } from "@playwright/test";

for (const width of [390, 768, 1024, 1440]) {
  test(`404 hướng dẫn quay lại đúng khu vực ở ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    for (const route of [
      { path: "/duong-dan-khong-ton-tai", label: "Về cửa hàng hoa", href: "/products" },
      { path: "/admin/duong-dan-khong-ton-tai", label: "Về tổng quan quản trị", href: "/admin" },
    ]) {
      await page.goto(route.path);
      await expect(page.getByRole("heading", { name: "Không tìm thấy trang", level: 1 })).toBeVisible();
      await expect(page.getByRole("img", { name: "Minh họa cành hoa trang trí" })).toBeVisible();
      await expect(page.getByRole("link", { name: route.label })).toHaveAttribute("href", route.href);
      const dimensions = await page.evaluate(() => ({
        viewport: document.documentElement.clientWidth,
        page: document.documentElement.scrollWidth,
      }));
      expect(dimensions.page, `${route.path} không tràn ngang`).toBeLessThanOrEqual(dimensions.viewport + 1);
      await page.keyboard.press("Tab");
      await expect(page.getByRole("link", { name: route.label })).toBeFocused();
      const focusStyle = await page.evaluate(() => ({
        outlineStyle: getComputedStyle(document.activeElement!).outlineStyle,
        outlineWidth: getComputedStyle(document.activeElement!).outlineWidth,
      }));
      expect(focusStyle.outlineStyle).not.toBe("none");
      expect(Number.parseFloat(focusStyle.outlineWidth)).toBeGreaterThan(0);
    }
  });
}
