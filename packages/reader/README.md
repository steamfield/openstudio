# OpenStudio reader

Use `@opendata-ai/openstudio-reader` in a site's Node.js build step. It reads a
saved `.studio.json` file and applies the same row and column choices as an
OpenStudio embed. Keep the package and the project file out of the browser.

```ts
import { readFile } from 'node:fs/promises';
import { readChart, OPENCHART_VERSION } from '@opendata-ai/openstudio-reader';

const text = await readFile('charts/budget.studio.json', 'utf8');
const { spec, alt, altWritten, darkMode, sequence } = await readChart(text);
console.log(`Draw with OpenChart ${OPENCHART_VERSION}`);
```

Draw `spec` with the exact OpenChart version in `OPENCHART_VERSION`. Use `alt`
for the accessible description. When `altWritten` is false, OpenStudio composed
it. A chart can also carry a theme reference, a sequence and its query origin.

For a map, `readChart` loads the named boundaries from the package or uses the
uploaded shapes saved in the file. Keep the atlas files beside `index.js` if
you copy the package. Charts and tables load no atlas.

Printing `origin.sql` or `origin.params` makes them public, and they can name
values the author withheld from the chart. The title, datasets, date and link
are meant for a source line.

## Build errors

Catch these exported errors to add the file path to a build failure.

- `NewerProjectError` means the file needs a newer reader. Check this first
  because it extends `ProjectFormatError`.
- `ProjectFormatError` covers invalid files, bare specs, broken recipes and
  unknown boundary sets.
- `GeographyLoadError` means the atlas for `error.setName` could not load.
  Check the installed package for missing files. The original error is in
  `error.cause`.
- `EmbedRefusedError` names a column the chart needs in `error.column`.
  Publish that column or remove its use in the chart.
- `ImportRefusedError` means the file or its rows exceed an import limit.
