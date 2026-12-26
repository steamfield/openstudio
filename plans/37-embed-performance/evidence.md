# What reaches an article

Measured 20 December 2026 on macOS arm64. OpenStudio `ae1453ff` pins OpenChart `10.0.0-rc.2` for core, engine and vanilla. OpenChart `74fb11aa` has no package source changes since the RC tag commit `8ad9b3b0`. The local core and engine dist trees and vanilla's main JS matched the installed modules. The simulation worker and some CSS source maps differed. The packaging experiment uses Studio's installed worker and dependencies in both arms.

## Reproduce the JavaScript comparison

From the Studio root, with a frozen install and an installed OpenChart checkout at the revision above, run

```sh
bun install --frozen-lockfile
OPENCHART="$HOME/Projects/OpenChart" node plans/37-embed-performance/measure.mjs
```

Omit `OPENCHART` for the installed-package rows alone. [measure.mjs](measure.mjs) uses Node 24.21.0 and Vite 8.4.4. [vanilla.mjs](vanilla.mjs) builds into temporary directories and removes them. No files are written to OpenChart. [Raw results](bundles.csv) use decimal bytes, gzip level 9 per response, then sum. A second run matched all 36 uncompressed sizes and initial chunk counts. Compressed totals differed by at most six bytes. Expect small changes in hashes and compression across paths and toolchains.

Each row starts at the module entry and, for Studio, the selected renderer. Follow static imports recursively and deduplicate filenames. Count the JS the iframe needs for initial draw. Exclude the 770-byte host loader, CSS, HTML, fonts, images and workers. The all-chunks column includes unused dynamic JS chunks, excludes emitted non-chunk assets and is **not** what readers download. The [network check](browser.csv) below confirms the distinction.

### The previous sprint worked

OpenChart's [bundle guide](https://github.com/tryopendata/openchart/blob/74fb11aa/docs/bundle-size.md) quotes 9.2.2. The [current check](https://github.com/tryopendata/openchart/blob/74fb11aa/scripts/check-tree-shaking.mjs) probes bare and named imports against built packages, detects forbidden declarations and checks source mappings for sequence dependencies. [The complete run](openchart-check.txt) passed. It calls 1,024 bytes a kB and uses esbuild with default gzip. Don't compare those figures directly against the following Vite rows.

| Named imports in a minimal Vite consumer | Chart KB | Table KB | Map KB |
| --- | ---: | ---: | ---: |
| One factory | 295.6 | 84.9 | 208.4 |
| Add validateSpec | 315.9 | 123.1 | 233.3 |
| Add migrateSpecV8 and migrateSpecV9 | 327.9 | 141.3 | 251.5 |
| Add validateSequence | 327.9 | 141.3 | 251.5 |
| Add prepareSequence | 335.3 | 250.4 | 356.7 |

