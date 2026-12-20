import { assert, describe, it } from "vite-plus/test";

import { T9_PIERRE_ICONS } from "./pierre-icons";

describe("Pierre file icons", () => {
  it("ships every custom icon referenced by the extended resolver", () => {
    const customIconNames = new Set(
      [
        ...Object.values(T9_PIERRE_ICONS.byFileName),
        ...Object.values(T9_PIERRE_ICONS.byFileExtension),
      ].filter((name) => name.startsWith("t9-")),
    );
    for (const iconName of customIconNames) {
      assert.include(T9_PIERRE_ICONS.spriteSheet, `id="${iconName}"`);
    }
  });
});
