import { render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { ThemeProvider } from "./theme-provider";

const nextThemesProps = vi.hoisted(() =>
  vi.fn<(props: Record<string, unknown>) => void>(),
);

vi.mock("next-themes", () => ({
  ThemeProvider: ({ children, ...props }: { children?: ReactNode }) => {
    nextThemesProps({ ...props, children });

    return children;
  },
}));

describe("ThemeProvider", () => {
  it("renders its children and hands every prop it is given to next-themes unchanged", () => {
    render(
      <ThemeProvider
        attribute="data-theme"
        defaultTheme="dark"
        enableSystem={false}
        disableTransitionOnChange={false}
        nonce="case-nonce"
      >
        <p>themed child</p>
      </ThemeProvider>,
    );

    expect(screen.getByText("themed child")).toBeInTheDocument();
    expect(nextThemesProps).toHaveBeenCalledWith(
      expect.objectContaining({
        attribute: "data-theme",
        defaultTheme: "dark",
        enableSystem: false,
        disableTransitionOnChange: false,
        nonce: "case-nonce",
      }),
    );
  });
});
