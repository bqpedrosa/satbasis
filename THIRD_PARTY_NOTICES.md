# Third-Party Notices

This document records the third-party software in the production dependency closure of the `apps/api`, `apps/web` and `packages/core` workspaces, together with the notice and attribution obligations those components carry. Each package name and version listed below matches the installed dependency tree and `pnpm-lock.yaml`. Dev-only dependencies are not included unless a production package pulls them in.

## Bundled image component: sharp and libvips

`sharp` `0.35.5` is licensed under Apache-2.0. Its platform-specific binary packages are Apache-2.0, and its prebuilt libvips packages are licensed under LGPL-3.0-or-later:

- `@img/sharp-darwin-arm64@0.35.5`
- `@img/sharp-darwin-x64@0.35.5`
- `@img/sharp-freebsd-wasm32@0.35.5`
- `@img/sharp-linux-arm@0.35.5`
- `@img/sharp-linux-arm64@0.35.5`
- `@img/sharp-linux-ppc64@0.35.5`
- `@img/sharp-linux-riscv64@0.35.5`
- `@img/sharp-linux-s390x@0.35.5`
- `@img/sharp-linux-x64@0.35.5`
- `@img/sharp-linuxmusl-arm64@0.35.5`
- `@img/sharp-linuxmusl-x64@0.35.5`
- `@img/sharp-wasm32@0.35.5`
- `@img/sharp-webcontainers-wasm32@0.35.5`
- `@img/sharp-win32-arm64@0.35.5`
- `@img/sharp-win32-ia32@0.35.5`
- `@img/sharp-win32-x64@0.35.5`
- `sharp@0.35.5`

- `@img/sharp-libvips-darwin-arm64@1.3.4`
- `@img/sharp-libvips-darwin-x64@1.3.4`
- `@img/sharp-libvips-linux-arm@1.3.4`
- `@img/sharp-libvips-linux-arm64@1.3.4`
- `@img/sharp-libvips-linux-ppc64@1.3.4`
- `@img/sharp-libvips-linux-riscv64@1.3.4`
- `@img/sharp-libvips-linux-s390x@1.3.4`
- `@img/sharp-libvips-linux-x64@1.3.4`
- `@img/sharp-libvips-linuxmusl-arm64@1.3.4`
- `@img/sharp-libvips-linuxmusl-x64@1.3.4`

The `@img/sharp-libvips-*` `1.3.4` packages bundle libvips and the following third-party libraries: aom (BSD 2-Clause and Alliance for Open Media Patent License 1.0), cairo (Mozilla Public License 1.1), cgif (MIT), expat (MIT), fontconfig (BSD-like), freetype (BSD-like), fribidi (LGPLv3), glib (LGPLv3), harfbuzz (MIT), highway (BSD 3-Clause), lcms (MIT), libarchive (BSD 2-Clause), libexif (LGPLv3), libffi (MIT), libheif (LGPLv3), libimagequant (BSD 2-Clause), libnsgif (MIT), libpng (libpng License), librsvg (LGPLv3), libtiff (BSD-like), libultrahdr (MIT), libvips (LGPLv3), libwebp (New BSD License), libxml2 (MIT), mozjpeg (zlib, IJG and BSD 3-Clause), pango (LGPLv3), pixman (MIT), proxy-libintl (LGPLv3) and zlib-ng (zlib License). Use of libraries under LGPLv3 is via the "any later version" clause of the LGPLv2 or LGPLv2.1. These packages are used unmodified; their source and license information is published in their package metadata and upstream repositories.

## NOTICE-bearing runtime packages

### dexie 4.4.7 (Apache-2.0)

```text
Dexie.js

Copyright (c) 2014-2017 David Fahlander

Licensed under the Apache License, Version 2.0 (the "License");
you may not use this file except in compliance with the License.
You may obtain a copy of the License at

    http://www.apache.org/licenses/LICENSE-2.0

Unless required by applicable law or agreed to in writing, software
distributed under the License is distributed on an "AS IS" BASIS,
WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
See the License for the specific language governing permissions and
limitations under the License.
```

### es-toolkit 1.54.0 (MIT)

