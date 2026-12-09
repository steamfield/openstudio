/**
 * The maps section's table: each state's and DC's unemployment rate, in percent, as the Bureau of
 * Labor Statistics published it, copied from the agency's own page.
 *
 * Source: US Bureau of Labor Statistics, Local Area Unemployment Statistics, "Unemployment Rates
 * for States", seasonally adjusted, October 2026 (preliminary).
 * URL: https://www.bls.gov/web/laus/laumstrk.htm
 * Retrieved: 2026-12-09. The page notes that current-month estimates are revised the following
 * month, so these are the preliminary figures as first published.
 */

/** The page the rates were read from, linked from the map's source line. */
export const UNEMPLOYMENT_SOURCE_URL = 'https://www.bls.gov/web/laus/laumstrk.htm';

/** The map's source line, naming the agency, series, month and that the figures are preliminary. */
export const UNEMPLOYMENT_SOURCE =
  'Bureau of Labor Statistics, Local Area Unemployment Statistics, October 2026 (preliminary), seasonally adjusted';

/** One row of the table, with the column names an author's spreadsheet would have. */
export type StateRate = { State: string; Rate: number };

/** All 50 states and DC, in the order the source ranks them, lowest rate first. */
export const STATE_UNEMPLOYMENT: readonly StateRate[] = [
  { State: 'South Dakota', Rate: 2.0 },
  { State: 'North Dakota', Rate: 2.2 },
  { State: 'New Hampshire', Rate: 2.5 },
  { State: 'Vermont', Rate: 2.6 },
  { State: 'Hawaii', Rate: 2.8 },
  { State: 'Nebraska', Rate: 2.8 },
  { State: 'Montana', Rate: 3.1 },
  { State: 'Wyoming', Rate: 3.1 },
  { State: 'Georgia', Rate: 3.3 },
  { State: 'Iowa', Rate: 3.3 },
  { State: 'Maine', Rate: 3.3 },
  { State: 'Wisconsin', Rate: 3.3 },
  { State: 'Indiana', Rate: 3.4 },
  { State: 'Mississippi', Rate: 3.4 },
  { State: 'North Carolina', Rate: 3.4 },
  { State: 'Ohio', Rate: 3.4 },
  { State: 'Tennessee', Rate: 3.4 },
  { State: 'Alabama', Rate: 3.5 },
  { State: 'Pennsylvania', Rate: 3.5 },
  { State: 'Rhode Island', Rate: 3.5 },
  { State: 'Utah', Rate: 3.5 },
  { State: 'Missouri', Rate: 3.6 },
  { State: 'Virginia', Rate: 3.6 },
  { State: 'Idaho', Rate: 3.7 },
  { State: 'Arkansas', Rate: 3.8 },
  { State: 'Maryland', Rate: 3.8 },
  { State: 'Kansas', Rate: 3.9 },
  { State: 'Louisiana', Rate: 3.9 },
  { State: 'South Carolina', Rate: 3.9 },
  { State: 'West Virginia', Rate: 4.0 },
  { State: 'Oklahoma', Rate: 4.1 },
  { State: 'Massachusetts', Rate: 4.2 },
  { State: 'New Jersey', Rate: 4.2 },
  { State: 'New York', Rate: 4.2 },
  { State: 'Alaska', Rate: 4.3 },
  { State: 'Florida', Rate: 4.3 },
  { State: 'Colorado', Rate: 4.4 },
  { State: 'Texas', Rate: 4.4 },
  { State: 'Illinois', Rate: 4.5 },
  { State: 'Delaware', Rate: 4.6 },
  { State: 'Kentucky', Rate: 4.6 },
  { State: 'Minnesota', Rate: 4.6 },
  { State: 'Nevada', Rate: 4.7 },
  { State: 'Washington', Rate: 4.7 },
  { State: 'New Mexico', Rate: 4.8 },
  { State: 'Arizona', Rate: 4.9 },
  { State: 'Oregon', Rate: 4.9 },
  { State: 'California', Rate: 5.0 },
  { State: 'Michigan', Rate: 5.0 },
  { State: 'Connecticut', Rate: 5.1 },
  { State: 'District of Columbia', Rate: 5.4 },
];
