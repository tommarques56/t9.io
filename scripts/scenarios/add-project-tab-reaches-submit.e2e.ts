import { expect } from "e2e";

import { test, WEB } from "./t9.ts";

test(
  "Tab moves from the add-project Git URL field to its submit button",
  WEB,
  async ({ t9, app, screen, browser }) => {
    await t9.project("demo");
    await t9.open();

    await screen.getByRole("combobox", "Projects").tap();
    await screen.getByRole("option", "Add project").tap();
    await screen.getByText("Git URL").tap();
    await screen.getByRole("combobox").fill("https://github.com/pingdotgg/t9io.git");
    const submit = screen.getByRole("button", "Continue (Enter)");
    await expect(submit).toBeEnabled();

    await browser.keyboard.press("Tab");
    await app.screenshot("after-tab");
    await expect(submit).toBeFocused();
  },
);
