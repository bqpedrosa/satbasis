import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const SCRIPT = join(
  dirname(fileURLToPath(import.meta.url)),
  "check-response-envelope.mjs",
);

const roots = [];

const writeCases = (cases) => {
  const root = mkdtempSync(join(tmpdir(), "check-response-envelope-"));

  roots.push(root);
  for (const [name, source] of Object.entries(cases)) {
    const file = join(root, name);

    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, source);
  }

  return root;
};

// The check reads the tree under its working directory, which is what `pnpm
// lint` gives it and what each case here is: a tree of its own.
const run = (root) => {
  try {
    const stdout = execFileSync(process.execPath, [SCRIPT], {
      cwd: root,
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

const ENVELOPE = `export type ApiResponseSuccess<T> = {
  success: true;
  data: T;
};

export type ApiResponseError = {
  success: false;
  error: { code: string; message: string };
};

export type ApiResponse<T> = ApiResponseSuccess<T> | ApiResponseError;

export const apiResponseSuccess = <T>(data: T): ApiResponseSuccess<T> => ({
  success: true,
  data,
});

export const apiResponseError = (code: string): ApiResponseError => ({
  success: false,
  error: { code, message: code },
});
`;

after(() => {
  for (const root of roots) {
    rmSync(root, { recursive: true, force: true });
  }
});

describe("check-response-envelope", () => {
  it("accepts a tree that declares no envelope of its own", () => {
    const root = writeCases({
      "apps/web/src/table.ts": "export const table = 1;\n",
      "packages/core/src/index.ts": "export const core = 2;\n",
    });

    assert.equal(run(root).status, 0);
  });

  it("accepts the envelope where §4.7 keeps it", () => {
    const root = writeCases({ "apps/api/src/lib/api-response.ts": ENVELOPE });

    const result = run(root);

    assert.equal(result.status, 0);
    assert.match(result.output, /checked 1 file\(s\), no second envelope/);
  });

  it("accepts an import and a re-export of the envelope", () => {
    const root = writeCases({
      "apps/api/src/lib/api-response.ts": ENVELOPE,
      "apps/api/src/lib/index.ts":
        'export {\n  type ApiResponse,\n  type ApiResponseError,\n  apiResponseError,\n  apiResponseSuccess,\n} from "./api-response";\n',
      "apps/api/src/index.ts":
        'export type {\n  ApiResponse,\n  ApiResponseError,\n  ApiResponseSuccess,\n} from "./lib";\n',
      "apps/web/src/client.ts":
        'import type { ApiResponse } from "@satbasis/api";\n\nexport const read = (response: ApiResponse<number>) => response;\n',
    });

    assert.equal(run(root).status, 0);
  });

  it("rejects a second envelope type under the web app", () => {
    const root = writeCases({
      "apps/web/src/payload.ts":
        "export type ApiResponsePayload = {\n  success: true;\n};\n",
    });

    const result = run(root);

    assert.equal(result.status, 1);
    assert.match(result.output, /apps\/web\/src\/payload\.ts declares/);
    assert.match(result.output, /ApiResponsePayload/);
    assert.match(result.output, /§4\.7/);
  });

  it("rejects a second ApiResponse interface in a package", () => {
    const root = writeCases({
      "packages/core/src/contract/index.ts":
        "export interface ApiResponse<T> {\n  data: T;\n}\n",
    });

    const result = run(root);

    assert.equal(result.status, 1);
    assert.match(result.output, /ApiResponse\b/);
  });

  it("rejects a second success helper declared as a const", () => {
    const root = writeCases({
      "apps/web/src/api.ts":
        "export const apiResponseSuccess = <T,>(data: T) => ({\n  success: true,\n  data,\n});\n",
    });

    const result = run(root);

    assert.equal(result.status, 1);
    assert.match(result.output, /apiResponseSuccess/);
  });

  it("rejects a second error helper declared as a function", () => {
    const root = writeCases({
      "apps/api/src/lib/envelope-again.ts":
        "export function apiResponseError(code: string) {\n  return { success: false, error: { code } };\n}\n",
    });

    const result = run(root);

    assert.equal(result.status, 1);
    assert.match(result.output, /apps\/api\/src\/lib\/envelope-again\.ts/);
  });

  it("ignores a declaration outside the workspace source roots", () => {
    const root = writeCases({
      "apps/web/e2e/payload.ts": "export type ApiResponsePayload = true;\n",
      "packages/core/test/envelope.ts":
        "export const apiResponseSuccess = () => ({});\n",
    });

    assert.equal(run(root).status, 0);
  });
});
