// The harness the dark-factory observe runner invokes for this target
// (ADR-0332/0333 in dark-factory): one profile per invocation, named by
// FACTORY_BROWSER_* env, printing exactly one schema-v1 metrics JSON object
// to stdout. Everything else — build output, server logs, diagnostics —
// goes to stderr, because the runner parses stdout whole.
//
// The measured app is the production build served the way
// playwright.config.ts serves it (pnpm build && pnpm start, MSW mocking
// enabled), on a port chosen freely for this invocation: port 3000 may
// already be taken, here or by the next invocation in parallel.
//
// Secret isolation (CONTRIBUTING §5.4) binds this harness: mock API only
// (NEXT_PUBLIC_API_MOCKING=enabled), no credentials, no authenticated
// capture, and no response body is ever read — the harness keeps sizes,
// timings and computed styles, never content.

import { spawn } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { createServer } from "node:net";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { chromium, devices } from "@playwright/test";
import {
  buildStampIsFresh,
  contextOptionsFor,
  formatUnreachableDescriptor,
  groupFontBytes,
  parseInventoryRoutes,
  round6,
  tabLandingKey,
  tabPassHasWrapped,
  totalBytes,
  unreachableDescriptors,
} from "./observe-helpers.mjs";

// In-page collectors, installed before the first navigation so buffered
// entries from the document's first paint are not missed. They keep only
// numbers and a short element description per shift — never page content.
const installCollectors = () => {
  const descriptorOf = (el) => ({
    tag: (el.nodeName ?? "").toLowerCase(),
    text: el.textContent ?? "",
    ariaLabel:
      typeof el.getAttribute === "function"
        ? (el.getAttribute("aria-label") ?? "")
        : "",
  });
  window.__observe = { shifts: [], lcpMs: 0, descriptorOf };
  const describe = (node) => {
    if (node === null || node === undefined) return undefined;
    let text = (node.nodeName ?? "").toLowerCase();
    if (node.id) text += `#${node.id}`;
    if (typeof node.className === "string" && node.className.trim() !== "") {
      text += `.${node.className.trim().split(/\s+/).slice(0, 2).join(".")}`;
    }
    return text === "" ? undefined : text;
  };
  try {
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        if (entry.hadRecentInput) continue;
        const source = entry.sources?.[0]
          ? describe(entry.sources[0].node)
          : undefined;
        window.__observe.shifts.push(
          source === undefined
            ? { value: entry.value }
            : { value: entry.value, source },
        );
      }
    }).observe({ type: "layout-shift", buffered: true });
  } catch {
    // A browser without layout-shift entries measures no shifts.
  }
  try {
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        window.__observe.lcpMs = Math.max(
          window.__observe.lcpMs,
          entry.startTime,
        );
      }
    }).observe({ type: "largest-contentful-paint", buffered: true });
  } catch {
    // The read below falls back to the buffered LCP entries themselves.
  }
};

