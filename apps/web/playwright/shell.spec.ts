import { expect, type Locator, type Page, test } from "@playwright/test";
import {
  makeDemoLedgerEvents,
  makeDemoSource,
  makeDemoSources,
} from "@zk-sats/core/fixtures";
import { boxOf, seedLedgerRows } from "./ledger-helpers";
import { gotoSettled } from "./settle";

const ROUTES = [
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

const expectPinnedPaint = async (element: Locator): Promise<void> => {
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
      hairline: Number.parseFloat(style.borderBottomWidth) > 0,
    };
  }, box);

  expect(result.hits).toEqual([true, true, true]);
  expect(result.opaque).toBe(true);
  expect(result.hairline).toBe(true);
};

test.describe("app shell", () => {
  test("pins the mobile top bar and page header over scrolling content on every screen", async ({
    page,
  }) => {
    await page.setViewportSize(MOBILE_VIEWPORT);
    await seedScrollableShell(page);

    for (const { path, heading, description } of ROUTES) {
      await gotoSettled(page, path);

      const trigger = page.getByRole("button", { name: "Toggle sidebar" });
      const title = page.getByRole("heading", { name: heading, level: 1 });
      const mobileBar = page.locator("header").filter({ has: trigger });
      const pageHeader = page.locator("header").filter({ has: title });

      await expect(mobileBar).toBeVisible();
      await expect(pageHeader).toBeVisible();

      await scrollDocument(page);

      await expect(title).toBeVisible();
      await expect(title).toBeInViewport({ ratio: 1 });
      await expect(trigger).toBeVisible();

      const barBox = await boxOf(mobileBar);
      const headerBox = await boxOf(pageHeader);
      const titleBox = await boxOf(title);
      const triggerBox = await boxOf(trigger);

      expect(barBox.y).toBeLessThanOrEqual(1);
      expect(headerBox.y).toBeGreaterThanOrEqual(barBox.y + barBox.height - 1);
      expect(titleBox.y).toBeGreaterThanOrEqual(barBox.y + barBox.height - 1);
      expect(titleBox.y).toBeGreaterThanOrEqual(headerBox.y - 1);
      expect(titleBox.y + titleBox.height).toBeLessThanOrEqual(
        headerBox.y + headerBox.height + 1,
      );
      expect(headerBox.y + headerBox.height).toBeLessThanOrEqual(
        MOBILE_VIEWPORT.height,
      );
      expect(titleBox.y + titleBox.height).toBeLessThanOrEqual(
        MOBILE_VIEWPORT.height,
      );
      expect(triggerBox.y).toBeGreaterThanOrEqual(barBox.y);
      expect(triggerBox.y + triggerBox.height).toBeLessThanOrEqual(
        barBox.y + barBox.height,
      );

      await expectPinnedPaint(mobileBar);
      await expectPinnedPaint(pageHeader);

      if (description !== undefined) {
        const descriptionNode = pageHeader.getByText(description);
        await expect(descriptionNode).toBeVisible();
        const descriptionBox = await boxOf(descriptionNode);
        expect(descriptionBox.y).toBeGreaterThanOrEqual(
          titleBox.y + titleBox.height - 1,
        );
        expect(descriptionBox.y + descriptionBox.height).toBeLessThanOrEqual(
          headerBox.y + headerBox.height + 1,
        );
      }

      await trigger.click();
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

    for (const { path, heading } of ROUTES) {
      await gotoSettled(page, path);

      const title = page.getByRole("heading", { name: heading, level: 1 });
      const pageHeader = page.locator("header").filter({ has: title });

      await expect(title).toBeVisible();

      await scrollDocument(page);

      await expect(title).toBeVisible();
      await expect(title).toBeInViewport({ ratio: 1 });

      const headerBox = await boxOf(pageHeader);
      const titleBox = await boxOf(title);

      expect(headerBox.y).toBeLessThanOrEqual(1);
      expect(headerBox.y + headerBox.height).toBeLessThanOrEqual(
        DESKTOP_VIEWPORT.height,
      );
      expect(titleBox.y).toBeGreaterThanOrEqual(headerBox.y - 1);
      expect(titleBox.y + titleBox.height).toBeLessThanOrEqual(
        headerBox.y + headerBox.height + 1,
      );
      expect(titleBox.y + titleBox.height).toBeLessThanOrEqual(
        DESKTOP_VIEWPORT.height,
      );

      await expectPinnedPaint(pageHeader);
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
