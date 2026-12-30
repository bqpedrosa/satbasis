import { expect, type Locator, type Page, test } from "@playwright/test";
import { waitForFocusFrame } from "./activity-helpers";
import {
  boxOf,
  gotoAt,
  scrollTable,
  seedMultiPageActivity,
  tableContainer,
} from "./ledger-helpers";
import { expectPinnedSeparator } from "./pinned-separator-helpers";
import { gotoSettled } from "./settle";

const FILTER_CONTROL_TEST_IDS = [
  "activity-type-filter",
  "activity-source-filter",
  "activity-from-filter",
  "activity-to-filter",
  "activity-basis-filter",
] as const;

const expectFilterControlsVisible = async (page: Page) => {
  for (const testId of FILTER_CONTROL_TEST_IDS) {
    await expect(page.getByTestId(testId)).toBeVisible();
  }
};

const expectFilterControlsHidden = async (page: Page) => {
  for (const testId of FILTER_CONTROL_TEST_IDS) {
    await expect(page.getByTestId(testId)).toBeHidden();
  }
};

const PAGER_FULL_TEST_IDS = [
  "pagination-first-page",
  "pagination-previous-page",
  "pagination-page",
  "pagination-page-number-1",
  "pagination-page-number-2",
  "pagination-page-number-3",
  "pagination-page-number-4",
  "pagination-page-number-5",
  "pagination-ellipsis",
  "pagination-page-number-8",
  "pagination-next-page",
  "pagination-last-page",
] as const;

const pagerOf = (page: Page) =>
  page.getByRole("navigation", { name: "Pagination" });

const computedPagerStyle = (
  page: Page,
  property: "position" | "zIndex" | "backgroundColor",
) =>
  pagerOf(page).evaluate(
    (element, name) => getComputedStyle(element)[name],
    property,
  );

const expectSidebarExpanded = async (page: Page): Promise<void> => {
  await expect(
    page.locator('[data-slot="sidebar"][data-state]'),
  ).toHaveAttribute("data-state", "expanded");
};

const expectCompactPager = async (page: Page): Promise<void> => {
  const nav = pagerOf(page);
  await expect(nav).toHaveCount(1);
  await expect(page.getByTestId("pagination-page")).toBeVisible();
  await expect(page.getByTestId("pagination-previous-page")).toBeVisible();
  await expect(page.getByTestId("pagination-next-page")).toBeVisible();

  for (const testId of [
    "pagination-first-page",
    "pagination-last-page",
    "pagination-page-number-1",
    "pagination-page-number-2",
    "pagination-ellipsis",
  ]) {
    const hiddenControl = page.getByTestId(testId);
    await expect(hiddenControl).toHaveCount(1);
    await expect(hiddenControl).toBeAttached();
    await expect(hiddenControl).toBeHidden();
    const focused = await hiddenControl.evaluate((element) => {
      element.focus();
      return document.activeElement === element;
    });
    expect(focused).toBe(false);
  }

  await expect
    .poll(
      async () =>
        (await boxOf(page.getByTestId("pagination-previous-page"))).height,
    )
    .toBeGreaterThanOrEqual(44);
  await expect
    .poll(
      async () =>
        (await boxOf(page.getByTestId("pagination-next-page"))).height,
    )
    .toBeGreaterThanOrEqual(44);

  const cardBox = await boxOf(page.getByTestId("activity-ledger-card"));
  const navBox = await boxOf(nav);
  const previous = await boxOf(page.getByTestId("pagination-previous-page"));
  const labelLocator = page.getByTestId("pagination-page");
  const label = await boxOf(labelLocator);
  const next = await boxOf(page.getByTestId("pagination-next-page"));

  expect(navBox.x).toBeGreaterThanOrEqual(cardBox.x - 1);
  expect(navBox.x + navBox.width).toBeLessThanOrEqual(
    cardBox.x + cardBox.width + 1,
  );
  expect(previous.height).toBeGreaterThanOrEqual(44);
  expect(next.height).toBeGreaterThanOrEqual(44);
  expect(previous.x).toBeGreaterThanOrEqual(cardBox.x);
  expect(next.x + next.width).toBeLessThanOrEqual(cardBox.x + cardBox.width);
  expect(label.x).toBeGreaterThan(previous.x + previous.width);
  expect(next.x).toBeGreaterThan(label.x + label.width);
  expect(Math.abs(previous.y - next.y)).toBeLessThanOrEqual(1);
  expect(label.height).toBeLessThan(32);
  expect(label.y).toBeLessThan(previous.y + previous.height);
  expect(label.y + label.height).toBeGreaterThan(previous.y);

  const navMetrics = await nav.evaluate((element) => ({
    clientWidth: element.clientWidth,
    scrollWidth: element.scrollWidth,
  }));
  expect(navMetrics.scrollWidth).toBeLessThanOrEqual(navMetrics.clientWidth);
  expect(
    await labelLocator.evaluate(
      (element) => element.scrollWidth <= element.clientWidth + 1,
    ),
  ).toBe(true);

  await expect.poll(() => computedPagerStyle(page, "position")).toBe("sticky");
  await expect.poll(() => computedPagerStyle(page, "zIndex")).toBe("25");
  expect(await computedPagerStyle(page, "backgroundColor")).not.toBe(
    "rgba(0, 0, 0, 0)",
  );
};

