import { describe, expect, it, vi } from "vite-plus/test";

class FakeMediaQueryList extends EventTarget {
  constructor(public matches: boolean) {
    super();
  }
  media = "(prefers-color-scheme: dark)";
  flip(matches: boolean) {
    this.matches = matches;
    this.dispatchEvent(new Event("change"));
  }
}

const realMatchMedia = window.matchMedia;

async function loadThemeModuleWithSystemDark(systemDark: boolean) {
  localStorage.clear();
  document.documentElement.classList.remove("dark");
  const mq = new FakeMediaQueryList(systemDark);
  window.matchMedia = ((query: string) =>
    query === mq.media ? mq : realMatchMedia.call(window, query)) as typeof window.matchMedia;
  vi.resetModules();
  const theme = await import("./useTheme");
  return {
    mq,
    theme,
    [Symbol.dispose]: () => {
      window.matchMedia = realMatchMedia;
    },
  };
}

describe("default appearance before the first subscriber", () => {
  it.each([true, false] as const)(
    "stays light when the OS is dark=%s until System is chosen",
    async (systemDark) => {
      using system = await loadThemeModuleWithSystemDark(systemDark);
      const { mq, theme } = system;
      expect(document.documentElement.classList.contains("dark")).toBe(false);
      expect(theme.getRenderedAppearance()).toBe("light");

      mq.flip(!systemDark);
      const unsubscribe = theme.subscribeRenderedAppearance(() => {});

      expect(document.documentElement.classList.contains("dark")).toBe(false);
      expect(theme.getRenderedAppearance()).toBe("light");
      unsubscribe();
    },
  );
});
