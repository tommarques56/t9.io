import { expect } from "e2e";

import { test, WEB } from "./t9.ts";

test("Thread search starts snippets with a whole emoji", WEB, async ({ t9, app, screen }) => {
  const project = await t9.project("demo");
  const thread = await t9.thread({ project, title: "Weekly notes", messages: ["Start"] });
  await t9.open(thread);

  const composer = screen.getByRole("textbox");
  await composer.fill(`x${"👩‍💻".repeat(6)}--needlesample`);
  await composer.press("Enter");
  await screen.getByText("second fixture turn complete", { exact: false }).waitFor();

  await screen.getByRole("combobox", "Search threads").fill("needlesample");
  const results = screen.getByRole("listbox", "Thread search results");
  await results.getByText("needlesample", { exact: true }).waitFor();
  await app.screenshot("thread-search-snippet");
  await expect(results).toContainText(`…${"👩‍💻".repeat(4)}--needlesample`);
});
