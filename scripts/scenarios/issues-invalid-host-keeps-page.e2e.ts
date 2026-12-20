import { expect } from "e2e";

import { test, WEB } from "./t9.ts";

test("An invalid host filter keeps the Issues page open", WEB, async ({ t9, app, browser }) => {
  await t9.project("demo");
  await t9.open("/issues?host=true");

  await app.screenshot("issues-invalid-host");
  await expect(browser.locator("h1")).toHaveText("Issues");
});
