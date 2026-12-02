/** Bundled WOFF2 faces; file names are relative to this package's files directory. */
export const FONT_FILES: readonly {
  family: string;
  weight: number | [number, number];
  style: 'normal';
  file: string;
}[] = [
  // Inter is the Clarity theme's font; its stack names it "Inter Variable".
  { family: 'Inter', weight: [100, 900], style: 'normal', file: 'InterVariable.woff2' },
  { family: 'Inter Variable', weight: [100, 900], style: 'normal', file: 'InterVariable.woff2' },
  { family: 'IBM Plex Mono', weight: 400, style: 'normal', file: 'IBMPlexMono-Regular.woff2' },
  { family: 'IBM Plex Mono', weight: 500, style: 'normal', file: 'IBMPlexMono-Medium.woff2' },
  { family: 'IBM Plex Mono', weight: 600, style: 'normal', file: 'IBMPlexMono-SemiBold.woff2' },
  {
    family: 'IBM Plex Sans',
    weight: [100, 700],
    style: 'normal',
    file: 'IBMPlexSans-Variable.woff2',
  },
  {
    family: 'Libre Franklin',
    weight: [100, 900],
    style: 'normal',
    file: 'LibreFranklin-Variable.woff2',
  },
  { family: 'Lora', weight: [400, 700], style: 'normal', file: 'Lora-Variable.woff2' },
  {
    family: 'Merriweather',
    weight: [300, 900],
    style: 'normal',
    file: 'Merriweather-Variable.woff2',
  },
  { family: 'Montserrat', weight: [100, 900], style: 'normal', file: 'Montserrat-Variable.woff2' },
  {
    family: 'Newsreader Variable',
    weight: [200, 800],
    style: 'normal',
    file: 'Newsreader-Variable.woff2',
  },
  { family: 'Open Sans', weight: [300, 800], style: 'normal', file: 'OpenSans-Variable.woff2' },
  {
    family: 'Playfair Display',
    weight: [400, 900],
    style: 'normal',
    file: 'PlayfairDisplay-Variable.woff2',
  },
  { family: 'Roboto', weight: [100, 900], style: 'normal', file: 'Roboto-Variable.woff2' },
  {
    family: 'Roboto Condensed',
    weight: [100, 900],
    style: 'normal',
    file: 'RobotoCondensed-Variable.woff2',
  },
  {
    family: 'Schibsted Grotesk Variable',
    weight: [400, 900],
    style: 'normal',
    file: 'SchibstedGrotesk-Variable.woff2',
  },
  {
    family: 'Source Sans 3',
    weight: [200, 900],
    style: 'normal',
    file: 'SourceSans3-Variable.woff2',
  },
  {
    family: 'Source Serif 4',
    weight: [200, 900],
    style: 'normal',
    file: 'SourceSerif4-Variable.woff2',
  },
];
