// Pure helpers for scripts/observe.mjs, kept apart so the shapes that do
// not need a browser (inventory parsing, byte and font sums, the build
// stamp) are testable beside the module (observe.test.mjs).

export const round6 = (value) => Math.round(value * 1_000_000) / 1_000_000;

/** The route id -> URL path map an inventory file carries, read without a TOML dependency: only the `[routes.<id>]` tables and their `path` key are the harness's concern, and the engine has already parsed the whole file strictly before invoking it. */
export const parseInventoryRoutes = (source) => {
  const routes = new Map();
  let current = null;
  for (const line of source.split(/\r?\n/)) {
    const section = line.match(
      /^\s*\[routes\.([A-Za-z0-9][A-Za-z0-9_-]*)\]\s*(?:#.*)?$/,
    );
    if (section !== null) {
      current = section[1];
      routes.set(current, {});
      continue;
    }
    if (/^\s*\[/.test(line)) {
      current = null;
      continue;
    }
    if (current !== null) {
      const path = line.match(/^\s*path\s*=\s*"([^"]*)"/);
      if (path !== null) routes.get(current).path = path[1];
    }
  }
  return routes;
};

/** The Playwright context options one named profile maps to: the viewport, touch and UA facts a device descriptor carries, nothing else. */
export const contextOptionsFor = (profile, devices) => {
  const descriptor =
    profile === "desktop"
      ? devices["Desktop Chrome"]
      : profile === "mobile"
        ? devices["Pixel 7"]
        : undefined;
  if (descriptor === undefined) {
    throw new Error(
      `observe: unknown browser profile "${profile}" (known: desktop, mobile)`,
    );
  }
  return {
    viewport: descriptor.viewport,
    userAgent: descriptor.userAgent,
    isMobile: descriptor.isMobile ?? false,
    hasTouch: descriptor.hasTouch ?? false,
    deviceScaleFactor: descriptor.deviceScaleFactor,
  };
};

/** Total transfer bytes of one measured load: the navigation entry plus every resource entry, preferring transferSize and falling back to the encoded body size a service-worker-served entry reports instead. */
export const totalBytes = (navigation, resources) => {
  const sizeOf = (entry) => entry.transferSize || entry.encodedBodySize || 0;
  const navigationBytes = navigation === null ? 0 : sizeOf(navigation);
  return resources.reduce((sum, entry) => sum + sizeOf(entry), navigationBytes);
};

/** Font bytes per family: each `@font-face` rule's file is matched against the resource entries by file name (rules spell URLs relative to their stylesheet, entries absolute ones), families sharing a rule name sum together, a `local()`-only rule transfers nothing and is skipped, and a loaded family no rule matched is kept at zero bytes rather than dropped — it loaded, the instrument just cannot price it. */
export const groupFontBytes = (fontRules, resources, loadedFamilies) => {
  const bytesByUrl = new Map(
    resources.map((entry) => [
      entry.name,
      entry.transferSize || entry.encodedBodySize || 0,
    ]),
  );
  const bytesFor = (src) => {
    if (src === "") return 0;
    const file = src.split(/[?#]/)[0].split("/").pop() ?? src;
    let total = 0;
    for (const [name, bytes] of bytesByUrl) {
      if (name === src || name.endsWith(src) || name.endsWith(`/${file}`)) {
        total += bytes;
      }
    }
    return total;
  };
  const byFamily = new Map();
  for (const rule of fontRules) {
    if (rule.family === "" || rule.src === "") continue;
    byFamily.set(
      rule.family,
      (byFamily.get(rule.family) ?? 0) + bytesFor(rule.src),
    );
  }
  for (const family of loadedFamilies) {
    if (!byFamily.has(family)) byFamily.set(family, 0);
  }
  return [...byFamily.entries()]
    .map(([family, bytes]) => ({ family, bytes }))
    .sort((a, b) => a.family.localeCompare(b.family));
};

/** The enumerated descriptors a tab pass left unreachable, in enumeration order — one never landed on, one landed on without a visible indication — followed by the focus-time descriptors of landings that carried no enumeration index and showed no indication, in landing order. No deduplication: distinct elements coinciding in every field still yield one entry each. `visited` maps an enumeration index to whether any landing on it was indicated. */
export const unreachableDescriptors = (enumerated, visited, unindexed) => [
  ...enumerated.flatMap((descriptor, index) =>
    !visited.has(index) || visited.get(index) === false ? [descriptor] : [],
  ),
  ...unindexed,
];

/** The identity a Tab landing carries for wrap detection: its enumeration index, or null when the landing has none. A composite native control (a date input's segments) lands on the same index on consecutive Tabs, so identity alone never declares a wrap. */
export const tabLandingKey = (active) =>
  active.idx === null || active.idx === undefined ? null : `idx:${active.idx}`;

/** Whether a landing ends the Tab pass by wrapping back to an element already landed on earlier in the pass: a non-null key, different from the immediately previous landing's key, that the pass has already seen. Consecutive repeats of one key — the segments of one native date input — are one control being operated, not a wrap. */
export const tabPassHasWrapped = (seenKeys, previousKey, key) =>
  key !== null && key !== previousKey && seenKeys.has(key);

/** One unreachable element as a single stderr line: its tag, text content and aria-label, whitespace runs collapsed so the entry is exactly one line however the source text ran, and a field the element does not carry rendered empty rather than invented from another attribute. */
export const formatUnreachableDescriptor = (descriptor) => {
  const collapse = (value) =>
    String(value ?? "")
      .replace(/\s+/g, " ")
      .trim();
  const tag = collapse(descriptor.tag);
  const text = collapse(descriptor.text);
  const ariaLabel = collapse(descriptor.ariaLabel);
  return `${tag} text="${text}" aria-label="${ariaLabel}"`;
};

/** Whether the stamp a previous invocation left beside its build still describes this one: same mock API origin, and no source file newer than the build the stamp was written for. */
export const buildStampIsFresh = (stamp, apiUrl, newestSourceMtime) =>
  stamp !== null &&
  stamp !== undefined &&
  stamp.apiUrl === apiUrl &&
  stamp.mocking === "enabled" &&
  newestSourceMtime <= (stamp.sourceMtime ?? -1);
