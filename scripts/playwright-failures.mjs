#!/usr/bin/env node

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
