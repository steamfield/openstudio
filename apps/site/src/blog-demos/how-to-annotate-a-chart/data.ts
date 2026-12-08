/**
 * PCE price index, percent change from a year earlier, quarterly, 2015 to the
 * third quarter of 2026.
 *
 * Source: U.S. Bureau of Economic Analysis, Personal Consumption Expenditures:
 * Chain-type Price Index (PCEPI), via FRED, quarterly average, "Percent Change
 * from Year Ago": https://fred.stlouisfed.org/series/PCEPI (CSV fetched
 * 2026-12-07). Rounded to one decimal. Each quarter is dated to its first day.
 *
 * The Federal Reserve's rate increases: the upper bound of the federal funds
 * target range (FRED series DFEDTARU) rose from 0.25% to 0.50% on 2022-03-17
 * and reached 5.50% on 2023-07-27, its 11th increase in that run
 * (https://fred.stlouisfed.org/series/DFEDTARU, fetched 2026-12-07).
 */
export const pceInflation = {
  source: 'Source: Bureau of Economic Analysis via FRED',
  url: 'https://fred.stlouisfed.org/series/PCEPI',
  data: [
    { quarter: '2015-01-01', inflation: 0.1 },
    { quarter: '2015-04-01', inflation: 0.2 },
    { quarter: '2015-07-01', inflation: 0.2 },
    { quarter: '2015-10-01', inflation: 0.2 },
    { quarter: '2016-01-01', inflation: 0.7 },
    { quarter: '2016-04-01', inflation: 0.9 },
    { quarter: '2016-07-01', inflation: 1.0 },
    { quarter: '2016-10-01', inflation: 1.5 },
    { quarter: '2017-01-01', inflation: 2.0 },
    { quarter: '2017-04-01', inflation: 1.6 },
    { quarter: '2017-07-01', inflation: 1.6 },
    { quarter: '2017-10-01', inflation: 1.7 },
    { quarter: '2018-01-01', inflation: 1.9 },
    { quarter: '2018-04-01', inflation: 2.2 },
    { quarter: '2018-07-01', inflation: 2.2 },
    { quarter: '2018-10-01', inflation: 2.0 },
    { quarter: '2019-01-01', inflation: 1.5 },
    { quarter: '2019-04-01', inflation: 1.5 },
    { quarter: '2019-07-01', inflation: 1.4 },
    { quarter: '2019-10-01', inflation: 1.4 },
    { quarter: '2020-01-01', inflation: 1.5 },
    { quarter: '2020-04-01', inflation: 0.6 },
    { quarter: '2020-07-01', inflation: 1.1 },
    { quarter: '2020-10-01', inflation: 1.2 },
    { quarter: '2021-01-01', inflation: 2.0 },
    { quarter: '2021-04-01', inflation: 3.9 },
    { quarter: '2021-07-01', inflation: 4.5 },
    { quarter: '2021-10-01', inflation: 5.7 },
    { quarter: '2022-01-01', inflation: 6.6 },
    { quarter: '2022-04-01', inflation: 6.9 },
    { quarter: '2022-07-01', inflation: 6.7 },
    { quarter: '2022-10-01', inflation: 6.1 },
    { quarter: '2023-01-01', inflation: 5.1 },
    { quarter: '2023-04-01', inflation: 4.0 },
    { quarter: '2023-07-01', inflation: 3.4 },
    { quarter: '2023-10-01', inflation: 3.0 },
    { quarter: '2024-01-01', inflation: 2.8 },
    { quarter: '2024-04-01', inflation: 2.7 },
    { quarter: '2024-07-01', inflation: 2.4 },
    { quarter: '2024-10-01', inflation: 2.5 },
    { quarter: '2025-01-01', inflation: 2.5 },
    { quarter: '2025-04-01', inflation: 2.5 },
    { quarter: '2025-07-01', inflation: 2.7 },
    { quarter: '2025-10-01', inflation: 2.7 },
    { quarter: '2026-01-01', inflation: 3.0 },
    { quarter: '2026-04-01', inflation: 3.6 },
    { quarter: '2026-07-01', inflation: 3.5 },
  ],
};
