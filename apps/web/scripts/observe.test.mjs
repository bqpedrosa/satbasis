import { describe, expect, it } from "vitest";
import {
  buildStampIsFresh,
  contextOptionsFor,
  groupFontBytes,
  parseInventoryRoutes,
  round6,
  totalBytes,
} from "./observe-helpers.mjs";

describe("round6", () => {
  it("rounds a layout-shift score to six decimals for a stable series", () => {
    expect(round6(0.007340613754738186)).toBe(0.007341);
    expect(round6(0)).toBe(0);
  });
});

describe("parseInventoryRoutes", () => {
  it("reads each route's URL path out of its table", () => {
    const routes = parseInventoryRoutes(
      [
        'alsoWatch = ["apps/web/browser.toml"]',
        "",
        "[routes.home]",
        'path = "/"',
        'paths = ["apps/web/src/app/(app)/page.tsx"]',
        'profiles = ["desktop"]',
        "flows = []",
        "",
        "[routes.activity]",
        'path = "/activity" # the ledger',
        "",
      ].join("\n"),
    );

    expect(routes.get("home")?.path).toBe("/");
    expect(routes.get("activity")?.path).toBe("/activity");
    expect(routes.size).toBe(2);
  });

  it("leaves a route without a path pathless, for the caller to refuse", () => {
    const routes = parseInventoryRoutes('[routes.home]\npaths = ["x"]\n');

    expect(routes.get("home")).toEqual({});
  });
});

describe("contextOptionsFor", () => {
  const devices = {
    "Desktop Chrome": {
      viewport: { width: 1280, height: 720 },
      userAgent: "desktop-ua",
      deviceScaleFactor: 1,
      defaultBrowserType: "chromium",
    },
    "Pixel 7": {
      viewport: { width: 412, height: 839 },
      userAgent: "mobile-ua",
      isMobile: true,
      hasTouch: true,
      deviceScaleFactor: 2.625,
      defaultBrowserType: "chromium",
    },
  };

  it("maps desktop to a non-touch desktop context", () => {
    const options = contextOptionsFor("desktop", devices);

    expect(options.viewport).toEqual({ width: 1280, height: 720 });
    expect(options.isMobile).toBe(false);
    expect(options.hasTouch).toBe(false);
  });

  it("maps mobile to a touch context", () => {
    const options = contextOptionsFor("mobile", devices);

    expect(options.isMobile).toBe(true);
    expect(options.hasTouch).toBe(true);
    expect(options.userAgent).toBe("mobile-ua");
  });

  it("refuses a profile nobody defined", () => {
    expect(() => contextOptionsFor("tablet", devices)).toThrow(
      /unknown browser profile/,
    );
  });
});

describe("totalBytes", () => {
  it("prefers transferSize and falls back to the encoded body size", () => {
    const total = totalBytes({ transferSize: 0, encodedBodySize: 900 }, [
      { transferSize: 100, encodedBodySize: 120 },
      { transferSize: 0, encodedBodySize: 50 },
    ]);

    expect(total).toBe(1050);
  });

  it("counts a missing navigation entry as zero", () => {
    expect(totalBytes(null, [])).toBe(0);
  });
});

describe("groupFontBytes", () => {
  it("sums a family's files matched by URL suffix and keeps loaded families at zero", () => {
    const fonts = groupFontBytes(
      [
        {
          family: "Geist Sans",
          src: "/_next/static/media/geist-sans.woff2",
        },
        {
          family: "Geist Sans",
          src: "/_next/static/media/geist-sans-bold.woff2",
        },
        { family: "Geist Mono", src: "../media/geist-mono.woff2" },
        { family: "Geist Fallback", src: "" },
      ],
      [
        {
          name: "http://127.0.0.1:3100/_next/static/media/geist-sans.woff2",
          transferSize: 100,
          encodedBodySize: 100,
        },
        {
          name: "http://127.0.0.1:3100/_next/static/media/geist-sans-bold.woff2",
          transferSize: 0,
          encodedBodySize: 80,
        },
        {
          name: "http://127.0.0.1:3100/_next/static/media/geist-mono.woff2",
          transferSize: 60,
          encodedBodySize: 60,
        },
      ],
      ["Geist Sans", "Geist Mono", "Unmatched Serif"],
    );

    expect(fonts).toEqual([
      { family: "Geist Mono", bytes: 60 },
      { family: "Geist Sans", bytes: 180 },
      { family: "Unmatched Serif", bytes: 0 },
    ]);
  });
});

describe("buildStampIsFresh", () => {
  const stamp = {
    apiUrl: "http://127.0.0.1:3100",
    mocking: "enabled",
    sourceMtime: 100,
  };

  it("is fresh for the same origin and no newer source", () => {
    expect(buildStampIsFresh(stamp, "http://127.0.0.1:3100", 100)).toBe(true);
    expect(buildStampIsFresh(stamp, "http://127.0.0.1:3100", 99)).toBe(true);
  });

  it("is stale for another origin, mocking off, newer source, or no stamp", () => {
    expect(buildStampIsFresh(stamp, "http://127.0.0.1:3200", 100)).toBe(false);
    expect(
      buildStampIsFresh({ ...stamp, mocking: "disabled" }, stamp.apiUrl, 100),
    ).toBe(false);
    expect(buildStampIsFresh(stamp, stamp.apiUrl, 101)).toBe(false);
    expect(buildStampIsFresh(null, stamp.apiUrl, 100)).toBe(false);
  });
});
