import assert from "node:assert/strict";
import { describe, it } from "node:test";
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
    assert.equal(round6(0.007340613754738186), 0.007341);
    assert.equal(round6(0), 0);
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
    assert.equal(routes.get("home").path, "/");
    assert.equal(routes.get("activity").path, "/activity");
    assert.equal(routes.size, 2);
  });

  it("leaves a route without a path pathless, for the caller to refuse", () => {
    const routes = parseInventoryRoutes('[routes.home]\npaths = ["x"]\n');
    assert.equal(routes.get("home").path, undefined);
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
    assert.deepEqual(options.viewport, { width: 1280, height: 720 });
    assert.equal(options.isMobile, false);
    assert.equal(options.hasTouch, false);
  });

  it("maps mobile to a touch context", () => {
    const options = contextOptionsFor("mobile", devices);
    assert.equal(options.isMobile, true);
    assert.equal(options.hasTouch, true);
    assert.equal(options.userAgent, "mobile-ua");
  });

  it("refuses a profile nobody defined", () => {
    assert.throws(
      () => contextOptionsFor("tablet", devices),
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
    assert.equal(total, 1050);
  });

  it("counts a missing navigation entry as zero", () => {
    assert.equal(totalBytes(null, []), 0);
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
          name: "http://127.0.0.1:3000/_next/static/media/geist-sans.woff2",
          transferSize: 100,
          encodedBodySize: 100,
        },
        {
          name: "http://127.0.0.1:3000/_next/static/media/geist-sans-bold.woff2",
          transferSize: 0,
          encodedBodySize: 80,
        },
        {
          name: "http://127.0.0.1:3000/_next/static/media/geist-mono.woff2",
          transferSize: 60,
          encodedBodySize: 60,
        },
      ],
      ["Geist Sans", "Geist Mono", "Unmatched Serif"],
    );
    assert.deepEqual(fonts, [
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
    assert.equal(buildStampIsFresh(stamp, "http://127.0.0.1:3100", 100), true);
    assert.equal(buildStampIsFresh(stamp, "http://127.0.0.1:3100", 99), true);
  });

  it("is stale for another origin, mocking off, newer source, or no stamp", () => {
    assert.equal(buildStampIsFresh(stamp, "http://127.0.0.1:3200", 100), false);
    assert.equal(
      buildStampIsFresh({ ...stamp, mocking: "disabled" }, stamp.apiUrl, 100),
      false,
    );
    assert.equal(buildStampIsFresh(stamp, stamp.apiUrl, 101), false);
    assert.equal(buildStampIsFresh(null, stamp.apiUrl, 100), false);
  });
});
