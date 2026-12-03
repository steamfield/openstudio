/**
 * Rows from OpenData's `eia/electricity-generation` dataset (Our World in Data's
 * energy dataset), queried on 2026-12-03 and stored
 * here so the page needs no network. The agents demo imports the world rows as
 * the assistant's search result; the themes demo draws the country rows.
 * Shares are percentages rounded to one decimal, as the dataset reports them.
 */

/** Where the rows come from, as a chart's source line. */
export const OPENDATA_SOURCE = 'Our World in Data via OpenData (eia/electricity-generation)';

/** The dataset's page on OpenData. */
export const OPENDATA_DATASET_URL = 'https://tryopendata.ai/datasets/eia/electricity-generation';

/** World share of primary energy by source, 2015 to 2024 (`<source>_share_energy`, country "World"). */
export const worldEnergyShare: readonly { year: number; source: string; share: number }[] = [
  { year: 2015, source: 'Coal', share: 28.9 },
  { year: 2015, source: 'Oil', share: 33.9 },
  { year: 2015, source: 'Gas', share: 23 },
  { year: 2015, source: 'Nuclear', share: 4.3 },
  { year: 2015, source: 'Renewables', share: 10 },
  { year: 2016, source: 'Coal', share: 27.9 },
  { year: 2016, source: 'Oil', share: 34.1 },
  { year: 2016, source: 'Gas', share: 23.2 },
  { year: 2016, source: 'Nuclear', share: 4.3 },
  { year: 2016, source: 'Renewables', share: 10.4 },
  { year: 2017, source: 'Coal', share: 27.6 },
  { year: 2017, source: 'Oil', share: 34 },
  { year: 2017, source: 'Gas', share: 23.4 },
  { year: 2017, source: 'Nuclear', share: 4.2 },
  { year: 2017, source: 'Renewables', share: 10.8 },
  { year: 2018, source: 'Coal', share: 27.3 },
  { year: 2018, source: 'Oil', share: 33.5 },
  { year: 2018, source: 'Gas', share: 23.8 },
  { year: 2018, source: 'Nuclear', share: 4.2 },
  { year: 2018, source: 'Renewables', share: 11.2 },
  { year: 2019, source: 'Coal', share: 26.8 },
  { year: 2019, source: 'Oil', share: 33.2 },
  { year: 2019, source: 'Gas', share: 24 },
  { year: 2019, source: 'Nuclear', share: 4.3 },
  { year: 2019, source: 'Renewables', share: 11.7 },
  { year: 2020, source: 'Coal', share: 27 },
  { year: 2020, source: 'Oil', share: 31.3 },
  { year: 2020, source: 'Gas', share: 24.7 },
  { year: 2020, source: 'Nuclear', share: 4.2 },
  { year: 2020, source: 'Renewables', share: 12.8 },
  { year: 2021, source: 'Coal', share: 27.1 },
  { year: 2021, source: 'Oil', share: 31.5 },
  { year: 2021, source: 'Gas', share: 24.4 },
  { year: 2021, source: 'Nuclear', share: 4.2 },
  { year: 2021, source: 'Renewables', share: 12.9 },
  { year: 2022, source: 'Coal', share: 26.8 },
  { year: 2022, source: 'Oil', share: 31.9 },
  { year: 2022, source: 'Gas', share: 23.9 },
  { year: 2022, source: 'Nuclear', share: 3.9 },
  { year: 2022, source: 'Renewables', share: 13.5 },
  { year: 2023, source: 'Coal', share: 26.5 },
  { year: 2023, source: 'Oil', share: 32.1 },
  { year: 2023, source: 'Gas', share: 23.5 },
  { year: 2023, source: 'Nuclear', share: 3.9 },
  { year: 2023, source: 'Renewables', share: 13.9 },
  { year: 2024, source: 'Coal', share: 26.2 },
  { year: 2024, source: 'Oil', share: 31.5 },
  { year: 2024, source: 'Gas', share: 23.6 },
  { year: 2024, source: 'Nuclear', share: 3.9 },
  { year: 2024, source: 'Renewables', share: 14.8 },
];

/**
 * Share of electricity by source in seven countries, 2024 (`<source>_share_elec`).
 * Renewables is hydro plus wind plus solar; Other is the rest (oil, bioenergy and
 * other renewables), so each country sums to 100.
 */
export const countryElectricityShare: readonly {
  country: string;
  source: string;
  share: number;
}[] = [
  { country: 'Brazil', source: 'Coal', share: 2.2 },
  { country: 'Brazil', source: 'Gas', share: 6.5 },
  { country: 'Brazil', source: 'Nuclear', share: 2.1 },
  { country: 'Brazil', source: 'Renewables', share: 79.5 },
  { country: 'Brazil', source: 'Other', share: 9.6 },
  { country: 'China', source: 'Coal', share: 57.8 },
  { country: 'China', source: 'Gas', share: 3.2 },
  { country: 'China', source: 'Nuclear', share: 4.5 },
  { country: 'China', source: 'Renewables', share: 31.6 },
  { country: 'China', source: 'Other', share: 2.9 },
  { country: 'France', source: 'Coal', share: 0.2 },
  { country: 'France', source: 'Gas', share: 3.2 },
  { country: 'France', source: 'Nuclear', share: 67.9 },
  { country: 'France', source: 'Renewables', share: 24.8 },
  { country: 'France', source: 'Other', share: 3.8 },
  { country: 'Germany', source: 'Coal', share: 21.6 },
  { country: 'Germany', source: 'Gas', share: 15.9 },
  { country: 'Germany', source: 'Nuclear', share: 0 },
  { country: 'Germany', source: 'Renewables', share: 47.9 },
  { country: 'Germany', source: 'Other', share: 14.5 },
  { country: 'India', source: 'Coal', share: 74.8 },
  { country: 'India', source: 'Gas', share: 2.8 },
  { country: 'India', source: 'Nuclear', share: 2.7 },
  { country: 'India', source: 'Renewables', share: 18.5 },
  { country: 'India', source: 'Other', share: 1.3 },
  { country: 'United Kingdom', source: 'Coal', share: 0.7 },
  { country: 'United Kingdom', source: 'Gas', share: 30.4 },
  { country: 'United Kingdom', source: 'Nuclear', share: 14.3 },
  { country: 'United Kingdom', source: 'Renewables', share: 36.5 },
  { country: 'United Kingdom', source: 'Other', share: 18.1 },
  { country: 'United States', source: 'Coal', share: 14.9 },
  { country: 'United States', source: 'Gas', share: 42.6 },
  { country: 'United States', source: 'Nuclear', share: 17.8 },
  { country: 'United States', source: 'Renewables', share: 22.6 },
  { country: 'United States', source: 'Other', share: 2.1 },
];
