import { expect, type Locator, type Page, test } from "@playwright/test";
import {
  makeDemoLedgerEvents,
  makeDemoSource,
  makeDemoSources,
} from "@satbasis/core/fixtures";
import { boxOf, seedLedgerRows, skipDemoSeed } from "./ledger-helpers";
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
const SAFE_AREA_INSET_PX = 34;
const FOOTER_VIEWPORTS = [
  { width: 375, height: 667 },
  { width: 412, height: 915 },
  { width: 700, height: 800 },
  { width: 1024, height: 768 },
  { width: 1280, height: 800 },
  { width: 1280, height: 720 },
] as const;
const DISCLAIMER =
  "satbasis is a local-first portfolio and cost-basis tracker. Figures are estimates for information only — not financial, tax, or legal advice. Verify calculations against your records and consult a qualified tax professional.";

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

const footerOf = (page: Page): Locator => page.locator("footer");

const expectSharedFooter = async (page: Page): Promise<void> => {
  const footer = footerOf(page);
  await expect(footer).toHaveCount(1);
  await expect(footer).toHaveText(DISCLAIMER);
  await expect(footer).toBeVisible();
};

const holdIdbReads = (page: Page) =>
  page.addInitScript(() => {
    const descriptor = Object.getOwnPropertyDescriptor(
      IDBRequest.prototype,
      "onsuccess",
    );
    const setHandler = descriptor?.set;

    if (!setHandler) {
      throw new Error("IDBRequest.onsuccess has no setter to wrap");
    }

    const pending: Array<() => void> = [];
    let released = false;
    const release = () => {
      released = true;

      for (const run of pending.splice(0)) {
        run();
      }
    };
    (window as unknown as { __releaseIdbReads: () => void }).__releaseIdbReads =
      release;

    Object.defineProperty(IDBRequest.prototype, "onsuccess", {
      configurable: true,
      enumerable: descriptor.enumerable,
      get: descriptor.get,
      set(handler: ((this: IDBRequest, event: Event) => void) | null) {
        if (typeof handler !== "function") {
          setHandler.call(this, handler);
          return;
        }

        const request = this;
        setHandler.call(request, function (this: IDBRequest, event: Event) {
          if (request.transaction?.mode !== "readonly" || released) {
            handler.call(this, event);
            return;
          }
          pending.push(() => handler.call(this, event));
        });
      },
    });
  });

const releaseIdbReads = async (page: Page): Promise<void> => {
  await page.evaluate(() => {
    (
      window as unknown as { __releaseIdbReads: () => void }
    ).__releaseIdbReads();
  });
};

const failIdbReads = (page: Page) =>
  page.addInitScript(() => {
    const readMethods = [
      "get",
      "getKey",
      "getAll",
      "getAllKeys",
      "getAllRecords",
      "count",
      "openCursor",
      "openKeyCursor",
    ] as const;

    for (const prototype of [IDBObjectStore.prototype, IDBIndex.prototype]) {
      for (const name of readMethods) {
        const original = (prototype as unknown as Record<string, unknown>)[
          name
        ];

        if (typeof original !== "function") {
          continue;
        }

        Object.defineProperty(prototype, name, {
          configurable: true,
          writable: true,
          value: function (
            this: IDBObjectStore | IDBIndex,
            ...args: unknown[]
          ) {
            const transaction =
              "objectStore" in this
                ? this.objectStore.transaction
                : this.transaction;

            if (transaction?.mode === "readonly") {
              throw new Error("simulated local store read failure");
            }

            return (original as (...callArgs: unknown[]) => unknown).apply(
              this,
              args,
            );
          },
        });
      }
    }
  });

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

type FooterState = Awaited<ReturnType<typeof readFooterState>>;

