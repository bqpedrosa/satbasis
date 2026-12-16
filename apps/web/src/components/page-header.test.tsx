import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { PageHeader } from "./page-header";

describe("PageHeader", () => {
  it("renders the title and description in one header block", () => {
    render(<PageHeader title="Settings" description="Preferences" />);

    const header = screen.getByRole("banner");

    expect(
      within(header).getByRole("heading", { level: 1, name: "Settings" }),
    ).toBeInTheDocument();
    expect(within(header).getByText("Preferences")).toBeInTheDocument();
  });

  it("renders the title as a level-one heading", () => {
    render(<PageHeader title="Home" />);

    expect(
      screen.getByRole("heading", { level: 1, name: "Home" }),
    ).toBeInTheDocument();
  });

  it("renders no description element when the description is omitted", () => {
    render(<PageHeader title="Home" />);

    const header = screen.getByRole("banner");

    expect(header.querySelector("p")).toBeNull();
  });
});
