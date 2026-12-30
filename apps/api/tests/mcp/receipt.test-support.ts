/** Expected reports for fixed inputs, independent of the server and report formatter. */
export const estimate =
  'Text widths are estimated. Sizes are check viewports only. File bounds are unavailable.';

export function revenueReport(title: string, axis: string, phoneTitle: string) {
  const view = (heading: string, footer: string, years: string) =>
    [
      heading,
      'subtitle: "Annual revenue, 2019–2024 · $ billions"; 1 line',
      'source: "Source: Company annual reports (SEC 10-K filings)"; 1 line',
      `footer: "Rounded example data; fiscal-year reporting periods differ."; ${footer}`,
      `x axis: ${years}`,
      `y axis "${axis}": "100", "200", "300", "400", "500", "600"`,
      'Series "Amazon" #0f766e: 6 marks; labels 1 drawn, 0 hidden',
      'Series "Apple" #52525b: 6 marks; labels 1 drawn, 0 hidden',
      'Series "Alphabet" #78716c: 6 marks; labels 1 drawn, 0 hidden',
      'Series "Microsoft" #64748b: 6 marks; labels 1 drawn, 0 hidden',
      'Series "Meta" #71717a: 6 marks; labels 1 drawn, 0 hidden',
      'Legend: none (series labelled at line ends)',
      'Checks: none',
    ].join('\n');
  return [
    estimate,
    `Line chart showing ${title} from 2019 to 2024 with 5 series (Amazon, Apple, Alphabet, Microsoft, Meta) (30 data points)`,
    '\nchart (768 x 480 px)',
    view(`title: "${title}"; 1 line`, '1 line', '"2019", "2020", "2021", "2022", "2023", "2024"'),
    '\nphone (320 x 400 px)',
    view(`title: "${title}"; ${phoneTitle}`, '2 lines', '"2020", "2022", "2024"'),
  ].join('\n');
}

export const starterWarning =
  'Check warning title.starter: Readers will see the starter title “What does your data show?”; path /chrome/title';

const rateDetails = [
  'x axis: "2026"',
  'y axis: "0.50"',
  'Series "Series" #0066a7: 1 marks; labels 0 drawn, 0 hidden',
  'Legend: none',
  'Check info contrast.unknown-background: Contrast cannot be verified against a transparent background. Supply the host surface color for a check.; path /theme/colors/background',
].join('\n');
export const ratesReport = [
  estimate,
  'Line chart across 1 category (1 data point)',
  '\nchart (768 x 480 px)',
  rateDetails,
  '\nphone (320 x 400 px)',
  rateDetails,
].join('\n');
