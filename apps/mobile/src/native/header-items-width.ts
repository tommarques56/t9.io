import { createContext } from "react";

/** Width a header's own buttons and margins take beside a custom title, which RN sizes itself. */
export const HeaderItemsWidthContext = createContext<number | null>(null);

/** UIKit's leading and trailing bar margins. */
export const HEADER_BAR_MARGINS = 32;
/** Width of a standard bar button. */
export const HEADER_BAR_BUTTON_WIDTH = 44;
/** iOS 26 glass capsules run wider than the old 44pt buttons. */
export const HEADER_GLASS_BUTTON_EXTRA = 10;
/** Gap kept between a custom title and the first bar button. */
export const HEADER_TITLE_CLEARANCE = 12;
/** Gap between a grouped action capsule and a separate search button. */
export const HEADER_SEARCH_GROUP_GAP = 12;

export function headerReservedTitleWidth(input: {
  readonly canGoBack: boolean;
  readonly searchButton: boolean;
  readonly leadingCount: number;
  readonly trailingCount: number;
  readonly liquidGlass: boolean;
}): number {
  const buttonWidth =
    HEADER_BAR_BUTTON_WIDTH + (input.liquidGlass ? HEADER_GLASS_BUTTON_EXTRA : 0);
  const buttonCount =
    (input.canGoBack ? 1 : 0) +
    (input.searchButton ? 1 : 0) +
    input.leadingCount +
    input.trailingCount;
  const searchGap =
    input.liquidGlass && input.searchButton && input.trailingCount > 0
      ? HEADER_SEARCH_GROUP_GAP
      : 0;
  return (
    HEADER_BAR_MARGINS +
    HEADER_TITLE_CLEARANCE +
    buttonCount * buttonWidth +
    searchGap
  );
}
