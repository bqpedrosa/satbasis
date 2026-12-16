import { expect, type Locator, type Page, test } from "@playwright/test";
import {
  makeDemoLedgerEvents,
  makeDemoSource,
  makeDemoSources,
} from "@zk-sats/core/fixtures";
import { boxOf, seedLedgerRows } from "./ledger-helpers";
import { gotoSettled } from "./settle";

type ShellRoute = {
  path: string;
  heading: string;
  description?: string;
};

const ROUTES: readonly ShellRoute[] = [
  { path: "/", heading: "Home" },
  { path: "/activity", heading: "Activity" },
  { path: "/sources", heading: "Sources" },
  {
    path: "/settings",
    heading: "Settings",
    description:
      "Preferences, backup and how this deployment handles your data.",
  },
];

const MOBILE_VIEWPORT = { width: 375, height: 667 };
const TABLET_VIEWPORT = { width: 700, height: 800 };
const DESKTOP_VIEWPORT = { width: 1280, height: 800 };
const PINNED_SCROLL_DISTANCE = 300;
const EXTRA_SOURCE_COUNT = 16;
const MOBILE_CONTENT_INSET = 16;
const DESKTOP_CONTENT_INSET = 24;

type Box = Awaited<ReturnType<typeof boxOf>>;

const expectNear = (actual: number, expected: number): void => {
  expect(Math.abs(actual - expected)).toBeLessThanOrEqual(1);
};

const seedScrollableShell = async (page: Page): Promise<void> => {
  await seedLedgerRows(page, {
    sources: [
      ...makeDemoSources(),
      ...Array.from({ length: EXTRA_SOURCE_COUNT }, (_, index) =>
        makeDemoSource({
          id: `src_scroll_${index}`,
          label: `Scroll account ${index}`,
          kind: "strike",
          status: "active",
        }),
      ),
    ],
    events: makeDemoLedgerEvents(),
  });
};

const scrollDocument = async (page: Page): Promise<void> => {
  const { maxScroll, scrollY } = await page.evaluate((distance) => {
    const max = document.documentElement.scrollHeight - window.innerHeight;
    window.scrollTo(0, Math.min(distance, max));
    return { maxScroll: max, scrollY: window.scrollY };
  }, PINNED_SCROLL_DISTANCE);

  expect(maxScroll).toBeGreaterThan(32);
  expect(scrollY).toBeGreaterThan(32);
};

const bottomBorderWidth = (locator: Locator): Promise<number> =>
  locator.evaluate((node) =>
    Number.parseFloat(getComputedStyle(node).borderBottomWidth),
  );

const expectPinnedOpaque = async (element: Locator): Promise<void> => {
  const box = await boxOf(element);
  const result = await element.evaluate((node, rect) => {
    const points = [10, rect.width / 2, rect.width - 10].map((offset) => ({
      x: rect.x + offset,
      y: rect.y + rect.height / 2,
    }));
    const hits = points.map((point) => {
      const top = document.elementFromPoint(point.x, point.y);
      return top !== null && node.contains(top);
    });
    const style = getComputedStyle(node);
    const bodyStyle = getComputedStyle(document.body);

    return {
      hits,
      opaque:
        style.backgroundColor === bodyStyle.backgroundColor &&
        style.backgroundColor !== "rgba(0, 0, 0, 0)",
    };
  }, box);

  expect(result.hits).toEqual([true, true, true]);
  expect(result.opaque).toBe(true);
};

type MobileHeaderState = {
  trigger: Locator;
  title: Locator;
  phoneBar: Locator;
  pageHeader: Locator;
  bar: Box;
  header: Box;
  titleBox: Box;
  triggerBox: Box;
  description: Box | null;
  descriptionNode: Locator | null;
  headerBottomBorder: number;
  barBottomBorder: number;
};

const readMobileState = async (
  page: Page,
  { heading, description }: ShellRoute,
): Promise<MobileHeaderState> => {
  const trigger = page.getByRole("button", { name: "Toggle sidebar" });
  const title = page.getByRole("heading", { name: heading, level: 1 });
  const phoneBar = page.locator("header").filter({ has: trigger });
  const pageHeader = page.locator("header").filter({ has: title });
  const headerBox = await boxOf(pageHeader);
  const descriptionNode =
    description === undefined ? null : pageHeader.getByText(description);

  return {
    trigger,
    title,
    phoneBar,
    pageHeader,
    bar: await boxOf(phoneBar),
    header: headerBox,
    titleBox: await boxOf(title),
    triggerBox: await boxOf(trigger),
    description: descriptionNode === null ? null : await boxOf(descriptionNode),
    descriptionNode,
    headerBottomBorder: await bottomBorderWidth(pageHeader),
    barBottomBorder: await bottomBorderWidth(phoneBar),
  };
};

const mobileGapAboveHeading = (state: MobileHeaderState): number =>
  state.titleBox.y - (state.bar.y + state.bar.height);

