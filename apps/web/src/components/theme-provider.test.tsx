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
  it("renders its children and forwards the layout's props to next-themes", () => {
    render(
      <ThemeProvider
        attribute="class"
        defaultTheme="system"
        enableSystem
        disableTransitionOnChange
        nonce="csp-nonce"
      >
        <p>themed child</p>
      </ThemeProvider>,
    );

    expect(screen.getByText("themed child")).toBeInTheDocument();
    expect(nextThemesProps).toHaveBeenCalledWith(
      expect.objectContaining({
        attribute: "class",
        defaultTheme: "system",
        enableSystem: true,
        disableTransitionOnChange: true,
        nonce: "csp-nonce",
      }),
    );
  });
});