```text
es-toolkit

Parts of the test suite and compatibility layer in es-toolkit/compat are
derived from Lodash (https://github.com/lodash/lodash).

Lodash copyright notice and MIT permission notice:

Copyright OpenJS Foundation and other contributors <https://openjsf.org/>

Based on Underscore.js, copyright Jeremy Ashkenas,
DocumentCloud and Investigative Reporters & Editors <http://underscorejs.org/>

This software consists of voluntary contributions made by many
individuals. For exact contribution history, see the revision history
available at https://github.com/lodash/lodash

The following license applies to all parts of this software except as
documented below:

====

Permission is hereby granted, free of charge, to any person obtaining
a copy of this software and associated documentation files (the
"Software"), to deal in the Software without restriction, including
without limitation the rights to use, copy, modify, merge, publish,
distribute, sublicense, and/or sell copies of the Software, and to
permit persons to whom the Software is furnished to do so, subject to
the following conditions:

The above copyright notice and this permission notice shall be
included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND,
EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF
MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND
NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE
LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION
OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION
WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
```

## Runtime packages imposing notice or attribution obligations

### Apache-2.0 packages

| Package | Version | License |
| --- | --- | --- |
| `@img/sharp-darwin-arm64` | 0.35.5 | Apache-2.0 |
| `@img/sharp-darwin-x64` | 0.35.5 | Apache-2.0 |
| `@img/sharp-freebsd-wasm32` | 0.35.5 | Apache-2.0 |
| `@img/sharp-linux-arm` | 0.35.5 | Apache-2.0 |
| `@img/sharp-linux-arm64` | 0.35.5 | Apache-2.0 |
| `@img/sharp-linux-ppc64` | 0.35.5 | Apache-2.0 |
| `@img/sharp-linux-riscv64` | 0.35.5 | Apache-2.0 |
| `@img/sharp-linux-s390x` | 0.35.5 | Apache-2.0 |
| `@img/sharp-linux-x64` | 0.35.5 | Apache-2.0 |
| `@img/sharp-linuxmusl-arm64` | 0.35.5 | Apache-2.0 |
| `@img/sharp-linuxmusl-x64` | 0.35.5 | Apache-2.0 |
| `@img/sharp-wasm32` | 0.35.5 | Apache-2.0 |
| `@img/sharp-webcontainers-wasm32` | 0.35.5 | Apache-2.0 |
| `@img/sharp-win32-arm64` | 0.35.5 | Apache-2.0 |
| `@img/sharp-win32-ia32` | 0.35.5 | Apache-2.0 |
| `@img/sharp-win32-x64` | 0.35.5 | Apache-2.0 |
| `@swc/core` | 1.16.2 | Apache-2.0 |
| `@swc/counter` | 0.1.3 | Apache-2.0 |
| `@swc/helpers` | 0.5.24 | Apache-2.0 |
| `@swc/types` | 0.1.28 | Apache-2.0 |
| `baseline-browser-mapping` | 2.11.34 | Apache-2.0 |
| `class-variance-authority` | 0.7.1 | Apache-2.0 |
| `detect-libc` | 2.1.2 | Apache-2.0 |
| `dexie` | 4.4.7 | Apache-2.0 |
| `sharp` | 0.35.5 | Apache-2.0 |

