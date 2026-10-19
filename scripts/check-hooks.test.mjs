import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), "check-hooks.mjs");

const roots = [];

const QUERY_HOOK = 'import { useQuery } from "@tanstack/react-query";\n';

const writeCases = (cases) => {
  const root = mkdtempSync(join(tmpdir(), "check-hooks-"));

  roots.push(root);
  for (const [name, source] of Object.entries(cases)) {
    writeFileSync(join(root, name), source);
  }

  return root;
};

const run = (root) => {
  try {
    const stdout = execFileSync(process.execPath, [SCRIPT, root], {
      stdio: "pipe",
      encoding: "utf8",
    });

    return { status: 0, output: stdout };
  } catch (error) {
    return {
      status: error.status,
      output: `${error.stdout ?? ""}${error.stderr ?? ""}`,
    };
  }
};

after(() => {
  for (const root of roots) {
    rmSync(root, { recursive: true, force: true });
  }
});

describe("check-hooks", () => {
  it("accepts a React Query hook with a test beside it", () => {
    const root = writeCases({
      "use-sources.ts": QUERY_HOOK,
      "use-sources.test.tsx": "",
    });

    assert.equal(run(root).status, 0);
  });

  it("rejects a React Query hook with no colocated test", () => {
    const root = writeCases({ "use-sources.ts": QUERY_HOOK });

    const result = run(root);

    assert.equal(result.status, 1);
    assert.match(result.output, /use-sources\.ts is a React Query hook/);
    assert.match(result.output, /§7\.3\.3/);
  });

  it("accepts a test written as .test.ts", () => {
    const root = writeCases({
      "use-health.ts": QUERY_HOOK,
      "use-health.test.ts": "",
    });

    assert.equal(run(root).status, 0);
  });

  it("ignores a hook that does not import TanStack Query", () => {
    const root = writeCases({
      "use-mobile.ts": "export const useIsMobile = () => false;\n",
    });

    const result = run(root);

    assert.equal(result.status, 0);
    assert.match(result.output, /checked 0 React Query hook/);
  });

  it("ignores a test file that is not itself a hook module", () => {
    const root = writeCases({ "use-sources.test.tsx": "" });

    assert.equal(run(root).status, 0);
  });

  it("does not count a differently named test as colocated", () => {
    const root = writeCases({
      "use-sources.ts": QUERY_HOOK,
      "sources.test.tsx": "",
    });

    assert.equal(run(root).status, 1);
  });
});