The first row exposes one factory from the public Vanilla root. Each subsequent row retains the previous functions as well. These are bundle probes, never code to run in a reader. Generic validation adds 20–38 KB here. Earlier validation-only measurements overstate the recoverable amount because the factories already use some validators. The [generic validator](https://github.com/tryopendata/openchart/blob/74fb11aa/packages/engine/src/compiler/validate.ts) dispatches across families. The [specialized compilers](https://github.com/tryopendata/openchart/blob/74fb11aa/packages/engine/src/compile.ts) check their own inputs. A chart can still contain many different marks, so createChart retains the chart renderer registry.

### What distribution changes buy us

[Vanilla's tsup configuration](https://github.com/tryopendata/openchart/blob/74fb11aa/packages/vanilla/tsup.config.ts) builds ESM around a root and optional features. The three factories are named exports from a common package. Vite can drop unused functions for one consumer, yet modules needed by several dynamic branches can end up in shared chunks. A split in Studio's adapter files alone cannot ensure the underlying bytes split.

The control rebuild uses the original JS entries. The candidate adds only `src/mount.ts`, `src/table-mount.ts` and `src/map-mount.ts` as private build roots in that same tsup invocation. The export map, Studio imports, engine and core stay fixed. Both arms skip declaration generation and the CSS copy and use temporary aliases for Vanilla's public root and sequence entry. This is an experiment. A packed release must also pass the declaration and public API gates.

| JS path | Installed | Rebuilt control | Extra roots | Savings vs control | JS requests before / after |
| --- | ---: | ---: | ---: | ---: | ---: |
| Chart | 450.4 KB | 449.9 KB | 424.4 KB | 25.5 KB | 3 / 6 |
| Table | 472.5 KB | 472.0 KB | 349.6 KB | 122.4 KB | 4 / 4 |
| Map | 450.3 KB | 449.8 KB | 393.2 KB | 56.6 KB | 3 / 8 |
| All four frames together | 474.4 KB | 473.9 KB | 468.0 KB | 6.0 KB | 6 / 10 |

[Browser observations](browser.csv) come from serving each build in place of the iframe JS on a local asset origin, with a separate article origin, original hosted HTML, fonts, CSS and fallbacks. Count compressed bodies at the server, including preloads. A fresh Chromium 159 context loaded each example at 640 CSS px with reduced motion. The mixed page contained a line, a bar, a table and a world map using the same runtime. Final decoded screenshot pixels matched the installed build in all these comparisons. This covers first draw only. The experiment left the test host's original asset URLs in place, so it does not verify a new manifest hash, real CDN latency or cache invalidation. The split build also increased all emitted JS chunks by about 6.4 KB. More requests on chart and map need a latency check.

### Why Studio changes the upstream decision

| Studio graph, installed OpenChart | Chart KB | Table KB | Map KB |
| --- | ---: | ---: | ---: |
| Current runtime | 450.4 | 472.5 | 450.3 |
| Only one renderer reachable, controls still reachable | 345.3 | 256.8 | 362.8 |
| Only one renderer, no sequence controls branch | 337.7 | 147.5 | 257.5 |

[loadRenderer](../../packages/mount/src/load.ts) has dynamic imports for four adapters. [startEmbed](../../packages/embed/src/runtime.ts) also imports [controls](../../packages/embed/src/controls.ts), which calls [describeSequence](../../packages/core/src/sequence-description.ts). That reaches `prepareSequence` and chart compilation. The player chunk need never be requested for related code to sit in a shared module.

The `family` experiment substitutes a single dynamic renderer import at build time. `family-plain` also removes the optional controls branch from the build. Both keep the normal document reader, validation, migrations, mount and drawing code. They deliberately cannot handle arbitrary input or sequences. The latter matched the four individual browser screenshots. Neither is a production implementation. Separate builds duplicate modules across families. Just the three plain JS closures would add to 743 KB without reuse, against 474 KB for the current mixed page. A naive split would penalize mixed articles.

With the same single-family plain probe, the private Vanilla roots saved only **1.8 KB chart, 5.8 KB table and 0.08 KB map** against the rebuilt control. These savings overlap. Choose by measuring the final consumer and its mixed-page behavior. The two sets of headline savings cannot be added.

## Shared build after review

The 337.7 / 147.5 / 257.5 KB measurements above came from **separate builds**. Gemini Neon asked whether we could approach those figures while sharing modules across frames. In the shared build below, **none** of the eight configurations met the proposed individual targets of 350 / 165 / 275 KB. Every mixed union stayed below 500 KB. A second run reproduced all 40 uncompressed byte totals and chunk counts. Gzip varied by at most 13 bytes. Keep the existing reader for now.

| One Vite graph, gzip KB | Chart | Table | Map | Mixed JS union | Files in union |
| --- | ---: | ---: | ---: | ---: | ---: |
| Four entries on installed packages | 449.0 | 470.8 | 448.7 | 477.6 | 6 |
| Both packages rebuilt as controls | 449.0 | 470.7 | 448.7 | 477.6 | 6 |
| Extra Vanilla roots only | 423.8 | 348.7 | 392.4 | 471.4 | 9 |
| Extra Engine roots only | 449.3 | 471.0 | 449.0 | 477.9 | 6 |
| Both sets of extra roots | 424.1 | 349.1 | 392.7 | 471.7 | 9 |
| Vanilla roots with Engine source | 421.7 | 345.9 | 390.4 | 469.7 | 9 |
| Both packages from source | 440.4 | 363.4 | 408.1 | 488.9 | 29 |

Run the extra probe from the same checkout with the same prerequisites.

```sh
OPENCHART="$HOME/Projects/OpenChart" node plans/37-embed-performance/shared.mjs
```

[shared.mjs](shared.mjs) creates four entries in one Vite build. It specializes the runtime and mount modules per family in memory, using static adapter imports while retaining the normal document reader. The fourth entry keeps the player, ordinary chart adapter and lazy controls. The three ordinary entries omit playback controls. This changes loading order, duplicates some glue and assumes the correct entry was chosen. It is unsuitable for untrusted input as written. No timed playback is measured in these rows.

[Full results](shared.csv) include the remaining control with Engine source. Each initial closure traverses static imports and verifies its intended adapter is present. The mixed row counts the union of chart, table and map filenames once, assuming cache reuse. A bar uses the chart entry. The all row counts every emitted JS chunk including unused dynamic code. For example, the extra Vanilla roots total 505.1 KB across the build and 471.4 KB across the three initial closures. Distinguish this model from the actual cached article above.

The Engine arm adds private roots for `compile/chart`, `compile/layer`, `tables/compile-table` and `geo/compile-geo-map` beside its existing index and internal entries, leaving the public imports alone. They increased initial gzip by about 0.3 KB per family in both pairs. Do not ship that change. Source aliases test whether letting Vite see internal modules helps. Engine source saved only 2.9 KB on the table with the extra Vanilla entries. The build with both source aliases fragmented into 29 initial files. Source builds can change dependency resolution and transforms. They are diagnostic, not release artifacts. The measurements do not establish a single Engine file as the cause.

[Chromium cross-check](shared-browser.csv) loaded each saved hosted document directly at 640 × 880 with reduced motion, substituting the entry URL and fulfilling requests with local files. Across the six experimental variants checked, every initial file count and gzip sum matched the static traversal. The union rows deduplicate the four independent captures. Request interception disables the real HTTP cache, so these rows cannot establish actual mixed transfer, request scheduling or latency. The original row uses the earlier hosted build. Wait for the stage, fonts and two animation frames, then compare the viewport PNG with the original. Line, bar and map matched exactly. The six experimental table PNGs matched one another. Against the original, four pixels differed by one RGB level at x 3–5 and y 115–116. The table rectangle remained 657.546875 × 522 CSS px. The original and specialized table DOM had the same serialized content apart from the order of two attributes on the stage. The cause of the pixel difference is unresolved. Preserve the original comparison as a release check. This discrepancy concerns the new static-adapter experiment only.

## Whole asset audit

The original [request ledger](requests.csv) includes OpenStudio builds, a real download, unpublish, static, image and Datawrapper requests. [Cache observations](cache.csv) count responses the local host actually sent. Text, CSV, JSON and SVG are recompressed with Node gzip 9. PNG and WOFF2 retain their original length. Exclude host HTML, headers, DNS and TLS. Differences of a few bytes between runs reflect build hashes and paths.

| Example | Hosted Studio | Font and image trial | Datawrapper script | Datawrapper iframe |
| --- | ---: | ---: | ---: | ---: |
| [Line](https://datawrapper.dwcdn.net/yXZBk/2/) | 950 KB | 659 KB | 401 KB | 401 KB |
| [Bar](https://datawrapper.dwcdn.net/FdWeD/11/) | 939 KB | 654 KB | 401 KB | 404 KB |
| [Table](https://datawrapper.dwcdn.net/siojf/1/) | 887 KB | 655 KB | 358 KB | 358 KB |
| [Map](https://datawrapper.dwcdn.net/zCcmU/3/) | 1,073 KB | 736 KB | 1,657 KB | 1,660 KB |

Studio used [reference patterns](../../packages/core/samples/patterns.ts) with 30 line records, 10 bars, 20 table rows and 30 map records. Datawrapper's [recommended Web Component](https://www.datawrapper.de/docs/sharing-and-embedding) and iframe were loaded from public examples with different themes, data and runtime versions. The Australian basemap alone was 1,222 KB versus 40 KB for Studio's full world map HTML. No map speed ranking follows. Treat external examples as dated context, never CI inputs.

The line's 549 KB difference includes 367 KB in fonts, 87 KB in fallback and 85 KB in JS. Two Clarity fonts cost 399 KB. The trial used a 120,928-byte variable Inter subset with Latin, punctuation, arrows, math and geometric symbols, the original full face as backup, and Schibsted unchanged. HarfBuzz retained glyph IDs, names, outlines and layout features. Lossless WebP reduced line, bar and map fallbacks from 86,754 / 76,170 / 170,896 bytes to 26,958 / 21,960 / 65,872 with identical decoded RGBA. Hosted table readers got HTML. The 243,641-byte table PNG was for other uses. The two variants matched at 360 and 640 px for these four samples. A narrower subset failed pixel comparison and caused a second full download for table triangles.

In three 360 px direct document runs at 1.6 Mbps, 100 ms latency and 4x CPU slowdown, median fallback load went from 1.49 s to 0.61 s and SVG replacement from 4.88 s to 3.64 s. The headline font settled later. This trial was separate from the JS trials. No simultaneous timing or production edge result is claimed.

A second hosted bar after the line transferred 78,740 bytes. The mixed page transferred 1,269,140. Shared runtime and bundled fonts cache for a year, version files for a day, stable files for 60 seconds. The downloaded line ZIP was 1,115,865 bytes, 19 files and 2,135,686 bytes extracted. Hosting that folder cost 1,053,937 bytes with gzip. It included a 191 KB PNG. CSV, GIF export, worker and unrelated adapters in the ZIP were absent from initial requests. The hosted image-only snippet cost 86,754 bytes. `?static` still cost 950 KB. The unavailable panel fetched 326 KB of JS.

The previous audit passed 5 build, 10 embed browser and 41 API publishing checks. Those results concern the existing product. The experimental builds have only the checks stated here.