const expectFullPager = async (page: Page): Promise<void> => {
  await expect(pagerOf(page)).toHaveCount(1);
  for (const testId of PAGER_FULL_TEST_IDS) {
    await expect(page.getByTestId(testId)).toBeVisible();
  }
  await expect.poll(() => computedPagerStyle(page, "position")).toBe("static");
  expect(await computedPagerStyle(page, "zIndex")).toBe("auto");
};

test.describe("activity screen", () => {
  test("opens a row in the detail drawer", async ({ page }) => {
    await gotoSettled(page, "/activity");

    await page.getByTestId("activity-row-open").first().click();

    await expect(page.getByRole("dialog")).toBeVisible();
    await expect(page.getByText("Date & time")).toBeVisible();
    await expect(page.getByText("Not provided").first()).toBeVisible();
  });
  test("shows the signed BTC icon in the BTC column and detail sheet", async ({
    page,
  }) => {
    await gotoSettled(page, "/activity");

    const rowAmount = page
      .getByTestId("activity-row")
      .first()
      .getByTestId("signed-btc-amount");

    await expect(rowAmount).toContainText("+₿0.00116300");
    await expect(rowAmount.locator("svg")).toBeVisible();

    await page.getByTestId("activity-row-open").first().click();

    await expect(page.getByRole("dialog")).toBeVisible();

    const detailAmount = page
      .getByRole("dialog")
      .getByTestId("signed-btc-amount");

    await expect(detailAmount).toContainText("+₿0.00116300");
    await expect(detailAmount.locator("svg")).toBeVisible();
  });
});