Each Apache-2.0 package is distributed under the Apache License, Version 2.0 (https://www.apache.org/licenses/LICENSE-2.0); the license text ships in each package's `LICENSE` file.

### Apache-2.0 AND MIT packages

| Package | Version | License |
| --- | --- | --- |
| `@swc/core-darwin-arm64` | 1.16.2 | Apache-2.0 AND MIT |
| `@swc/core-darwin-x64` | 1.16.2 | Apache-2.0 AND MIT |
| `@swc/core-linux-arm-gnueabihf` | 1.16.2 | Apache-2.0 AND MIT |
| `@swc/core-linux-arm64-gnu` | 1.16.2 | Apache-2.0 AND MIT |
| `@swc/core-linux-arm64-musl` | 1.16.2 | Apache-2.0 AND MIT |
| `@swc/core-linux-ppc64-gnu` | 1.16.2 | Apache-2.0 AND MIT |
| `@swc/core-linux-s390x-gnu` | 1.16.2 | Apache-2.0 AND MIT |
| `@swc/core-linux-x64-gnu` | 1.16.2 | Apache-2.0 AND MIT |
| `@swc/core-linux-x64-musl` | 1.16.2 | Apache-2.0 AND MIT |
| `@swc/core-win32-arm64-msvc` | 1.16.2 | Apache-2.0 AND MIT |
| `@swc/core-win32-ia32-msvc` | 1.16.2 | Apache-2.0 AND MIT |
| `@swc/core-win32-x64-msvc` | 1.16.2 | Apache-2.0 AND MIT |

### LGPL-3.0-or-later packages

| Package | Version | License |
| --- | --- | --- |
| `@img/sharp-libvips-darwin-arm64` | 1.3.4 | LGPL-3.0-or-later |
| `@img/sharp-libvips-darwin-x64` | 1.3.4 | LGPL-3.0-or-later |
| `@img/sharp-libvips-linux-arm` | 1.3.4 | LGPL-3.0-or-later |
| `@img/sharp-libvips-linux-arm64` | 1.3.4 | LGPL-3.0-or-later |
| `@img/sharp-libvips-linux-ppc64` | 1.3.4 | LGPL-3.0-or-later |
| `@img/sharp-libvips-linux-riscv64` | 1.3.4 | LGPL-3.0-or-later |
| `@img/sharp-libvips-linux-s390x` | 1.3.4 | LGPL-3.0-or-later |
| `@img/sharp-libvips-linux-x64` | 1.3.4 | LGPL-3.0-or-later |
| `@img/sharp-libvips-linuxmusl-arm64` | 1.3.4 | LGPL-3.0-or-later |
| `@img/sharp-libvips-linuxmusl-x64` | 1.3.4 | LGPL-3.0-or-later |

### CC-BY-4.0 packages

| Package | Version | License |
| --- | --- | --- |
| `caniuse-lite` | 1.0.30001820 | CC-BY-4.0 |

`caniuse-lite` `1.0.30001820` is Copyright Ben Briggs and contributors and is licensed under Creative Commons Attribution 4.0 International (https://creativecommons.org/licenses/by/4.0/). Its data is part of the Can I Use project (https://caniuse.com).

### MIT AND ISC AND BSD-3-Clause packages

| Package | Version | License |
| --- | --- | --- |
| `victory-vendor` | 38.1.1 | MIT AND ISC AND BSD-3-Clause |

`victory-vendor` `38.1.1` is Copyright Nearform and contributors and bundles transpiled copies of d3-array, d3-color, d3-format, d3-interpolate, d3-path, d3-scale, d3-shape, d3-time, d3-time-format, d3-timer and internmap (ISC, Copyright Mike Bostock), d3-ease (BSD-3-Clause, Copyright Mike Bostock and Robert Penner) and d3-voronoi (BSD-3-Clause and MIT, Copyright Mike Bostock and Raymond Hill). The full notices for those bundled libraries ship in the package's `LICENSE.txt`.

### BSD-3-Clause packages

| Package | Version | License |
| --- | --- | --- |
| `d3-ease` | 3.0.1 | BSD-3-Clause |
| `intl-messageformat` | 11.2.15 | BSD-3-Clause |
| `source-map-js` | 1.2.2 | BSD-3-Clause |

Copyright notices: d3-ease is Copyright 2010-2021 Mike Bostock and Copyright 2001 Robert Penner; intl-messageformat is Copyright (c) 2023 Oath Inc.; source-map-js is Copyright (c) 2009-2011 Mozilla Foundation and contributors.

### ISC packages

| Package | Version | License |
| --- | --- | --- |
| `d3-array` | 3.2.4 | ISC |
| `d3-color` | 3.1.0 | ISC |
| `d3-format` | 3.1.2 | ISC |
| `d3-interpolate` | 3.0.1 | ISC |
| `d3-path` | 3.1.0 | ISC |
| `d3-scale` | 4.0.2 | ISC |
| `d3-shape` | 3.2.0 | ISC |
| `d3-time` | 3.1.0 | ISC |
| `d3-time-format` | 4.1.0 | ISC |
| `d3-timer` | 3.0.1 | ISC |
| `electron-to-chromium` | 1.5.472 | ISC |
| `internmap` | 2.0.3 | ISC |
| `lru-cache` | 5.1.1 | ISC |
| `lucide-react` | 1.88.0 | ISC |
| `picocolors` | 1.1.1 | ISC |
| `semver` | 6.3.2 | ISC |
| `semver` | 7.8.6 | ISC |
| `split2` | 4.2.0 | ISC |
| `yallist` | 3.1.1 | ISC |

Copyright notices: d3-array, d3-color, d3-format, d3-interpolate, d3-path, d3-scale, d3-shape, d3-time, d3-time-format, d3-timer and internmap are Copyright Mike Bostock; electron-to-chromium is Copyright 2018 Kilian Valkhof; lru-cache, semver and yallist are Copyright Isaac Z. Schlueter and Contributors; lucide-react is Copyright 2026 Lucide Icons and Contributors; picocolors is Copyright 2021-2024 Oleksii Raspopov, Kostiantyn Denysov and Anton Verinov; split2 is Copyright 2014-2018 Matteo Collina.

### 0BSD packages

| Package | Version | License |
| --- | --- | --- |
| `tslib` | 2.8.1 | 0BSD |

## Other runtime dependencies

The remaining runtime dependencies are MIT-licensed, including the platform-specific optional packages for `@next/safe-image-optimization-*` `0.0.5`, `@next/swc-*` `16.5.0` and `@parcel/watcher-*` `2.6.0`, and `@emnapi/runtime` `1.11.3` and `@img/colour` `1.1.0`; `@swc/core-*` `1.16.2` platform packages are Apache-2.0 AND MIT. All MIT packages ship their copyright and permission notice in their package `LICENSE` file.

### MIT packages

| Package | Version | License |
| --- | --- | --- |
| `@babel/code-frame` | 7.29.7 | MIT |
| `@babel/compat-data` | 7.29.7 | MIT |
| `@babel/core` | 7.29.7 | MIT |
| `@babel/generator` | 7.29.8 | MIT |
| `@babel/helper-compilation-targets` | 7.29.7 | MIT |
| `@babel/helper-globals` | 7.29.7 | MIT |
| `@babel/helper-module-imports` | 7.29.7 | MIT |
| `@babel/helper-module-transforms` | 7.29.7 | MIT |
| `@babel/helper-string-parser` | 7.29.7 | MIT |
| `@babel/helper-validator-identifier` | 7.29.7 | MIT |
| `@babel/helper-validator-option` | 7.29.7 | MIT |
| `@babel/helpers` | 7.29.7 | MIT |
| `@babel/parser` | 7.29.9 | MIT |
| `@babel/runtime` | 7.29.7 | MIT |
| `@babel/template` | 7.29.7 | MIT |
| `@babel/traverse` | 7.29.8 | MIT |
| `@babel/types` | 7.29.8 | MIT |
| `@base-ui/react` | 1.9.0 | MIT |
| `@base-ui/utils` | 0.5.0 | MIT |
| `@eloqnt/config` | 0.1.2 | MIT |
| `@eloqnt/extractor` | 0.1.0 | MIT |
| `@eloqnt/format-json` | 0.1.2 | MIT |
| `@eloqnt/format-po` | 0.1.2 | MIT |
| `@eloqnt/messages` | 0.1.0 | MIT |
| `@emnapi/runtime` | 1.11.3 | MIT |
| `@floating-ui/core` | 1.8.0 | MIT |
| `@floating-ui/dom` | 1.8.0 | MIT |
| `@floating-ui/react-dom` | 2.1.9 | MIT |
| `@floating-ui/utils` | 0.2.12 | MIT |
| `@formatjs/fast-memoize` | 3.1.7 | MIT |
| `@formatjs/fast-memoize` | 3.1.8 | MIT |
| `@formatjs/icu-messageformat-parser` | 3.5.18 | MIT |
| `@formatjs/icu-messageformat-parser` | 3.5.20 | MIT |
| `@formatjs/icu-skeleton-parser` | 2.1.11 | MIT |
| `@formatjs/icu-skeleton-parser` | 2.1.12 | MIT |
| `@formatjs/intl-localematcher` | 0.10.3 | MIT |
| `@hono/node-server` | 2.1.11 | MIT |
| `@hono/zod-validator` | 0.9.1 | MIT |
| `@img/colour` | 1.1.0 | MIT |
| `@jridgewell/gen-mapping` | 0.3.13 | MIT |
| `@jridgewell/remapping` | 2.3.5 | MIT |
| `@jridgewell/resolve-uri` | 3.1.2 | MIT |
| `@jridgewell/sourcemap-codec` | 1.6.0 | MIT |
| `@jridgewell/trace-mapping` | 0.3.31 | MIT |
| `@next/env` | 16.5.0 | MIT |
| `@next/safe-image-optimization` | 0.0.5 | MIT |
| `@next/safe-image-optimization-darwin-arm64` | 0.0.5 | MIT |
| `@next/safe-image-optimization-darwin-x64` | 0.0.5 | MIT |
| `@next/safe-image-optimization-freebsd-wasm` | 0.0.5 | MIT |
| `@next/safe-image-optimization-linux-arm64-gnu` | 0.0.5 | MIT |
| `@next/safe-image-optimization-linux-arm64-musl` | 0.0.5 | MIT |
| `@next/safe-image-optimization-linux-riscv64-gnu` | 0.0.5 | MIT |
| `@next/safe-image-optimization-linux-x64-gnu` | 0.0.5 | MIT |
| `@next/safe-image-optimization-linux-x64-musl` | 0.0.5 | MIT |
| `@next/safe-image-optimization-webcontainers-wasm` | 0.0.5 | MIT |
| `@next/safe-image-optimization-win32-arm64-msvc` | 0.0.5 | MIT |
| `@next/safe-image-optimization-win32-x64-msvc` | 0.0.5 | MIT |
| `@next/swc-darwin-arm64` | 16.5.0 | MIT |
| `@next/swc-darwin-x64` | 16.5.0 | MIT |
| `@next/swc-linux-arm64-gnu` | 16.5.0 | MIT |
| `@next/swc-linux-arm64-musl` | 16.5.0 | MIT |
| `@next/swc-linux-x64-gnu` | 16.5.0 | MIT |
| `@next/swc-linux-x64-musl` | 16.5.0 | MIT |
| `@next/swc-win32-arm64-msvc` | 16.5.0 | MIT |
| `@next/swc-win32-x64-msvc` | 16.5.0 | MIT |
| `@noble/curves` | 2.4.0 | MIT |
| `@noble/hashes` | 2.4.0 | MIT |
| `@parcel/watcher` | 2.6.0 | MIT |
| `@parcel/watcher-android-arm64` | 2.6.0 | MIT |
| `@parcel/watcher-darwin-arm64` | 2.6.0 | MIT |
| `@parcel/watcher-darwin-x64` | 2.6.0 | MIT |
| `@parcel/watcher-freebsd-x64` | 2.6.0 | MIT |
| `@parcel/watcher-linux-arm-glibc` | 2.6.0 | MIT |
| `@parcel/watcher-linux-arm-musl` | 2.6.0 | MIT |
| `@parcel/watcher-linux-arm64-glibc` | 2.6.0 | MIT |
| `@parcel/watcher-linux-arm64-musl` | 2.6.0 | MIT |
| `@parcel/watcher-linux-x64-glibc` | 2.6.0 | MIT |
| `@parcel/watcher-linux-x64-musl` | 2.6.0 | MIT |
| `@parcel/watcher-win32-arm64` | 2.6.0 | MIT |
| `@parcel/watcher-win32-x64` | 2.6.0 | MIT |
| `@pinojs/redact` | 0.4.0 | MIT |
| `@reduxjs/toolkit` | 2.12.0 | MIT |
| `@schummar/icu-type-parser` | 1.21.5 | MIT |
| `@scure/base` | 2.4.0 | MIT |
| `@scure/bip32` | 2.4.0 | MIT |
| `@standard-schema/spec` | 1.1.0 | MIT |
| `@standard-schema/utils` | 0.3.0 | MIT |
| `@tanstack/query-core` | 5.108.5 | MIT |
| `@tanstack/react-query` | 5.108.5 | MIT |
| `@types/d3-array` | 3.2.2 | MIT |
| `@types/d3-color` | 3.1.3 | MIT |
| `@types/d3-ease` | 3.0.2 | MIT |
| `@types/d3-interpolate` | 3.0.4 | MIT |
| `@types/d3-path` | 3.1.1 | MIT |
| `@types/d3-scale` | 4.0.9 | MIT |
| `@types/d3-shape` | 3.2.0 | MIT |
| `@types/d3-time` | 3.0.4 | MIT |
| `@types/d3-timer` | 3.0.2 | MIT |
| `@types/use-sync-external-store` | 0.0.6 | MIT |
| `atomic-sleep` | 1.0.0 | MIT |
| `browserslist` | 4.29.5 | MIT |
| `client-only` | 0.0.1 | MIT |
| `clsx` | 2.1.1 | MIT |
| `cn` | 0.5.2 | MIT |
| `content-type` | 2.1.0 | MIT |
| `convert-source-map` | 2.0.0 | MIT |
| `debug` | 4.4.3 | MIT |
| `decimal.js-light` | 2.5.1 | MIT |
| `es-toolkit` | 1.54.0 | MIT |
| `escalade` | 3.2.0 | MIT |
| `eventemitter3` | 5.0.4 | MIT |
| `gensync` | 1.0.0-beta.2 | MIT |
| `has-flag` | 4.0.0 | MIT |
| `hono` | 4.13.28 | MIT |
| `icu-minify` | 4.15.3 | MIT |
| `immer` | 11.1.18 | MIT |
| `is-extglob` | 2.1.1 | MIT |
| `is-glob` | 4.0.3 | MIT |
| `js-tokens` | 4.0.0 | MIT |
| `jsesc` | 3.1.0 | MIT |
| `json5` | 2.2.3 | MIT |
| `ms` | 2.1.3 | MIT |
| `nanoid` | 3.3.19 | MIT |
| `negotiator` | 1.1.0 | MIT |
| `next` | 16.5.0 | MIT |
| `next-intl` | 4.16.3 | MIT |
| `next-intl-swc-plugin-extractor` | 4.15.1 | MIT |
| `node-addon-api` | 7.1.1 | MIT |
| `node-releases` | 2.0.63 | MIT |
| `on-exit-leak-free` | 2.1.2 | MIT |
| `papaparse` | 5.7.1 | MIT |
| `picomatch` | 4.0.7 | MIT |
| `pino` | 10.4.0 | MIT |
| `pino-abstract-transport` | 3.0.0 | MIT |
| `pino-std-serializers` | 7.1.0 | MIT |
| `po-parser` | 2.2.0 | MIT |
| `postcss` | 8.5.23 | MIT |
| `process-warning` | 5.1.0 | MIT |
| `quick-format-unescaped` | 4.0.4 | MIT |
| `react` | 19.3.1 | MIT |
| `react-dom` | 19.3.1 | MIT |
| `react-is` | 17.0.2 | MIT |
| `react-redux` | 9.3.0 | MIT |
| `real-require` | 1.0.0 | MIT |
| `recharts` | 3.11.3 | MIT |
| `redux` | 5.0.1 | MIT |
| `redux-thunk` | 3.1.0 | MIT |
| `reselect` | 5.2.0 | MIT |
| `reselect` | 5.3.0 | MIT |
| `safe-stable-stringify` | 2.5.0 | MIT |
| `scheduler` | 0.28.0 | MIT |
| `sonic-boom` | 4.2.1 | MIT |
| `styled-jsx` | 5.1.6 | MIT |
| `supports-color` | 7.2.0 | MIT |
| `thread-stream` | 4.2.0 | MIT |
| `tiny-invariant` | 1.3.3 | MIT |
| `update-browserslist-db` | 1.3.4 | MIT |
| `use-intl` | 4.15.1 | MIT |
| `use-sync-external-store` | 1.7.0 | MIT |
| `zod` | 4.6.7 | MIT |

## License texts

The full MIT, Apache-2.0, LGPL-3.0-or-later, BSD-3-Clause, ISC, CC-BY-4.0 and 0BSD license texts ship with the corresponding packages in the installed dependency tree; each package's metadata records its license identifier. Where a package ships a `NOTICE` file, that notice is reproduced above.
