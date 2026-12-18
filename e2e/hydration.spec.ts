import { test, expect } from "@playwright/test";

// M6 · 水合/运行时安全冒烟：无 hydration mismatch、无未捕获异常。
const PAGES = [
  "/",
  "/archive",
  "/health",
  "/profile/april/december",
  "/admin_tools",
  "/admin_tools/admin_edit",
  "/upload",
  "/Extra-Function/litematic-converter",
  "/Extra-Function/litematic-preview",
  "/not-a-page",
];

for (const path of PAGES) {
  test(`no hydration mismatch or uncaught errors on ${path}`, async ({ page }) => {
    const problems: string[] = [];
    page.on("console", (msg) => {
      if (
        (msg.type() === "warning" || msg.type() === "error") &&
        /hydrat|did not match|server rendered|mismatch|Minified React error #(?:418|423|425)\b/i.test(
          msg.text(),
        )
      ) {
        problems.push(msg.text());
      }
    });
    page.on("pageerror", (err) => problems.push(String(err)));

    await page.goto(path, { waitUntil: "networkidle" });
    expect(problems).toEqual([]);
  });
}
