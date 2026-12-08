/**
 * Individuals using the internet (% of population), 2024, indicator IT.NET.USER.ZS.
 * Source: World Bank, World Development Indicators, from ITU's World Telecommunication/ICT
 * Indicators database. Fetched 2026-12-07 from
 * https://api.worldbank.org/v2/country/USA;GBR;DEU;FRA;JPN;KOR;BRA;MEX;IND;IDN;NGA;ZAF;EGY;CAN;AUS/indicator/IT.NET.USER.ZS?format=json&date=2024
 * (dataset last updated 2026-11-11). Values rounded to one decimal; "Korea, Rep." and
 * "Egypt, Arab Rep." shortened to South Korea and Egypt. Sorted from highest to lowest.
 */
export const internetUse2024 = {
  source: 'World Bank, World Development Indicators (ITU data)',
  sourceURL: 'https://data.worldbank.org/indicator/IT.NET.USER.ZS',
  rows: [
    { country: 'South Korea', share: 97.9 },
    { country: 'Australia', share: 96.1 },
    { country: 'United Kingdom', share: 95.5 },
    { country: 'United States', share: 94.7 },
    { country: 'Canada', share: 94.4 },
    { country: 'Germany', share: 93.5 },
    { country: 'France', share: 88.7 },
    { country: 'Japan', share: 85.5 },
    { country: 'Brazil', share: 84.5 },
    { country: 'Mexico', share: 83.1 },
    { country: 'South Africa', share: 78.4 },
    { country: 'Egypt', share: 74.6 },
    { country: 'Indonesia', share: 72.8 },
    { country: 'India', share: 64.9 },
    { country: 'Nigeria', share: 41.2 },
  ],
} as const;
