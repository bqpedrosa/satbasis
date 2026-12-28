import { expect, type Locator, type Page, test } from "@playwright/test";
import {
  makeDemoLedgerEvents,
  makeDemoSource,
  makeDemoSources,
} from "@satbasis/core/fixtures";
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

const MOBILE_VIEWPORTS = [
  { width: 375, height: 667 },
  { width: 412, height: 915 },
] as const;
const DESKTOP_VIEWPORTS = [
  { width: 768, height: 800 },
  { width: 1280, height: 800 },
] as const;
const PINNED_SCROLL_DISTANCE = 300;
const EXTRA_SOURCE_COUNT = 16;
const MOBILE_CONTENT_INSET = 16;
const DESKTOP_CONTENT_INSET = 24;
const BOX_TOLERANCE_PX = 1;

type Box = Awaited<ReturnType<typeof boxOf>>;
type Viewport = { width: number; height: number };

const expectNear = (actual: number, expected: number): void => {
  expect(Math.abs(actual - expected)).toBeLessThanOrEqual(BOX_TOLERANCE_PX);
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

const waitForScrollableDocument = async (page: Page): Promise<void> => {
  await page.waitForFunction(
    () => document.documentElement.scrollHeight - window.innerHeight > 32,
  );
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

const bottomNav = (page: Page): Locator =>
  page.locator('nav[aria-label="Primary navigation"]');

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

type MobileShellState = {
  title: Locator;
  pageHeader: Locator;
  nav: Locator;
  header: Box;
  titleBox: Box;
  description: Box | null;
  descriptionNode: Locator | null;
  navBox: Box;
  links: { label: string; href: string | null; current: string | null }[];
  headerBottomBorder: number;
  navTopBorder: number;
};

const readMobileShell = async (
  page: Page,
  { heading, description }: ShellRoute,
): Promise<MobileShellState> => {
  const title = page.getByRole("heading", { name: heading, level: 1 });
  const pageHeader = page.locator("header").filter({ has: title });
  const nav = bottomNav(page);
  const descriptionNode =
    description === undefined ? null : pageHeader.getByText(description);

  return {
    title,
    pageHeader,
    nav,
    header: await boxOf(pageHeader),
    titleBox: await boxOf(title),
    descriptionNode,
    description: descriptionNode === null ? null : await boxOf(descriptionNode),
    navBox: await boxOf(nav),
    links: await nav.getByRole("link").evaluateAll((nodes) =>
      nodes.map((node) => ({
        label: node.textContent?.trim() ?? "",
        href: node.getAttribute("href"),
        current: node.getAttribute("aria-current"),
      })),
    ),
    headerBottomBorder: await pageHeader.evaluate((node) =>
      Number.parseFloat(getComputedStyle(node).borderBottomWidth),
    ),
    navTopBorder: await nav.evaluate((node) =>
      Number.parseFloat(getComputedStyle(node).borderTopWidth),
    ),
  };
};

const headingGaps = (state: {
  header: Box;
  titleBox: Box;
  description: Box | null;
}) => {
  const contentBottom =
    state.description === null
      ? state.titleBox.y + state.titleBox.height
      : state.description.y + state.description.height;

  return {
    top: state.titleBox.y - state.header.y,
    bottom: state.header.y + state.header.height - contentBottom,
  };
};

const expectMobileShell = async (
  state: MobileShellState,
  route: ShellRoute,
  viewport: Viewport,
): Promise<void> => {
  expectNear(state.header.y, 0);
  expectNear(state.header.x, 0);
  expectNear(state.header.x + state.header.width, viewport.width);
  expectNear(state.titleBox.x - state.header.x, MOBILE_CONTENT_INSET);

  const gaps = headingGaps(state);
  expect(gaps.top).toBeGreaterThan(0);
  expect(gaps.bottom).toBeGreaterThan(0);

  expect(state.headerBottomBorder).toBe(0);
  expect(state.navTopBorder).toBeGreaterThan(0);

  expectNear(state.navBox.x, 0);
  expectNear(state.navBox.width, viewport.width);
  expectNear(state.navBox.y + state.navBox.height, viewport.height);

  expect(state.links).toEqual([
    { label: "Home", href: "/", current: route.path === "/" ? "page" : null },
    {
      label: "Activity",
      href: "/activity",
      current: route.path === "/activity" ? "page" : null,
    },
    {
      label: "Sources",
      href: "/sources",
      current: route.path === "/sources" ? "page" : null,
    },
    {
      label: "Settings",
      href: "/settings",
      current: route.path === "/settings" ? "page" : null,
    },
  ]);

  await expectPinnedOpaque(state.pageHeader);
  await expectPinnedOpaque(state.nav);
  await expect(state.nav).toBeVisible();
  await expect(state.pageHeader).toBeVisible();
  await expect(state.title).toBeVisible();
};

const expectNoMobileTopChrome = async (page: Page): Promise<void> => {
  await expect(page.locator("header.h-12")).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Toggle sidebar" }),
  ).toHaveCount(0);
};

const scrollToEndClearance = async (page: Page) =>
  page.evaluate(() => {
    const max = document.documentElement.scrollHeight - window.innerHeight;
    window.scrollTo(0, max);
    const nav = document.querySelector('nav[aria-label="Primary navigation"]');
    const content = document.querySelector('[data-slot="sidebar-inset"] > div');
    const last = content?.lastElementChild;
    if (!nav || !last) {
      throw new Error("expected the bottom nav and page content to exist");
    }
    const navRect = nav.getBoundingClientRect();
    const lastRect = last.getBoundingClientRect();

    return {
      maxScroll: max,
      lastBottom: lastRect.bottom,
      navTop: navRect.top,
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    };
  });

type DesktopShellState = {
  title: Locator;
  pageHeader: Locator;
  main: Box;
  header: Box;
  titleBox: Box;
  description: Box | null;
  descriptionNode: Locator | null;
};

const readDesktopShell = async (
  page: Page,
  { heading, description }: ShellRoute,
): Promise<DesktopShellState> => {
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
    descriptionNode,
    description: descriptionNode === null ? null : await boxOf(descriptionNode),
  };
};