test.describe("activity text edit", () => {
  test("leaves the full activity table visible without scrolling at 1280px", async ({
    page,
  }) => {
    await gotoAt(page, 1280, 800, "/activity");

    await expect(page.getByTestId("activity-row")).not.toHaveCount(0);

    const container = tableContainer(page);
    const metrics = await container.evaluate((element) => ({
      clientWidth: element.clientWidth,
      scrollWidth: element.scrollWidth,
    }));

    expect(metrics.scrollWidth).toBeLessThanOrEqual(metrics.clientWidth);
    await expectPinnedSeparator(page.locator("th").first());
    await expectPinnedSeparator(
      page.getByTestId("activity-row").first().locator("td").first(),
    );
  });
  test("collapses the filters behind the toggle at 375px and expands them full-width (C1, C2, C3)", async ({
    page,
  }) => {
    await gotoAt(page, 375, 667, "/activity");

    await expect(page.getByTestId("activity-filter-toggle")).toBeVisible();
    await expectFilterControlsHidden(page);

    await page.getByTestId("activity-filter-toggle").click();
    await expectFilterControlsVisible(page);

    const boxes = [];
    for (const testId of FILTER_CONTROL_TEST_IDS) {
      boxes.push(await boxOf(page.getByTestId(testId)));
    }
    for (const [index, box] of boxes.entries()) {
      expect(box.height).toBeGreaterThanOrEqual(44);
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(375);
      expect(box.width).toBeGreaterThanOrEqual(300);
      expect(box.width).toBeCloseTo(boxes[0].width, 0);
      if (index > 0) {
        expect(box.y).toBeGreaterThanOrEqual(
          boxes[index - 1].y + boxes[index - 1].height - 1,
        );
      }
    }

    await page.getByTestId("activity-filter-toggle").click();
    await expectFilterControlsHidden(page);
  });
  test("writes the type filter and removes page from inside the expanded panel at 375px (C4)", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 375, height: 667 });
    await gotoSettled(page, "/activity?page=2");

    await page.getByTestId("activity-filter-toggle").click();
    await page.getByTestId("activity-type-filter").click();
    await page.getByRole("option", { name: "Disposal" }).click();

    await expect(page).toHaveURL(/\?type=disposal$/);
  });
  test("shows the filter bar with no toggle at 1280px (C5)", async ({
    page,
  }) => {
    await gotoAt(page, 1280, 800, "/activity");

    await expect(page.getByTestId("activity-filter-toggle")).toBeHidden();
    await expectFilterControlsVisible(page);
  });
  test("remembers the expanded panel across the sm crossing (C6)", async ({
    page,
  }) => {
    await gotoAt(page, 375, 667, "/activity");
    await page.getByTestId("activity-filter-toggle").click();
    await expectFilterControlsVisible(page);

    await page.setViewportSize({ width: 1024, height: 800 });
    await expect(page.getByTestId("activity-filter-toggle")).toBeHidden();
    await expectFilterControlsVisible(page);
    const firstAtDesktop = await boxOf(
      page.getByTestId(FILTER_CONTROL_TEST_IDS[0]),
    );
    const secondAtDesktop = await boxOf(
      page.getByTestId(FILTER_CONTROL_TEST_IDS[1]),
    );
    expect(secondAtDesktop.x).toBeGreaterThan(firstAtDesktop.x);
    expect(secondAtDesktop.y).toBeLessThan(
      firstAtDesktop.y + firstAtDesktop.height - 1,
    );

    await page.setViewportSize({ width: 375, height: 667 });
    await expectFilterControlsVisible(page);
  });
  test("shows exactly Previous, the page-of label and Next on one row at 375px, with Next fully in the viewport and tappable to page 2", async ({
    page,
  }) => {
    await seedMultiPageActivity(page);
    await gotoAt(page, 375, 667, "/activity");

    await expect(page.getByTestId("pagination-page")).toHaveText("Page 1 of 8");
    await expectCompactPager(page);

    await page.getByTestId("pagination-next-page").click();

    await expect(page).toHaveURL(/\?page=2$/);
    await expect(page.getByTestId("pagination-page")).toHaveText("Page 2 of 8");
    await expect(page.getByTestId("pagination-page-number-2")).toHaveAttribute(
      "aria-current",
      "page",
    );
    await expect(
      page.getByTestId("pagination-page-number-1"),
    ).not.toHaveAttribute("aria-current", "page");
  });
  test("shows First, Previous, the page-of label, the boundary/ellipsis numbered window, Next and Last in one left-aligned cluster at 1280px", async ({
    page,
  }) => {
    await seedMultiPageActivity(page);
    await gotoAt(page, 1280, 800, "/activity");

    await expect(page.getByTestId("pagination-page")).toHaveText("Page 1 of 8");
    await expectFullPager(page);

    const testIds = [...PAGER_FULL_TEST_IDS];
    const cluster = page.getByTestId("pagination-first-page").locator("..");
    const clusterBox = await boxOf(cluster);
    const clusterPaddingLeft = await cluster.evaluate((element) =>
      Number.parseFloat(getComputedStyle(element).paddingLeft),
    );
    const boxes = [];
    for (const testId of testIds) {
      boxes.push(await boxOf(page.getByTestId(testId)));
    }
    const first = boxes[0];
    const last = boxes[boxes.length - 1];
    const firstGap = boxes[1].x - (boxes[0].x + boxes[0].width);
    expect(
      Math.abs(first.x - (clusterBox.x + clusterPaddingLeft)),
    ).toBeLessThanOrEqual(1);
    expect(firstGap).toBeGreaterThanOrEqual(4);
    expect(firstGap).toBeLessThanOrEqual(16);
    for (const [index, box] of boxes.entries()) {
      if (index > 0) {
        const prior = boxes[index - 1];
        const gap = box.x - (prior.x + prior.width);
        expect(Math.abs(gap - firstGap)).toBeLessThanOrEqual(1);
        expect(gap).toBeGreaterThanOrEqual(4);
        expect(gap).toBeLessThanOrEqual(16);
        expect(box.x).toBeGreaterThan(prior.x);
        expect(box.y + box.height).toBeGreaterThan(first.y);
        expect(box.y).toBeLessThan(first.y + first.height);
      }
    }
    expect(last.x + last.width).toBeLessThan(1080);
    expect(Math.abs(boxes[1].y - boxes[0].y)).toBeLessThanOrEqual(1);

    await page.getByTestId("pagination-last-page").click();

    await expect(page).toHaveURL(/\?page=8$/);
    await expect(page.getByTestId("pagination-page")).toHaveText("Page 8 of 8");
    await expect(page.getByTestId("pagination-page-number-8")).toHaveAttribute(
      "aria-current",
      "page",
    );
    await expect(
      page.getByTestId("pagination-page-number-1"),
    ).not.toHaveAttribute("aria-current", "page");
  });
  test("chooses the compact pager from the ledger card's container at 822x1231 with the sidebar expanded", async ({
    page,
  }) => {
    await seedMultiPageActivity(page);
    await gotoAt(page, 822, 1231, "/activity");
    await expectSidebarExpanded(page);

    await expect(page.getByTestId("pagination-page")).toHaveText("Page 1 of 8");
    await expectCompactPager(page);
  });
  test("switches the pager from full to compact on a live 1280x800 to 822x1231 resize without reloading", async ({
    page,
  }) => {
    await seedMultiPageActivity(page);
    await gotoAt(page, 1280, 800, "/activity");
    await expectSidebarExpanded(page);
    await expect(page.getByTestId("pagination-page")).toHaveText("Page 1 of 8");
    await expectFullPager(page);
    await page.evaluate(() => {
      (
        window as unknown as { __pagerResizeMarker?: string }
      ).__pagerResizeMarker = "kept";
    });

    await page.setViewportSize({ width: 822, height: 1231 });
    await expectSidebarExpanded(page);
    await expectCompactPager(page);
    expect(
      await page.evaluate(
        () =>
          (window as unknown as { __pagerResizeMarker?: string })
            .__pagerResizeMarker,
      ),
    ).toBe("kept");

    await page.setViewportSize({ width: 1280, height: 800 });
    await expectSidebarExpanded(page);
    await expectFullPager(page);
    expect(
      await page.evaluate(
        () =>
          (window as unknown as { __pagerResizeMarker?: string })
            .__pagerResizeMarker,
      ),
    ).toBe("kept");
  });
  test("keeps the compact pager sticky and tappable through the table at 375x667 and settles it below the last row", async ({
    page,
  }) => {
    await seedMultiPageActivity(page);
    await gotoAt(page, 375, 667, "/activity");
    await expect(page.getByTestId("pagination-page")).toHaveText("Page 1 of 8");
    await expectCompactPager(page);

    const rows = page.getByTestId("activity-row");
    const middleRow = rows.nth(10);
    await middleRow.scrollIntoViewIfNeeded();
    const middleBox = await boxOf(middleRow);
    expect(middleBox.y).toBeLessThan(667);
    expect(middleBox.y + middleBox.height).toBeGreaterThan(0);
    const stickyNav = await boxOf(pagerOf(page));
    expect(Math.abs(stickyNav.y + stickyNav.height - 667)).toBeLessThanOrEqual(
      2,
    );

    await page.getByTestId("pagination-next-page").click();
    await expect(page).toHaveURL(/\?page=2$/);
    await expect(page.getByTestId("pagination-page")).toHaveText("Page 2 of 8");
    await expect(rows.first()).toContainText("Row 120");

    await page.evaluate(() =>
      window.scrollTo(0, document.documentElement.scrollHeight),
    );
    const lastRow = rows.last();
    await expect(lastRow).toBeVisible();
    const lastRowBox = await boxOf(lastRow);
    const cardBox = await boxOf(page.getByTestId("activity-ledger-card"));
    const settledNavBox = await boxOf(pagerOf(page));
    expect(settledNavBox.y).toBeGreaterThanOrEqual(
      lastRowBox.y + lastRowBox.height - 1,
    );
    expect(settledNavBox.y + settledNavBox.height).toBeLessThanOrEqual(668);
    expect(
      Math.abs(
        settledNavBox.y + settledNavBox.height - (cardBox.y + cardBox.height),
      ),
    ).toBeLessThanOrEqual(2);
  });
});

