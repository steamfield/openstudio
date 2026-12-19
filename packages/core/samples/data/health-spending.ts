/**
 * Health spending per person and life expectancy at birth, the 38 OECD members, 2023.
 *
 * Built with the OpenData MCP `query_sql` tool from three datasets, all for 2023:
 * `who/health-expenditure-by-source` (current health expenditure as a share of GDP,
 * WHO Global Health Expenditure Database), `worldbank/gdp-per-capita` (current US$)
 * and `worldbank/life-expectancy` (both sexes), plus `worldbank/population` for the
 * bubble size. Spending per person is defined as the WHO share of GDP times World Bank
 * GDP per person, rounded to whole dollars: current US dollars at market exchange
 * rates, not purchasing-power parity, so richer currencies read higher. Life
 * expectancy is rounded to one decimal.
 *
 * Life expectancy is the World Bank series (SP.DYN.LE00.IN), not UN World Population
 * Prospects, so it differs slightly from the `change` sample; OpenData's UN set carries
 * population only. New Zealand's and Israel's populations are exactly as the World Bank
 * publishes them (5,200,000 and 9,849,000).
 *
 * SQL:
 *   WITH oecd AS (
 *     SELECT unnest(['AUS','AUT','BEL','CAN','CHL','COL','CRI','CZE','DNK','EST','FIN',
 *       'FRA','DEU','GRC','HUN','ISL','IRL','ISR','ITA','JPN','KOR','LVA','LTU','LUX',
 *       'MEX','NLD','NZL','NOR','POL','PRT','SVK','SVN','ESP','SWE','CHE','TUR','GBR',
 *       'USA']) AS code
 *   )
 *   SELECT o.code, g.country_name, h.value AS health_pct_gdp, g.gdp_per_capita,
 *     round(h.value / 100 * g.gdp_per_capita) AS health_per_capita,
 *     round(l.life_expectancy, 1) AS life_expectancy, p.population
 *   FROM oecd o
 *   LEFT JOIN who/health-expenditure-by-source h
 *     ON h.country_code = o.code AND h.year = 2023
 *     AND h.indicator = 'health_expenditure_pct_gdp'
 *   LEFT JOIN worldbank/gdp-per-capita g ON g.country_code = o.code AND g.year = 2023
 *   LEFT JOIN worldbank/life-expectancy l ON l.country_code = o.code AND l.year = 2023
 *   LEFT JOIN worldbank/population p ON p.country_code = o.code AND p.year = 2023
 *   ORDER BY health_per_capita DESC
 */
export const healthSpending = {
  source: 'Source: WHO Global Health Expenditure Database; World Bank',
  url: 'https://apps.who.int/nha/database',
  data: [
    { country: 'United States', spending: 13528, lifeExpectancy: 78.4, population: 336755052 },
    { country: 'Switzerland', spending: 11764, lifeExpectancy: 84.1, population: 8888822 },
    { country: 'Norway', spending: 8250, lifeExpectancy: 83.1, population: 5519601 },
    { country: 'Luxembourg', spending: 7711, lifeExpectancy: 83.4, population: 666430 },
    { country: 'Iceland', spending: 7150, lifeExpectancy: 82.6, population: 385663 },
    { country: 'Ireland', spending: 7024, lifeExpectancy: 82.9, population: 5311538 },
    { country: 'Australia', spending: 6765, lifeExpectancy: 83.1, population: 26659922 },
    { country: 'Denmark', spending: 6503, lifeExpectancy: 81.9, population: 5946952 },
    { country: 'Germany', spending: 6433, lifeExpectancy: 80.5, population: 83287273 },
    { country: 'Austria', spending: 6310, lifeExpectancy: 81.5, population: 9131761 },
    { country: 'Netherlands', spending: 6245, lifeExpectancy: 81.9, population: 17877117 },
    { country: 'Sweden', spending: 6129, lifeExpectancy: 83.3, population: 10536632 },
    { country: 'Canada', spending: 6066, lifeExpectancy: 81.6, population: 40049088 },
    { country: 'Belgium', spending: 5974, lifeExpectancy: 82.4, population: 11779946 },
    { country: 'Finland', spending: 5534, lifeExpectancy: 81.7, population: 5583911 },
    { country: 'United Kingdom', spending: 5490, lifeExpectancy: 81.2, population: 68526000 },
    { country: 'France', spending: 5149, lifeExpectancy: 82.9, population: 68372286 },
    { country: 'New Zealand', spending: 4971, lifeExpectancy: 83.0, population: 5200000 },
    { country: 'Israel', spending: 3691, lifeExpectancy: 83.2, population: 9849000 },
    { country: 'Japan', spending: 3634, lifeExpectancy: 84.0, population: 124516650 },
    { country: 'Italy', spending: 3301, lifeExpectancy: 83.7, population: 58984216 },
    { country: 'Spain', spending: 3088, lifeExpectancy: 83.9, population: 48352528 },
    { country: 'South Korea', spending: 3056, lifeExpectancy: 83.4, population: 51712619 },
    { country: 'Slovenia', spending: 3037, lifeExpectancy: 82.0, population: 2120461 },
    { country: 'Portugal', spending: 2771, lifeExpectancy: 82.3, population: 10578174 },
    { country: 'Czechia', spending: 2676, lifeExpectancy: 79.9, population: 10864042 },
    { country: 'Estonia', spending: 2261, lifeExpectancy: 78.5, population: 1370286 },
    { country: 'Lithuania', spending: 2033, lifeExpectancy: 77.0, population: 2871585 },
    { country: 'Greece', spending: 1959, lifeExpectancy: 81.5, population: 10407351 },
    { country: 'Slovakia', spending: 1810, lifeExpectancy: 78.0, population: 5426740 },
    { country: 'Chile', spending: 1737, lifeExpectancy: 81.2, population: 19658835 },
    { country: 'Latvia', spending: 1653, lifeExpectancy: 75.7, population: 1883710 },
    { country: 'Poland', spending: 1581, lifeExpectancy: 78.5, population: 36687353 },
    { country: 'Hungary', spending: 1416, lifeExpectancy: 76.8, population: 9592186 },
    { country: 'Costa Rica', spending: 1163, lifeExpectancy: 80.8, population: 5105525 },
    { country: 'Mexico', spending: 763, lifeExpectancy: 75.1, population: 129739759 },
    { country: 'Türkiye', spending: 572, lifeExpectancy: 77.2, population: 85325965 },
    { country: 'Colombia', spending: 571, lifeExpectancy: 77.7, population: 52321152 },
  ],
} as const;