const expectDesktopBand = (
  state: DesktopShellState,
  viewport: Viewport,
): void => {
  expectNear(state.header.x, state.main.x);
  expectNear(state.header.x + state.header.width, viewport.width);
  expectNear(state.main.x + state.main.width, viewport.width);
  expectNear(state.titleBox.x - state.header.x, DESKTOP_CONTENT_INSET);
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
    state.titleBox.y + state.titleBox.height - BOX_TOLERANCE_PX,
  );
  expect(state.description.y + state.description.height).toBeLessThanOrEqual(
    state.header.y + state.header.height + BOX_TOLERANCE_PX,
  );
};

test.describe("app shell", () => {
  test("shows the bottom navigation bar and pins the page header at the viewport top on every screen below md", async ({
    page,
  }) => {
    await page.setViewportSize(MOBILE_VIEWPORTS[0]);
    await seedScrollableShell(page);

    for (const viewport of MOBILE_VIEWPORTS) {
      await page.setViewportSize(viewport);

      for (const route of ROUTES) {
        await gotoSettled(page, route.path);
        await waitForScrollableDocument(page);

        await expectNoMobileTopChrome(page);

        const restState = await readMobileShell(page, route);
        await expectMobileShell(restState, route, viewport);
        await expectDescriptionInBand(restState);

        await scrollDocument(page);

        const stuckState = await readMobileShell(page, route);
        await expectMobileShell(stuckState, route, viewport);
        await expectDescriptionInBand(stuckState);
        await expect(stuckState.title).toBeInViewport({ ratio: 1 });
        expectNear(headingGaps(stuckState).top, headingGaps(restState).top);
        expectNear(
          headingGaps(stuckState).bottom,
          headingGaps(restState).bottom,
        );

        const endState = await scrollToEndClearance(page);
        expect(endState.maxScroll).toBeGreaterThan(32);
        expect(endState.lastBottom).toBeLessThanOrEqual(
          endState.navTop + BOX_TOLERANCE_PX,
        );
        expect(endState.scrollWidth).toBeLessThanOrEqual(endState.innerWidth);
      }
    }
  });

  test("taps every bottom destination on every screen below md", async ({
    page,
  }) => {
    for (const viewport of MOBILE_VIEWPORTS) {
      await page.setViewportSize(viewport);
      await gotoSettled(page, "/");

      for (const route of ROUTES) {
        const nav = bottomNav(page);
        await nav.getByRole("link", { name: route.heading }).click();

        await expect(page).toHaveURL(
          route.path === "/" ? /\/$/ : new RegExp(`${route.path}$`),
        );
        await expect(
          page.getByRole("heading", { name: route.heading, level: 1 }),
        ).toBeVisible();
        await expect(
          nav.getByRole("link", { name: route.heading }),
        ).toHaveAttribute("aria-current", "page");
      }
    }
  });

  test("shows no bottom bar and pins the page header at desktop geometry on every screen from md up", async ({
    page,
  }) => {
    await page.setViewportSize(DESKTOP_VIEWPORTS[0]);
    await seedScrollableShell(page);

    for (const viewport of DESKTOP_VIEWPORTS) {
      await page.setViewportSize(viewport);

      for (const route of ROUTES) {
        await gotoSettled(page, route.path);
        await waitForScrollableDocument(page);

        await expect(bottomNav(page)).toBeHidden();

        const restState = await readDesktopShell(page, route);
        await expect(restState.title).toBeVisible();
        await expectDescriptionInBand(restState);
        expectDesktopBand(restState, viewport);
        const restGaps = headingGaps(restState);
        expect(restGaps.top).toBeGreaterThan(0);
        expect(restGaps.bottom).toBeGreaterThan(0);

        await scrollDocument(page);

        const stuckState = await readDesktopShell(page, route);
        await expect(stuckState.title).toBeVisible();
        await expect(stuckState.title).toBeInViewport({ ratio: 1 });
        await expectDescriptionInBand(stuckState);
        expectDesktopBand(stuckState, viewport);
        expect(stuckState.header.y).toBeLessThanOrEqual(1);

        const stuckGaps = headingGaps(stuckState);
        expect(stuckGaps.top).toBeGreaterThan(0);
        expect(stuckGaps.bottom).toBeGreaterThan(0);
        expectNear(stuckGaps.top, restGaps.top);
        expectNear(stuckGaps.bottom, restGaps.bottom);

        await expectPinnedOpaque(stuckState.pageHeader);
      }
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

  test("navigates between screens from the sidebar at every desktop width", async ({
    page,
  }) => {
    for (const viewport of DESKTOP_VIEWPORTS) {
      await page.setViewportSize(viewport);
      await gotoSettled(page, "/");

      const sidebar = page.locator('[data-slot="sidebar"][data-state]');
      await expect(sidebar).toBeVisible();
      await expect(sidebar).toHaveAttribute("data-state", "expanded");

      await sidebar.getByRole("link", { name: "Activity" }).click();
      await expect(page).toHaveURL(/\/activity$/);
      await expect(
        page.getByRole("heading", { name: "Activity", level: 1 }),
      ).toBeVisible();
    }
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
