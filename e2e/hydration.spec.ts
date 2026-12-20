import { test, expect } from "@playwright/test";

// Catch hydration mismatches and uncaught runtime exceptions.
const pages = [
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

for (const path of pages) {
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