test.describe("activity pinned date column", () => {
  test("pins the date column and its sort button after scrolling at 375px", async ({
    page,
  }) => {
    await gotoAt(page, 375, 667, "/activity");

    await expect(page.getByTestId("activity-row")).not.toHaveCount(0);

    const container = tableContainer(page);
    const row = page.getByTestId("activity-row").first();
    const laterCell = row.locator("td").nth(2);
    const laterBefore = (await boxOf(laterCell)).x;
    await expect(page.locator("th").first()).toHaveAttribute(
      "aria-sort",
      "descending",
    );

    expect(await scrollTable(page, 150)).toBeGreaterThan(0);

    const containerAfter = await boxOf(container);
    const pinnedHeadAfter = await boxOf(page.locator("th").first());
    const pinnedCellAfter = await boxOf(row.locator("td").first());
    const sortButton = page.getByTestId("activity-sort-date");
    const sortAfter = await boxOf(sortButton);
    const laterAfter = await boxOf(laterCell);

    expect(Math.abs(pinnedCellAfter.x - containerAfter.x)).toBeLessThanOrEqual(
      2,
    );
    expect(Math.abs(pinnedHeadAfter.x - containerAfter.x)).toBeLessThanOrEqual(
      2,
    );
    expect(sortAfter.x).toBeGreaterThanOrEqual(containerAfter.x - 1);
    expect(sortAfter.x).toBeLessThan(containerAfter.x + pinnedHeadAfter.width);
    expect(laterAfter.x).toBeLessThan(laterBefore - 50);
    await expectPinnedSeparator(page.locator("th").first());
    await expectPinnedSeparator(row.locator("td").first());

    await sortButton.click();

    await expect(page).toHaveURL(/\?order=asc$/);
    await expect(page.locator("th").first()).toHaveAttribute(
      "aria-sort",
      "ascending",
    );

    await row.getByTestId("activity-row-open").click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toBeHidden();
  });

  test("pins the date column at a non-mobile overflowing width", async ({
    page,
  }) => {
    await gotoAt(page, 768, 720, "/activity");

    const container = tableContainer(page);
    const metrics = await container.evaluate((element) => ({
      clientWidth: element.clientWidth,
      scrollWidth: element.scrollWidth,
    }));

    expect(metrics.scrollWidth).toBeGreaterThan(metrics.clientWidth);

    const row = page.getByTestId("activity-row").first();
    const laterCell = row.locator("td").nth(2);
    const laterBefore = (await boxOf(laterCell)).x;

    expect(await scrollTable(page, 150)).toBeGreaterThan(0);

    const containerAfter = await boxOf(container);
    const pinnedAfter = await boxOf(row.locator("td").first());
    const sortAfter = await boxOf(page.getByTestId("activity-sort-date"));
    const laterAfter = await boxOf(laterCell);

    expect(Math.abs(pinnedAfter.x - containerAfter.x)).toBeLessThanOrEqual(2);
    expect(sortAfter.x).toBeGreaterThanOrEqual(containerAfter.x - 1);
    expect(laterAfter.x).toBeLessThan(laterBefore - 50);
  });
});

