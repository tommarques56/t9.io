import { expect, it } from "vite-plus/test";

import { headerReservedTitleWidth } from "./header-items-width";

it("reserves glass button width so a reconnecting title stops before home actions", () => {
  // Phone home: New thread and search.
  expect(
    headerReservedTitleWidth({
      canGoBack: false,
      searchButton: true,
      leadingCount: 0,
      trailingCount: 2,
      liquidGlass: true,
    }),
  ).toBe(218);
});

it("keeps the older 44pt buttons when Liquid Glass is off", () => {
  expect(
    headerReservedTitleWidth({
      canGoBack: false,
      searchButton: true,
      leadingCount: 0,
      trailingCount: 2,
      liquidGlass: false,
    }),
  ).toBe(176);
});
