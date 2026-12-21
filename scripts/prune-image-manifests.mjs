#!/usr/bin/env node
/**
 * Produces the dependency-manifest view the image build uses: the root
 * `package.json` and `pnpm-lock.yaml` with private dev-only git dependencies
 * removed, so `pnpm install --frozen-lockfile --filter …` in the Docker deps
 * stage fetches no private repository and needs no credential. The working
 * tree's tracked manifests are left alone when this runs inside the build
 * stage's copy (docs/design/adr/0126).
 *
 * The CLI takes the directory holding `package.json` and `pnpm-lock.yaml` and
 * rewrites both there; it prints nothing on success.
 */

import { readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const PRIVATE_DEPENDENCIES = ["@dark-factory/observe"];

const DEPENDENCY_MAPS = [
  "dependencies",
  "devDependencies",
  "optionalDependencies",
  "peerDependencies",
];

/** Remove the private dev-only packages from a root package manifest. A
 * private package in a non-dev dependency map is refused rather than silently
 * removed: the image would need it at runtime. */
export const prunePackageJson = (
  source,
  privateDependencies = PRIVATE_DEPENDENCIES,
) => {
  const manifest = JSON.parse(source);

  for (const name of privateDependencies) {
    for (const map of DEPENDENCY_MAPS) {
      const dependencies = manifest[map];

      if (
        dependencies === undefined ||
        dependencies === null ||
        !Object.hasOwn(dependencies, name)
      ) {
        continue;
      }

      if (map !== "devDependencies") {
        throw new Error(
          `${name} is a ${map} dependency, not dev-only; refusing to prune it`,
        );
      }

      delete dependencies[name];
    }
  }

  return `${JSON.stringify(manifest, null, 2)}\n`;
};

const indentOf = (line) => line.length - line.trimStart().length;

const keyOf = (line, indent) => {
  if (line.trim() === "" || indentOf(line) !== indent) {
    return null;
  }

  const rest = line.slice(indent);

  if (rest.startsWith("'")) {
    const end = rest.indexOf("':", 1);
    return end === -1 ? null : rest.slice(1, end);
  }

  const match = /^([^#'"\s][^:]*?):(?:\s|$)/.exec(rest);
  return match?.[1] ?? null;
};

const endOfBlock = (lines, start, indent) => {
  let end = start + 1;

  while (end < lines.length) {
    const line = lines[end];

    if (line.trim() === "") {
      end += 1;
      continue;
    }

    if (indentOf(line) <= indent) {
      break;
    }

    end += 1;
  }

  return end;
};

const matchesPackageEntry = (key, privateDependencies) =>
  privateDependencies.some(
    (name) => key === name || key.startsWith(`${name}@`),
  );

const escapeExpression = (value) =>
  value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const referencesDependency = (text, name) =>
  new RegExp(`${escapeExpression(name)}(?![\\w-])`).test(text);

/** Remove the private dev-only packages from the lockfile's importers, packages
 * and snapshots, leaving every other byte of its structure in place. A failed
 * removal is refused rather than handed to pnpm, which would try to fetch what
 * remains. */
export const pruneLockfile = (
  source,
  privateDependencies = PRIVATE_DEPENDENCIES,
) => {
  const lines = source.split("\n");
  const out = [];
  let topSection = null;
  let importerMap = null;
  let index = 0;

  while (index < lines.length) {
    const line = lines[index];

    if (line.trim() === "") {
      importerMap = null;
      out.push(line);
      index += 1;
      continue;
    }

    const indent = indentOf(line);

    if (indent === 0) {
      const section = /^([A-Za-z][\w-]*):\s*$/.exec(line);
      topSection = section?.[1] ?? null;
      importerMap = null;
      out.push(line);
      index += 1;
      continue;
    }

    if (topSection === "importers") {
      if (indent === 2) {
        importerMap = null;
      } else if (indent === 4) {
        const map = keyOf(line, 4);
        importerMap = DEPENDENCY_MAPS.includes(map) ? map : null;
      } else if (indent === 6 && importerMap !== null) {
        const name = keyOf(line, 6);

        if (name !== null && privateDependencies.includes(name)) {
          if (importerMap !== "devDependencies") {
            throw new Error(
              `${name} is an ${importerMap} dependency, not dev-only; refusing to prune it`,
            );
          }

          index = endOfBlock(lines, index, 6);
          continue;
        }
      }
    } else if (
      (topSection === "packages" || topSection === "snapshots") &&
      indent === 2
    ) {
      const key = keyOf(line, 2);

      if (key !== null && matchesPackageEntry(key, privateDependencies)) {
        index = endOfBlock(lines, index, 2);
        continue;
      }
    }

    out.push(line);
    index += 1;
  }

  const result = out.join("\n");
  const withNewline = result.endsWith("\n") ? result : `${result}\n`;

  for (const name of privateDependencies) {
    if (referencesDependency(withNewline, name)) {
      throw new Error(`pruned lockfile still references ${name}`);
    }
  }

  return withNewline;
};

const main = () => {
  const root = resolve(process.argv[2] ?? ".");
  const manifestPath = join(root, "package.json");
  const lockfilePath = join(root, "pnpm-lock.yaml");

  const manifest = prunePackageJson(readFileSync(manifestPath, "utf8"));
  const lockfile = pruneLockfile(readFileSync(lockfilePath, "utf8"));

  writeFileSync(manifestPath, manifest);
  writeFileSync(lockfilePath, lockfile);
};

const invoked =
  process.argv[1] !== undefined &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (invoked) {
  main();
}