const expectMobileBand = async (state: MobileHeaderState): Promise<void> => {
  const { header, titleBox, description, pageHeader, phoneBar } = state;

  expectNear(header.x, 0);
  expectNear(header.x + header.width, MOBILE_VIEWPORT.width);
  expectNear(titleBox.x - header.x, MOBILE_CONTENT_INSET);
  expect(mobileGapAboveHeading(state)).toBeGreaterThan(0);

  const contentBottom =
    description === null
      ? titleBox.y + titleBox.height
      : description.y + description.height;
  expect(header.y + header.height - contentBottom).toBeGreaterThan(0);

  expect(state.headerBottomBorder).toBe(0);
  expect(state.barBottomBorder).toBeGreaterThan(0);

  if (description !== null) {
    expect(description.y).toBeGreaterThanOrEqual(
      titleBox.y + titleBox.height - 1,
    );
    expect(description.y + description.height).toBeLessThanOrEqual(
      header.y + header.height + 1,
    );
  }

  await expectPinnedOpaque(phoneBar);
  await expectPinnedOpaque(pageHeader);
};

const expectMobileTriggerUsable = async (
  state: MobileHeaderState,
): Promise<void> => {
  await expect(state.trigger).toBeVisible();
  expectNear(state.bar.y, 0);
  expect(state.triggerBox.y).toBeGreaterThanOrEqual(state.bar.y);
  expect(state.triggerBox.y + state.triggerBox.height).toBeLessThanOrEqual(
    state.bar.y + state.bar.height,
  );
};

type DesktopHeaderState = {
  title: Locator;
  pageHeader: Locator;
  main: Box;
  header: Box;
  titleBox: Box;
  description: Box | null;
  descriptionNode: Locator | null;
};

const readDesktopState = async (
  page: Page,
  { heading, description }: ShellRoute,
): Promise<DesktopHeaderState> => {
  const title = page.getByRole("heading", { name: heading, level: 1 });
  const pageHeader = page.locator("header").filter({ has: title });
  const descriptionNode =
    description === undefined ? null : pageHeader.getByText(description);

  return {
    title,
    pageHeader,
    main: await boxOf(page.locator('[data-slot="sidebar-inset"]')),
    header: await boxOf(pageHeader),
    titleBox: await boxOf(title),
    description: descriptionNode === null ? null : await boxOf(descriptionNode),
    descriptionNode,
  };
};

const desktopHeadingGaps = (state: DesktopHeaderState) => ({
  top: state.titleBox.y - state.header.y,
  bottom:
    state.header.y +
    state.header.height -
    (state.titleBox.y + state.titleBox.height),
});

const expectDesktopBand = (state: DesktopHeaderState): void => {
  expectNear(state.header.x, state.main.x);
  expectNear(state.header.x + state.header.width, DESKTOP_VIEWPORT.width);
  expectNear(state.main.x + state.main.width, DESKTOP_VIEWPORT.width);
};

const expectDescriptionInBand = async (state: {
  header: Box;
  titleBox: Box;
  description: Box | null;
  descriptionNode: Locator | null;
}): Promise<void> => {
  if (state.description === null || state.descriptionNode === null) {
    return;
  }

  await expect(state.descriptionNode).toBeVisible();
  expect(state.description.y).toBeGreaterThanOrEqual(
    state.titleBox.y + state.titleBox.height - 1,
  );
  expect(state.description.y + state.description.height).toBeLessThanOrEqual(
    state.header.y + state.header.height + 1,
  );
};

