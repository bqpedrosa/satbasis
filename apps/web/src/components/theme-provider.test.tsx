import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { THEME_BOOTSTRAP_SCRIPT, THEME_STORAGE_KEY } from "@/lib";
import { ThemeProvider, useTheme } from "./theme-provider";

const ThemeProbe = () => {
  const { theme } = useTheme();

  return <p>{theme}</p>;
};

const runBootstrap = (stored: string | null) => {
  if (stored === null) {
    localStorage.removeItem(THEME_STORAGE_KEY);
  } else {
    localStorage.setItem(THEME_STORAGE_KEY, stored);
  }

  document.documentElement.className = "";
  new Function(THEME_BOOTSTRAP_SCRIPT)();
};

afterEach(() => {
  localStorage.clear();
  document.documentElement.className = "";
  vi.unstubAllGlobals();
});

describe("ThemeProvider", () => {
  it("applies the stored theme from the server-rendered bootstrap", async () => {
    const cases: ReadonlyArray<{ stored: string | null; dark: boolean }> = [
      { stored: "dark", dark: true },
      { stored: "light", dark: false },
      { stored: "system", dark: false },
      { stored: null, dark: false },
    ];

    for (const { stored, dark } of cases) {
      runBootstrap(stored);

      expect(document.documentElement.classList.contains("dark")).toBe(dark);
      expect(document.documentElement.classList.contains("light")).toBe(!dark);
    }

    vi.stubGlobal(
      "matchMedia",
      (query: string) =>
        ({
          matches: true,
          media: query,
          onchange: null,
          addListener: () => {},
          removeListener: () => {},
          addEventListener: () => {},
          removeEventListener: () => {},
          dispatchEvent: () => false,
        }) as unknown as typeof matchMedia,
    );
    runBootstrap("system");

    expect(document.documentElement.classList.contains("dark")).toBe(true);
    expect(document.documentElement.classList.contains("light")).toBe(false);

    localStorage.setItem(THEME_STORAGE_KEY, "dark");
    render(
      <ThemeProvider>
        <ThemeProbe />
      </ThemeProvider>,
    );

    expect(await screen.findByText("dark")).toBeInTheDocument();
  });
});