test.describe("activity detail sheet geometry", () => {
  const openReceiptSheet = async (page: Page): Promise<Locator> => {
    const row = page
      .getByTestId("activity-row")
      .filter({ hasText: "Unclassified receipt" })
      .first();
    await row.scrollIntoViewIfNeeded();
    expect(await scrollTable(page, 150)).toBeGreaterThan(0);
    await row.getByTestId("activity-row-open").click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await waitForFocusFrame(page);
    return dialog;
  };

  const expectTopAnchoredFullWidthSheet = async (
    page: Page,
    width: number,
    height: number,
  ): Promise<void> => {
    await gotoAt(page, width, height, "/activity");
    const dialog = await openReceiptSheet(page);
    const title = dialog.locator('[data-slot="sheet-title"]');
    const amount = dialog.getByTestId("activity-detail-amount");

    await expect(title).toHaveText("Unclassified receipt");
    await expect(title).toBeInViewport({ ratio: 1 });
    await expect(amount).toBeInViewport({ ratio: 1 });

    const dialogBox = await boxOf(dialog);
    expect(Math.abs(dialogBox.x)).toBeLessThanOrEqual(1);
    expect(Math.abs(dialogBox.width - width)).toBeLessThanOrEqual(1);
    expect(Math.abs(dialogBox.y)).toBeLessThanOrEqual(1);
    expect(Math.abs(dialogBox.height - height)).toBeLessThanOrEqual(1);

    const scrollPort = await dialog.evaluate((element) => ({
      scrollTop: element.scrollTop,
      scrollHeight: element.scrollHeight,
      clientHeight: element.clientHeight,
      overflowY: getComputedStyle(element).overflowY,
    }));
    expect(scrollPort.overflowY).toBe("auto");
    expect(scrollPort.scrollTop).toBe(0);
    expect(scrollPort.scrollHeight).toBeGreaterThan(scrollPort.clientHeight);

    const focusAnchor = await dialog.evaluate((element) => ({
      onPopup: document.activeElement === element,
      activeSlot:
        document.activeElement instanceof Element
          ? document.activeElement.getAttribute("data-slot")
          : null,
    }));
    expect(focusAnchor.onPopup).toBe(true);
    expect(focusAnchor.activeSlot).toBe("sheet-content");

    const endControl = dialog.getByTestId("activity-classify-confirm");
    await endControl.scrollIntoViewIfNeeded();
    await expect(endControl).toBeInViewport({ ratio: 1 });

    const close = dialog.getByRole("button", { name: "Close" });
    await expect(close).toBeVisible();
    await close.click();
    await expect(dialog).toBeHidden();
  };

  test("opens the detail sheet at its top, full width and with a reachable Close after scrolling the table at mobile widths", async ({
    page,
  }) => {
    await expectTopAnchoredFullWidthSheet(page, 375, 667);
    await expectTopAnchoredFullWidthSheet(page, 412, 915);
  });

  test("keeps the detail sheet capped at max-w-sm at 1280x800", async ({
    page,
  }) => {
    await gotoAt(page, 1280, 800, "/activity");
    const row = page.getByTestId("activity-row").first();
    await row.getByTestId("activity-row-open").click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    const dialogBox = await boxOf(dialog);
    expect(Math.abs(dialogBox.width - 384)).toBeLessThanOrEqual(1);
    expect(Math.abs(dialogBox.x + dialogBox.width - 1280)).toBeLessThanOrEqual(
      1,
    );
  });
});