const readFooterState = async (page: Page) => {
  const footer = footerOf(page);

  return footer.evaluate((node) => {
    const wrapper = node.parentElement;
    const main = document.querySelector('[data-slot="sidebar-inset"]');
    const header = document.querySelector("header");
    const nav = document.querySelector('nav[aria-label="Primary navigation"]');
    const content = wrapper?.firstElementChild;
    const rect = node.getBoundingClientRect();
    const style = getComputedStyle(node);
    const wrapperStyle = wrapper === null ? null : getComputedStyle(wrapper);
    const probe = document.createElement("span");
    probe.className = "text-muted-foreground";
    probe.style.position = "absolute";
    probe.style.visibility = "hidden";
    document.body.appendChild(probe);
    const mutedColor = getComputedStyle(probe).color;
    probe.remove();
    const headerRect = header?.getBoundingClientRect();
    const navRect = nav?.getBoundingClientRect();

    return {
      left: rect.left,
      right: rect.right,
      top: rect.top,
      bottom: rect.bottom,
      headerLeft: headerRect?.left ?? 0,
      headerRight: headerRect?.right ?? 0,
      contentBottom: content?.getBoundingClientRect().bottom ?? rect.top,
      wrapperBottom: wrapper?.getBoundingClientRect().bottom ?? rect.bottom,
      wrapperPaddingBottom:
        wrapperStyle === null
          ? 0
          : Number.parseFloat(wrapperStyle.paddingBottom),
      fontSize: Number.parseFloat(style.fontSize),
      color: style.color,
      mutedColor,
      backgroundColor: style.backgroundColor,
      mainBackground:
        main === null ? "" : getComputedStyle(main).backgroundColor,
      position: style.position,
      zIndex: style.zIndex,
      borderTopWidth: Number.parseFloat(style.borderTopWidth),
      borderTopStyle: style.borderTopStyle,
      paddingTop: Number.parseFloat(style.paddingTop),
      marginTop: Number.parseFloat(style.marginTop),
      scrollHeight: document.documentElement.scrollHeight,
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
      innerHeight: window.innerHeight,
      scrollY: window.scrollY,
      linkCount: node.querySelectorAll(
        "a, button, input, select, textarea, [role='button'], [tabindex]",
      ).length,
      inHeader: header?.contains(node) ?? false,
      inSidebar:
        document.querySelector('[data-slot="sidebar"]')?.contains(node) ??
        false,
      navTop: navRect?.top ?? null,
      navHeight: navRect?.height ?? 0,
    };
  });
};

const expectClearsBottomNav = (state: FooterState): void => {
  if (state.navHeight > 0 && state.navTop !== null) {
    expect(state.bottom).toBeLessThanOrEqual(state.navTop + BOX_TOLERANCE_PX);
  }
};

const expectFooterGeometry = (state: FooterState, viewport: Viewport): void => {
  const inset =
    viewport.width < 768 ? MOBILE_CONTENT_INSET : DESKTOP_CONTENT_INSET;

  expectNear(state.left, state.headerLeft + inset);
  expectNear(state.right, state.headerRight - inset);
  expect(state.fontSize).toBe(12);
  expect(state.color).toBe(state.mutedColor);
  expect(
    state.backgroundColor === "rgba(0, 0, 0, 0)" ||
      state.backgroundColor === state.mainBackground,
  ).toBe(true);
  expect(state.position).toBe("static");
  expect(state.zIndex).toBe("auto");
  expect(state.borderTopWidth).toBeGreaterThan(0);
  expect(state.borderTopStyle).toBe("solid");
  expect(state.paddingTop).toBeGreaterThan(0);
  expect(state.marginTop).toBeGreaterThan(0);
  expect(state.scrollWidth).toBeLessThanOrEqual(state.innerWidth);
  expect(state.linkCount).toBe(0);
  expect(state.inHeader).toBe(false);
  expect(state.inSidebar).toBe(false);
  expect(state.top).toBeGreaterThanOrEqual(
    state.contentBottom - BOX_TOLERANCE_PX,
  );
};

const waitForRouteState = async (
  page: Page,
  path: string,
  state: "empty" | "populated",
  heading: string,
): Promise<void> => {
  await expect(
    page.getByRole("heading", { name: heading, level: 1 }),
  ).toBeVisible();

  if (state === "empty") {
    if (path === "/") {
      await expect(page.getByTestId("portfolio-empty")).toBeVisible();
    } else if (path === "/activity") {
      await expect(page.getByTestId("activity-empty")).toBeVisible();
    } else if (path === "/sources") {
      await expect(page.getByTestId("sources-empty")).toBeVisible();
    } else {
      await expect(
        page.getByTestId("settings-deleted-entries-empty"),
      ).toBeVisible();
    }

    return;
  }

  if (path === "/") {
    await expect(page.getByTestId("portfolio-value")).toBeVisible();
  } else if (path === "/activity") {
    await expect(page.getByTestId("activity-row").first()).toBeVisible();
  } else if (path === "/sources") {
    await expect(page.getByTestId("source-row").first()).toBeVisible();
  } else {
    await expect(page.getByTestId("settings-trust")).toBeVisible();
  }
};

const expectFooterCoveredByOverlay = async (page: Page): Promise<void> => {
  const box = await boxOf(footerOf(page));
  const covered = await page.evaluate(
    ({ x, y }) => {
      const top = document.elementFromPoint(x, y);

      return (
        top?.closest(
          '[data-slot="dialog-overlay"], [data-slot="dialog-content"], [data-slot="sheet-overlay"], [data-slot="sheet-content"]',
        ) !== null
      );
    },
    { x: box.x + box.width / 2, y: box.y + box.height / 2 },
  );

  expect(covered).toBe(true);
};

