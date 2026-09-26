import { fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { describe, expect, it, vi } from "vitest";
import messages from "../../../../messages/en.json";
import { RangeSelector } from "./range-selector";

const renderSelector = (onChange = vi.fn()) => {
  render(
    <NextIntlClientProvider locale="en" messages={messages}>
      <RangeSelector value="1M" onChange={onChange} />
    </NextIntlClientProvider>,
  );

  return onChange;
};

describe("RangeSelector", () => {
  it("renders every range option", () => {
    renderSelector();

    for (const label of ["1D", "1W", "1M", "1Y", "ALL"]) {
      expect(screen.getByRole("button", { name: label })).toBeInTheDocument();
    }
  });

  it("marks only the active range as pressed", () => {
    renderSelector();

    expect(screen.getByRole("button", { name: "1M" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(screen.getByRole("button", { name: "1Y" })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
  });

  it("reports the selected range", () => {
    const onChange = renderSelector();

    fireEvent.click(screen.getByRole("button", { name: "1Y" }));

    expect(onChange).toHaveBeenCalledWith("1Y");
  });
});