const readCollected = () => {
  const navigation = performance.getEntriesByType("navigation")[0];
  const resources = performance.getEntriesByType("resource").map((entry) => ({
    name: entry.name,
    transferSize: entry.transferSize,
    encodedBodySize: entry.encodedBodySize,
  }));
  const fontRules = [];
  for (const sheet of document.styleSheets) {
    let rules;
    try {
      rules = sheet.cssRules;
    } catch {
      continue;
    }
    for (const rule of rules) {
      if (rule.type !== CSSRule.FONT_FACE_RULE) continue;
      const match = rule.style.getPropertyValue("src").match(/url\(([^)]+)\)/);
      fontRules.push({
        family: rule.style
          .getPropertyValue("font-family")
          .replace(/['"]/g, "")
          .trim(),
        src: match === null ? "" : match[1].replace(/['"]/g, ""),
      });
    }
  }
  const loadedFamilies = [...document.fonts]
    .filter((font) => font.status === "loaded")
    .map((font) => font.family.replace(/['"]/g, "").trim());
  const lcpMs = Math.max(
    window.__observe?.lcpMs ?? 0,
    ...performance
      .getEntriesByType("largest-contentful-paint")
      .map((entry) => entry.startTime),
  );
  return {
    shifts: window.__observe?.shifts ?? [],
    lcpMs,
    navigation:
      navigation === undefined
        ? null
        : {
            transferSize: navigation.transferSize,
            encodedBodySize: navigation.encodedBodySize,
          },
    resources,
    fontRules,
    loadedFamilies,
  };
};

// The tabbable set a route offers: focusable elements that are enabled,
// in tab order (tabIndex >= 0), not inert, and actually rendered.
const enumerateTabbable = () => {
  const selector =
    'a[href], button, input, select, textarea, [tabindex], summary, [contenteditable="true"]';
  const tabbable = [...document.querySelectorAll(selector)].filter((el) => {
    if (el.disabled) return false;
    if (el.tabIndex < 0) return false;
    if (el.closest("[inert]")) return false;
    const style = window.getComputedStyle(el);
    if (style.display === "none" || style.visibility === "hidden") return false;
    const rect = el.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  });
  tabbable.forEach((el, index) => {
    el.setAttribute("data-observe-focus-index", String(index));
  });
  return tabbable.map((el) => window.__observe.descriptorOf(el));
};

// Focus reachability, concretely: an offered element is unreachable when
// real keyboard tabbing never lands on it during one full pass over the
// tabbable set, or lands on it while it shows no visible focus indication.
// One full pass runs until focus wraps to an element already landed on (or
// back to the body), not for exactly one Tab per enumerated element: a
// composite native control such as an <input type="date"> takes several
// Tab stops in Chromium (its month/day/year segments and picker), and a
// keyboard user tabbing through those stops still reaches every element
// after them. Counting stops against elements would starve whatever
// follows a date input and call it unreachable.
// Visible indication is a computed non-none outline of non-zero width, or
// any box-shadow (the ring the utilities here render) — read on the focused
// element at the moment the Tab lands, under keyboard modality.
const focusState = () => {
  const el = document.activeElement;
  if (el === null || el === document.body) return null;
  const style = window.getComputedStyle(el);
  const indicated =
    (style.outlineStyle !== "none" && style.outlineWidth !== "0px") ||
    style.boxShadow !== "none";
  const attr =
    typeof el.getAttribute === "function"
      ? el.getAttribute("data-observe-focus-index")
      : null;
  // The descriptor is read here, at the moment focus lands, because it is
  // the only moment an element with no enumeration index can be named.
  const descriptor = window.__observe.descriptorOf(el);
  return { idx: attr === null ? null : Number(attr), indicated, descriptor };
};

const isSettled = () => {
  const gates = Array.from(document.querySelectorAll("[data-gate-state]"));
  return (
    gates.length > 0 &&
    !gates.some((gate) => gate.getAttribute("data-gate-state") === "starting")
  );
};

const freePort = () =>
  new Promise((resolvePort, rejectPort) => {
    const server = createServer();
    server.once("error", rejectPort);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      const port =
        typeof address === "object" && address !== null ? address.port : 0;
      server.close(() => resolvePort(port));
    });
  });

const newestMtime = (path) => {
  let newest = 0;
  const visit = (target) => {
    let stats;
    try {
      stats = statSync(target);
    } catch {
      return;
    }
    if (stats.isDirectory()) {
      for (const entry of readdirSync(target)) visit(join(target, entry));
    } else {
      newest = Math.max(newest, stats.mtimeMs);
    }
  };
  visit(path);
  return newest;
};

const runToStderr = (command, args, options) =>
  new Promise((resolveRun, rejectRun) => {
    const child = spawn(command, args, {
      ...options,
      stdio: ["ignore", "pipe", "pipe"],
    });
    child.stdout.on("data", (chunk) => process.stderr.write(chunk));
    child.stderr.on("data", (chunk) => process.stderr.write(chunk));
    child.once("error", rejectRun);
    child.once("close", (code) => resolveRun(code ?? 1));
  });

// Build like the Playwright webServer does, unless a previous invocation
// already built exactly this app for exactly this origin: the runner asks
// once per profile, and rebuilding an unchanged app would spend the
// second invocation's whole budget re-measuring nothing new. The stamp
// records the API origin the build inlined (NEXT_PUBLIC_API_URL is baked
// at build time) and the newest source mtime it was built from; any newer
// source, or a different origin, rebuilds.
const ensureBuild = async (root, baseUrl) => {
  const stampPath = join(root, ".next", "observe-build-stamp.json");
  const newest = Math.max(
    newestMtime(join(root, "src")),
    newestMtime(join(root, "messages")),
    newestMtime(join(root, "package.json")),
  );
  let stamp = null;
  try {
    stamp = JSON.parse(readFileSync(stampPath, "utf8"));
  } catch {
    stamp = null;
  }
  if (
    existsSync(join(root, ".next", "BUILD_ID")) &&
    buildStampIsFresh(stamp, baseUrl, newest)
  ) {
    console.error("observe: reusing the current build for this origin");
    return;
  }
  console.error(`observe: building the app for ${baseUrl}`);
  const code = await runToStderr("pnpm", ["build"], {
    cwd: root,
    env: {
      ...process.env,
      NEXT_PUBLIC_API_MOCKING: "enabled",
      NEXT_PUBLIC_API_URL: baseUrl,
    },
  });
  if (code !== 0) throw new Error(`observe: pnpm build exited ${code}`);
  mkdirSync(join(root, ".next"), { recursive: true });
  writeFileSync(
    stampPath,
    `${JSON.stringify({ apiUrl: baseUrl, mocking: "enabled", sourceMtime: newest })}\n`,
  );
};

const startServer = (root, baseUrl, port) => {
  const child = spawn(
    "pnpm",
    ["start", "--port", String(port), "--hostname", "127.0.0.1"],
    {
      cwd: root,
      detached: true,
      env: {
        ...process.env,
        NEXT_PUBLIC_API_MOCKING: "enabled",
        NEXT_PUBLIC_API_URL: baseUrl,
      },
      stdio: ["ignore", "pipe", "pipe"],
    },
  );
  child.stdout.on("data", (chunk) => process.stderr.write(chunk));
  child.stderr.on("data", (chunk) => process.stderr.write(chunk));
  return child;
};

const stopServer = async (child) => {
  if (child.exitCode !== null) return;
  try {
    process.kill(-child.pid, "SIGTERM");
  } catch {
    child.kill("SIGTERM");
  }
  await Promise.race([
    new Promise((done) => child.once("close", done)),
    new Promise((done) => setTimeout(done, 5_000)),
  ]);
  if (child.exitCode === null) {
    try {
      process.kill(-child.pid, "SIGKILL");
    } catch {
      child.kill("SIGKILL");
    }
  }
};

const waitForServer = async (baseUrl) => {
  const deadline = Date.now() + 60_000;
  let lastError = "no response";
  while (Date.now() < deadline) {
    try {
      const response = await fetch(`${baseUrl}/`);
      if (response.status < 500) return;
      lastError = `HTTP ${response.status}`;
    } catch (error) {
      lastError = error instanceof Error ? error.message : String(error);
    }
    await new Promise((done) => setTimeout(done, 500));
  }
  throw new Error(
    `observe: the app never answered at ${baseUrl} (${lastError})`,
  );
};

const measureRoute = async (browser, contextOptions, baseUrl, path) => {
  const context = await browser.newContext(contextOptions);
  try {
    const page = await context.newPage();
    page.on("pageerror", (error) => {
      console.error(`observe: pageerror on ${path}: ${error.message}`);
    });
    await page.addInitScript(installCollectors);
    await page.goto(`${baseUrl}${path}`, {
      waitUntil: "load",
      timeout: 30_000,
    });
    // Settle the way the Playwright specs do: every data gate the document
    // publishes has left "starting". A route that never publishes one
    // still gets measured after the wait, and the miss is said on stderr.
    await page
      .waitForFunction(isSettled, null, { timeout: 15_000 })
      .catch(() => console.error(`observe: ${path} published no settled gate`));
    await page
      .waitForLoadState("networkidle", { timeout: 10_000 })
      .catch(() => undefined);
    await page.waitForTimeout(1_000);

    // CLS, LCP and bytes are read before any focus work: tabbing scrolls,
    // and this measurement is the load, not the traversal.
    const collected = await page.evaluate(readCollected);

    const enumerated = await page.evaluate(enumerateTabbable);
    const tabbable = enumerated.length;
    const visited = new Map();
    const unindexedDescriptors = [];
    let unindexedUnindicated = 0;
    const seenKeys = new Set();
    let previousKey = null;
    const maxSteps = tabbable * 8 + 16;
    for (let step = 0; step < maxSteps; step += 1) {
      await page.keyboard.press("Tab");
      const active = await page.evaluate(focusState);
      if (active === null) {
        previousKey = null;
        if (seenKeys.size > 0) break;
        continue;
      }
      const key = tabLandingKey(active);
      if (tabPassHasWrapped(seenKeys, previousKey, key)) break;
      if (key !== null) seenKeys.add(key);
      previousKey = key;
      if (active.idx === null) {
        if (!active.indicated) {
          unindexedUnindicated += 1;
          unindexedDescriptors.push(active.descriptor);
        }
      } else {
        visited.set(
          active.idx,
          (visited.get(active.idx) ?? false) || active.indicated,
        );
      }
    }
    const unvisited = tabbable - visited.size;
    const unindicated = [...visited.values()].filter(
      (indicated) => !indicated,
    ).length;
    const unreachable = Math.min(
      tabbable,
      unvisited + unindicated + unindexedUnindicated,
    );
    for (const descriptor of unreachableDescriptors(
      enumerated,
      visited,
      unindexedDescriptors,
    )) {
      console.error(
        `observe: unreachable focusable on ${path}: ${formatUnreachableDescriptor(descriptor)}`,
      );
    }

    return {
      cls: round6(
        collected.shifts.reduce((sum, shift) => sum + shift.value, 0),
      ),
      lcpMs: Math.round(collected.lcpMs),
      bytes: totalBytes(collected.navigation, collected.resources),
      shifts: collected.shifts.map((shift) => ({
        value: round6(shift.value),
        ...(shift.source === undefined ? {} : { source: shift.source }),
      })),
      focus: { tabbable, unreachable },
      fonts: groupFontBytes(
        collected.fontRules,
        collected.resources,
        collected.loadedFamilies,
      ),
    };
  } finally {
    await context.close();
  }
};

const main = async () => {
  const profile = process.env.FACTORY_BROWSER_PROFILE;
  const tree = process.env.FACTORY_BROWSER_TREE;
  const target = process.env.FACTORY_BROWSER_TARGET ?? "web";
  const routeIds = (process.env.FACTORY_BROWSER_ROUTES ?? "")
    .split(",")
    .map((id) => id.trim())
    .filter((id) => id !== "");
  if (profile === undefined || tree === undefined || routeIds.length === 0) {
    throw new Error(
      "observe: FACTORY_BROWSER_PROFILE, FACTORY_BROWSER_TREE and FACTORY_BROWSER_ROUTES are required",
    );
  }

  const root = process.cwd();
  const inventory = parseInventoryRoutes(
    readFileSync(join(root, "browser.toml"), "utf8"),
  );
  const requested = routeIds.map((id) => {
    const path = inventory.get(id)?.path;
    if (path === undefined) {
      throw new Error(`observe: route "${id}" is not in browser.toml`);
    }
    return { id, path };
  });

  const contextOptions = contextOptionsFor(profile, devices);
  const port = await freePort();
  const baseUrl = `http://127.0.0.1:${port}`;

  await ensureBuild(root, baseUrl);
  const server = startServer(root, baseUrl, port);
  let browser;
  try {
    await waitForServer(baseUrl);
    browser = await chromium.launch();
    const routes = {};
    for (const route of requested) {
      console.error(
        `observe: measuring ${route.id} (${route.path}) under ${profile}`,
      );
      routes[route.id] = await measureRoute(
        browser,
        contextOptions,
        baseUrl,
        route.path,
      );
    }
    process.stdout.write(
      `${JSON.stringify({ schema: 1, tree, target, profile, routes })}\n`,
    );
  } finally {
    if (browser !== undefined) await browser.close();
    await stopServer(server);
  }
};

const isMain =
  process.argv[1] !== undefined &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href;

if (isMain) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  });
}
