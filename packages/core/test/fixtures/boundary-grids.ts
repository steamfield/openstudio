/**
 * Uploaded boundary files of three sizes, as a GIS export writes them: a FeatureCollection of
 * rectangular regions laid out in a grid over a box of longitude and latitude, each with a name.
 * Five wards over Chicago (a city), eight districts over Colorado (a country-sized region) and
 * twelve zones over the world, with a `Region, Value` table that names every region. Used by the
 * projection tests in core and by the mount and server tests that draw an upload.
 */

/** A box of degrees: west, south, east, north. */
type Box = [number, number, number, number];

/** A named grid: the box it covers, how many columns and rows, and the regions' name stem. */
interface Grid {
  box: Box;
  columns: number;
  rows: number;
  stem: string;
}

/** The three sizes of upload the projection is chosen for. */
export const BOUNDARY_GRIDS = {
  city: { box: [-87.72, 41.84, -87.52, 41.92], columns: 5, rows: 1, stem: 'Ward' },
  country: { box: [-109, 37, -102, 41], columns: 4, rows: 2, stem: 'District' },
  world: { box: [-180, -56, 180, 80], columns: 4, rows: 3, stem: 'Zone' },
} as const satisfies Record<string, Grid>;

export type BoundaryGridSize = keyof typeof BOUNDARY_GRIDS;

const round = (value: number) => Number(value.toFixed(4));

/** One cell's outline, its corners in GeoJSON's counter-clockwise order. */
function cell([west, south, east, north]: Box, column: number, row: number, grid: Grid) {
  const width = (east - west) / grid.columns;
  const height = (north - south) / grid.rows;
  const x0 = round(west + column * width);
  const x1 = round(x0 + width);
  const y0 = round(south + row * height);
  const y1 = round(y0 + height);
  return [
    [
      [x0, y0],
      [x1, y0],
      [x1, y1],
      [x0, y1],
      [x0, y0],
    ],
  ];
}

/** The region names of a grid, "Ward 1" onward, in the file's order. */
export function gridNames(size: BoundaryGridSize): string[] {
  const { columns, rows, stem } = BOUNDARY_GRIDS[size];
  return Array.from({ length: columns * rows }, (_, index) => `${stem} ${index + 1}`);
}

/** The parsed GeoJSON of a grid, a fresh copy per call. */
export function boundaryGrid(size: BoundaryGridSize) {
  const grid: Grid = BOUNDARY_GRIDS[size];
  const names = gridNames(size);
  return {
    type: 'FeatureCollection',
    features: names.map((name, index) => ({
      type: 'Feature',
      properties: { name },
      geometry: {
        type: 'Polygon',
        coordinates: cell(grid.box, index % grid.columns, Math.floor(index / grid.columns), grid),
      },
    })),
  };
}

/** A `Region, Value` table, as pasted, naming every region of the grid. */
export function gridTable(size: BoundaryGridSize): string {
  return ['Region,Value', ...gridNames(size).map((name, index) => `${name},${index + 1}`)].join(
    '\n',
  );
}
