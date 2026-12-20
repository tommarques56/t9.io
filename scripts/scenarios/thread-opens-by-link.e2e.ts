import { expect } from "e2e";

import { test, WEB } from "./t9.ts";

test(
  "A seeded thread opens by its link and shows its history",
  WEB,
  async ({ t9, app, screen }) => {
    const project = await t9.project("demo");
    const thread = await t9.thread({
      project,
      title: "Earlier work",
      messages: ["first", "second"],
    });
    await t9.open(thread);

    await expect(screen.getByText("second fixture turn complete", { exact: false })).toBeVisible();
    await app.screenshot("thread");
  },
);