const scrollToEndClearance = async (page: Page) =>
  page.evaluate(() => {
    const max = document.documentElement.scrollHeight - window.innerHeight;
    window.scrollTo(0, max);
    const nav = document.querySelector('nav[aria-label="Primary navigation"]');
    const wrapper = document.querySelector('[data-slot="sidebar-inset"] > div');
    const content = wrapper?.firstElementChild;
    const footer = wrapper?.lastElementChild;
    if (!nav || !content || !footer) {
      throw new Error(
        "expected the bottom nav, page content and shared footer to exist",
      );
    }
    const navRect = nav.getBoundingClientRect();
    const contentRect = content.getBoundingClientRect();
    const footerRect = footer.getBoundingClientRect();

    return {
      maxScroll: max,
      contentBottom: contentRect.bottom,
      footerBottom: footerRect.bottom,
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
        expect(endState.contentBottom).toBeLessThanOrEqual(
          endState.navTop + BOX_TOLERANCE_PX,
        );
        expect(endState.footerBottom).toBeLessThanOrEqual(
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

  test("renders the shared disclaimer footer once on every screen in populated and empty states", async ({
    browser,
    page,
  }) => {
    for (const route of ROUTES) {
      await gotoSettled(page, route.path);
      await waitForRouteState(page, route.path, "populated", route.heading);
      await expectSharedFooter(page);
    }

    const emptyContext = await browser.newContext({
      baseURL: new URL(page.url()).origin,
    });
    const emptyPage = await emptyContext.newPage();
    await skipDemoSeed(emptyPage);

    for (const route of ROUTES) {
      await gotoSettled(emptyPage, route.path);
      await waitForRouteState(emptyPage, route.path, "empty", route.heading);
      await expectSharedFooter(emptyPage);
    }

    await emptyContext.close();
  });

  test("renders the shared disclaimer footer on every screen while loading and when local reads fail", async ({
    page,
  }) => {
    const context = page.context();
    const loadingPage = await context.newPage();
    await skipDemoSeed(loadingPage);
    await holdIdbReads(loadingPage);

    for (const route of ROUTES) {
      await gotoSettled(loadingPage, route.path);
      await expectSharedFooter(loadingPage);

      if (route.path === "/") {
        await expect(
          loadingPage.getByTestId("portfolio-loading"),
        ).toBeVisible();
      } else if (route.path === "/activity") {
        await expect(loadingPage.getByTestId("activity-loading")).toBeVisible();
      } else if (route.path === "/sources") {
        await expect(loadingPage.getByTestId("sources-loading")).toBeVisible();
      }

      await releaseIdbReads(loadingPage);
      await waitForRouteState(loadingPage, route.path, "empty", route.heading);
      await expectSharedFooter(loadingPage);
    }

    await loadingPage.close();

    const errorPage = await context.newPage();
    await skipDemoSeed(errorPage);
    await failIdbReads(errorPage);

    for (const route of ROUTES) {
      await gotoSettled(errorPage, route.path);
      await expectSharedFooter(errorPage);

      if (route.path === "/") {
        await expect(errorPage.getByTestId("price-error")).toBeVisible();
      } else if (route.path === "/activity") {
        await expect(errorPage.getByTestId("activity-error")).toBeVisible();
      } else if (route.path === "/sources") {
        await expect(errorPage.getByTestId("sources-error")).toBeVisible();
      } else {
        await expect(
          errorPage.getByTestId("settings-deleted-entries-error"),
        ).toBeVisible();
      }
    }

    await errorPage.close();
  });

  test("keeps the shared footer at its geometry and in normal flow across the viewport ladder", async ({
    page,
  }) => {
    await page.setViewportSize(FOOTER_VIEWPORTS[0]);
    await seedScrollableShell(page);

    for (const viewport of FOOTER_VIEWPORTS) {
      await page.setViewportSize(viewport);

      for (const route of ROUTES) {
        await gotoSettled(page, route.path);
        await waitForRouteState(page, route.path, "populated", route.heading);
        await waitForScrollableDocument(page);
        await expectSharedFooter(page);

        const topState = await readFooterState(page);
        expectFooterGeometry(topState, viewport);
        expect(topState.scrollHeight).toBeGreaterThan(
          topState.innerHeight + 32,
        );

        await scrollDocument(page);

        const scrolledState = await readFooterState(page);
        expectNear(topState.top - scrolledState.top, scrolledState.scrollY);
        expect(scrolledState.top).toBeGreaterThanOrEqual(
          scrolledState.contentBottom - BOX_TOLERANCE_PX,
        );

        await page.evaluate(() =>
          window.scrollTo(0, document.documentElement.scrollHeight),
        );

        const endState = await readFooterState(page);
        expectNear(endState.top - endState.contentBottom, endState.marginTop);
        expect(endState.bottom).toBeLessThanOrEqual(
          endState.innerHeight + BOX_TOLERANCE_PX,
        );

        if (endState.navHeight > 0 && endState.navTop !== null) {
          expect(endState.navTop).toBeGreaterThan(0);
        }
        expectClearsBottomNav(endState);
      }
    }
  });

  test("pins the shared footer to the bottom of short screens and keeps it in flow on long ones", async ({
    page,
  }) => {
    await skipDemoSeed(page);
    let shortCount = 0;
    let longCount = 0;

    for (const viewport of FOOTER_VIEWPORTS) {
      await page.setViewportSize(viewport);

      for (const route of ROUTES) {
        await gotoSettled(page, route.path);
        await waitForRouteState(page, route.path, "empty", route.heading);
        await expectSharedFooter(page);

        const state = await readFooterState(page);
        expectFooterGeometry(state, viewport);

        if (state.scrollHeight <= state.innerHeight + 1) {
          shortCount += 1;
          expectNear(
            state.bottom,
            state.wrapperBottom - state.wrapperPaddingBottom,
          );

          expectClearsBottomNav(state);
        } else {
          longCount += 1;
          await page.evaluate(() =>
            window.scrollTo(0, document.documentElement.scrollHeight),
          );
          const endState = await readFooterState(page);
          expect(endState.bottom).toBeLessThanOrEqual(
            endState.innerHeight + BOX_TOLERANCE_PX,
          );

          expectClearsBottomNav(endState);
        }
      }
    }

    expect(shortCount).toBeGreaterThan(0);
    expect(longCount).toBeGreaterThan(0);
  });

  test("clears a nonzero emulated bottom safe-area inset above the mobile bottom nav", async ({
    page,
  }) => {
    await skipDemoSeed(page);
    const cdp = await page.context().newCDPSession(page);

    for (const viewport of FOOTER_VIEWPORTS) {
      await page.setViewportSize(viewport);

      for (const route of ROUTES) {
        await gotoSettled(page, route.path);
        await waitForRouteState(page, route.path, "empty", route.heading);
        await expectSharedFooter(page);

        await cdp.send("Emulation.setSafeAreaInsetsOverride", {
          insets: {},
        });
        const baseline = await readFooterState(page);
        await cdp.send("Emulation.setSafeAreaInsetsOverride", {
          insets: {
            bottom: SAFE_AREA_INSET_PX,
            bottomMax: SAFE_AREA_INSET_PX,
          },
        });
        await page.evaluate(() =>
          window.scrollTo(0, document.documentElement.scrollHeight),
        );
        const insetState = await readFooterState(page);
        const isMobileNav = viewport.width < 768;

        expectNear(
          insetState.wrapperPaddingBottom - baseline.wrapperPaddingBottom,
          isMobileNav ? SAFE_AREA_INSET_PX : 0,
        );

        if (!isMobileNav) {
          expect(insetState.navHeight).toBe(0);
          continue;
        }

        expect(insetState.navHeight).toBeGreaterThan(0);
        expect(insetState.navTop).not.toBeNull();
        expectClearsBottomNav(insetState);

        expect(insetState.bottom).toBeLessThanOrEqual(
          insetState.innerHeight - SAFE_AREA_INSET_PX + BOX_TOLERANCE_PX,
        );
      }
    }

    await cdp.send("Emulation.setSafeAreaInsetsOverride", { insets: {} });
  });

  test("keeps the shared footer in the page behind open dialog and sheet overlays", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    const [source] = makeDemoSources();
    const [event] = makeDemoLedgerEvents();
    await seedLedgerRows(page, { sources: [source], events: [event] });
    await gotoSettled(page, "/sources");
    await waitForRouteState(page, "/sources", "populated", "Sources");
    await expectSharedFooter(page);

    const dialog = page.getByTestId("add-source-dialog");
    await page.getByTestId("sources-add").click();
    await expect(dialog).toBeVisible();
    await expectSharedFooter(page);
    await expectFooterCoveredByOverlay(page);
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();

    await gotoSettled(page, "/activity");
    await waitForRouteState(page, "/activity", "populated", "Activity");
    await page.getByTestId("activity-row-open").first().click();
    await expect(page.locator('[data-slot="sheet-content"]')).toBeVisible();
    await expectSharedFooter(page);
    await expectFooterCoveredByOverlay(page);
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
