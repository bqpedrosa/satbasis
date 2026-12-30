#!/usr/bin/env node
// I/O wrapper for `scripts/lib/playwright-failures.mjs`: reads the Playwright
// JSON report on stdin and the stderr file path in argv[2], writes the gate's
// transcript to stdout. Pinned by scripts/lib/playwright-failures.test.mjs;
// ADR-0022 and ADR-0024 own the shapes.

import { readFileSync } from "node:fs";
import { renderTranscript } from "./lib/playwright-failures.mjs";

const errPath = process.argv[2];
let stderrText = "";

if (errPath !== undefined) {
  try {
    stderrText = readFileSync(errPath, "utf8");
  } catch {
    stderrText = "";
  }
}

process.stdout.write(renderTranscript(readFileSync(0, "utf8"), stderrText));
