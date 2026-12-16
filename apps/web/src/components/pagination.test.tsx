import { fireEvent, render, screen, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { describe, expect, it, vi } from "vitest";
import messages from "../../messages/en.json";
import { Pagination } from "./pagination";

const renderPagination = (page: number, totalPages: number) => {
  const onPageChange = vi.fn();

  render(
    <NextIntlClientProvider locale="en" messages={messages}>
      <Pagination
        page={page}
        totalPages={totalPages}
        onPageChange={onPageChange}
      />
    </NextIntlClientProvider>,
  );

  return onPageChange;
};

const renderedWindow = (): string[] => {
  const nav = screen.getByRole("navigation", { name: "Pagination" });

  return Array.from(
    nav.querySelectorAll(
      '[data-testid^="pagination-page-number-"], [data-testid="pagination-ellipsis"]',
    ),
  ).map((node) =>
    node.getAttribute("data-testid") === "pagination-ellipsis"
      ? "…"
      : (node.textContent ?? "").trim(),
  );
};

describe("Pagination", () => {
  it.each([
    [1, 37, ["1", "2", "3", "4", "5", "…", "37"]],
    [5, 37, ["1", "…", "4", "5", "6", "…", "37"]],
    [10, 37, ["1", "…", "9", "10", "11", "…", "37"]],
    [37, 37, ["1", "…", "33", "34", "35", "36", "37"]],
    [4, 8, ["1", "2", "3", "4", "5", "…", "8"]],
    [4, 7, ["1", "2", "3", "4", "5", "6", "7"]],
    [1, 3, ["1", "2", "3"]],
    [1, 1, ["1"]],
  ])(
    "renders the boundary-aware numbered window for page %i of %i",
    (page, totalPages, expected) => {
      renderPagination(page, totalPages);

      expect(renderedWindow()).toEqual(expected);
    },
  );

  it("keeps page 1 and the last page numbered and marks the current page", () => {
    renderPagination(37, 37);

    expect(
      screen.getByRole("button", { name: "Go to page 1" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Go to page 37" }),
    ).toHaveAttribute("aria-current", "page");
  });

  it("exposes a named navigation landmark, numbered control names and ellipsis semantics", () => {
    renderPagination(1, 37);

    expect(
      screen.getByRole("navigation", { name: "Pagination" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Go to page 1" }),
    ).toBeInTheDocument();

    const ellipsis = screen.getByTestId("pagination-ellipsis");
    expect(within(ellipsis).getByText("…")).toHaveAttribute(
      "aria-hidden",
      "true",
    );
    expect(within(ellipsis).getByText("More pages")).toHaveClass("sr-only");
    expect(within(ellipsis).queryByRole("button")).not.toBeInTheDocument();
  });

  it("names the icon-only ends and calls the handler with each target page", () => {
    const onPageChange = renderPagination(5, 10);

    const controls = [
      ["First page", 1],
      ["Previous page", 4],
      ["Next page", 6],
      ["Last page", 10],
      ["Go to page 6", 6],
    ] as const;

    for (const [name, target] of controls) {
      onPageChange.mockClear();
      fireEvent.click(screen.getByRole("button", { name }));
      expect(onPageChange).toHaveBeenCalledTimes(1);
      expect(onPageChange).toHaveBeenCalledWith(target);
    }
  });

  it("disables first and previous on page 1", () => {
    renderPagination(1, 3);

    expect(screen.getByRole("button", { name: "First page" })).toBeDisabled();
    expect(
      screen.getByRole("button", { name: "Previous page" }),
    ).toBeDisabled();
    expect(screen.getByRole("button", { name: "Next page" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Last page" })).toBeEnabled();
  });

  it("disables next and last on the last page", () => {
    renderPagination(3, 3);

    expect(screen.getByRole("button", { name: "Next page" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Last page" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "First page" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Previous page" })).toBeEnabled();
  });

  it("renders the visible page label", () => {
    renderPagination(5, 37);

    expect(screen.getByTestId("pagination-page")).toHaveTextContent(
      "Page 5 of 37",
    );
  });

  it("selects full or compact presentation from the ledger container and keeps the narrow pager sticky", () => {
    renderPagination(1, 37);

    const nav = screen.getByRole("navigation", { name: "Pagination" });
    expect(nav).toHaveClass(
      "sticky",
      "bottom-0",
      "z-[25]",
      "bg-card",
      "border-t",
      "flex-nowrap",
      "@min-[40rem]/ledger:static",
      "@min-[40rem]/ledger:z-auto",
    );
    expect(screen.getByTestId("pagination-page")).toHaveClass(
      "whitespace-nowrap",
    );
    for (const testId of ["pagination-previous-page", "pagination-next-page"]) {
      expect(screen.getByTestId(testId)).toHaveClass(
        "min-h-11",
        "@min-[40rem]/ledger:min-h-0",
      );
    }
    for (const testId of [
      "pagination-first-page",
      "pagination-last-page",
      "pagination-page-number-1",
      "pagination-ellipsis",
    ]) {
      expect(screen.getByTestId(testId)).toHaveClass(
        "hidden",
        "@min-[40rem]/ledger:inline-flex",
      );
    }
    for (const element of nav.querySelectorAll("[class]")) {
      expect(element.getAttribute("class") ?? "").not.toMatch(/(^|\s)sm:/);
    }
  });
});