test.describe("app shell", () => {
  test("pins the mobile top bar and page header over scrolling content on every screen", async ({
    page,
  }) => {
    await page.setViewportSize(MOBILE_VIEWPORT);
    await seedScrollableShell(page);

    for (const route of ROUTES) {
      await gotoSettled(page, route.path);

      const restState = await readMobileState(page, route);
      await expect(restState.phoneBar).toBeVisible();
      await expect(restState.pageHeader).toBeVisible();
      await expect(restState.title).toBeVisible();
      await expectMobileBand(restState);
      await expectDescriptionInBand(restState);

      await scrollDocument(page);

      const stuckState = await readMobileState(page, route);
      await expect(stuckState.trigger).toBeVisible();
      await expect(stuckState.title).toBeVisible();
      await expect(stuckState.title).toBeInViewport({ ratio: 1 });
      await expectMobileBand(stuckState);
      await expectMobileTriggerUsable(stuckState);
      await expectDescriptionInBand(stuckState);

      expectNear(
        mobileGapAboveHeading(stuckState),
        mobileGapAboveHeading(restState),
      );
      expect(
        stuckState.header.y + stuckState.header.height,
      ).toBeLessThanOrEqual(MOBILE_VIEWPORT.height);
      expect(
        stuckState.titleBox.y + stuckState.titleBox.height,
      ).toBeLessThanOrEqual(MOBILE_VIEWPORT.height);

      await stuckState.trigger.click();
      await expect(page.locator('[data-mobile="true"]')).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(page.locator('[data-mobile="true"]')).toBeHidden();
    }
  });

  test("pins the page header over scrolling content on every screen on desktop", async ({
    page,
  }) => {
    await page.setViewportSize(DESKTOP_VIEWPORT);
    await seedScrollableShell(page);

    for (const route of ROUTES) {
      await gotoSettled(page, route.path);

      const restState = await readDesktopState(page, route);
      await expect(restState.title).toBeVisible();
      await expectDescriptionInBand(restState);
      expectDesktopBand(restState);
      const restGaps = desktopHeadingGaps(restState);
      expect(restGaps.top).toBeGreaterThan(0);
      expect(restGaps.bottom).toBeGreaterThan(0);

      await scrollDocument(page);

      const stuckState = await readDesktopState(page, route);
      await expect(stuckState.title).toBeVisible();
      await expect(stuckState.title).toBeInViewport({ ratio: 1 });
      await expectDescriptionInBand(stuckState);
      expectDesktopBand(stuckState);
      expect(stuckState.header.y).toBeLessThanOrEqual(1);
      expectNear(
        stuckState.titleBox.x - stuckState.header.x,
        DESKTOP_CONTENT_INSET,
      );

      const stuckGaps = desktopHeadingGaps(stuckState);
      expect(stuckGaps.top).toBeGreaterThan(0);
      expect(stuckGaps.bottom).toBeGreaterThan(0);
      expectNear(stuckGaps.top, restGaps.top);
      expectNear(stuckGaps.bottom, restGaps.bottom);

      await expectPinnedOpaque(stuckState.pageHeader);
    }
  });

  for (const { path, heading } of ROUTES) {
    test(`renders the sidebar and heading on ${path}`, async ({ page }) => {
      await gotoSettled(page, path);

      await expect(
        page.getByRole("heading", { name: heading, level: 1 }),
      ).toBeVisible();
      await expect(page.getByRole("link", { name: heading })).toBeVisible();
    });
  }

  test("navigates between screens from the sidebar", async ({ page }) => {
    await gotoSettled(page, "/");
    await page.getByRole("link", { name: "Activity" }).click();

    await expect(page).toHaveURL(/\/activity$/);
    await expect(
      page.getByRole("heading", { name: "Activity", level: 1 }),
    ).toBeVisible();
  });

  test("navigation sidebar spans the full viewport width on mobile", async ({
    page,
  }) => {
    const sheet = page.locator('[data-mobile="true"]');
    const trigger = page.getByRole("button", { name: "Toggle sidebar" });

    await page.setViewportSize(MOBILE_VIEWPORT);
    await gotoSettled(page, "/");
    await trigger.click();

    await expect.poll(async () => (await sheet.boundingBox())?.width).toBe(375);
    await expect.poll(async () => (await sheet.boundingBox())?.x).toBe(0);

    await page.keyboard.press("Escape");
    await expect(sheet).toBeHidden();

    await page.setViewportSize(TABLET_VIEWPORT);
    await trigger.click();

    await expect.poll(async () => (await sheet.boundingBox())?.width).toBe(700);
    await expect.poll(async () => (await sheet.boundingBox())?.x).toBe(0);
  });

  test("closes the mobile sidebar on navigation and with the close button", async ({
    page,
  }) => {
    const sheet = page.locator('[data-mobile="true"]');
    const trigger = page.getByRole("button", { name: "Toggle sidebar" });
    const closeButton = page.getByRole("button", {
      name: "Close sidebar",
    });

    await page.setViewportSize(MOBILE_VIEWPORT);
    await gotoSettled(page, "/");
    await trigger.click();
    await expect(sheet).toBeVisible();

    await page.getByRole("link", { name: "Activity" }).click();
    await expect(page).toHaveURL(/\/activity$/);
    await expect(
      page.getByRole("heading", { name: "Activity", level: 1 }),
    ).toBeVisible();
    await expect(sheet).toBeHidden();

    await trigger.click();
    await expect(closeButton).toBeVisible();
    await expect
      .poll(async () => {
        const sheetBox = await sheet.boundingBox();
        const buttonBox = await closeButton.boundingBox();
        if (!sheetBox || !buttonBox) {
          return false;
        }
        return (
          buttonBox.x + buttonBox.width >= sheetBox.x + sheetBox.width - 16 &&
          buttonBox.x + buttonBox.width <= sheetBox.x + sheetBox.width &&
          buttonBox.y >= sheetBox.y &&
          buttonBox.y - sheetBox.y <= 16
        );
      })
      .toBe(true);

    const url = page.url();
    await closeButton.click();
    await expect(sheet).toBeHidden();
    expect(page.url()).toBe(url);
  });

  test("keeps the sidebar expanded on desktop with no toggle", async ({
    page,
  }) => {
    await gotoSettled(page, "/");

    const sidebar = page.locator('[data-slot="sidebar"][data-state]');
    await expect(sidebar).toHaveAttribute("data-state", "expanded");
    await expect(
      page.getByRole("button", { name: "Toggle sidebar" }),
    ).toBeHidden();

    await page.keyboard.press("Control+B");

    await expect(sidebar).toHaveAttribute("data-state", "expanded");
    await expect(
      page.locator('[data-sidebar="menu-button"] span', {
        hasText: "Activity",
      }),
    ).toBeVisible();
  });
});
