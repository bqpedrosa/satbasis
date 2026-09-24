import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { PageHeader } from "./page-header";

describe("PageHeader", () => {
  it("renders the title as a level-one heading", () => {
    render(<PageHeader title="Home" />);

    expect(
      screen.getByRole("heading", { level: 1, name: "Home" }),
    ).toBeInTheDocument();
  });

  it("renders an optional description", () => {
    render(<PageHeader title="Home" description="Portfolio overview" />);

    expect(screen.getByText("Portfolio overview")).toBeInTheDocument();
  });
});
