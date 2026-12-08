/**
 * U.S. unemployment rate, seasonally adjusted (BLS Current Population Survey series
 * LNS14000000), January 2024 to November 2026. Fetched 2026-12-07 from
 * https://api.bls.gov/publicAPI/v2/timeseries/data/LNS14000000?startyear=2024&endyear=2026
 * and transcribed as published. BLS has no October 2025 value ("Data unavailable due to
 * the 2025 lapse in appropriations"), so that month has no row. January 2026 estimates
 * incorporate updated population controls.
 */
export const unemploymentRate = {
  source: 'U.S. Bureau of Labor Statistics, Current Population Survey',
  sourceURL: 'https://data.bls.gov/timeseries/LNS14000000',
  rows: [
    { month: '2024-01', rate: 3.7 },
    { month: '2024-02', rate: 3.9 },
    { month: '2024-03', rate: 3.9 },
    { month: '2024-04', rate: 3.9 },
    { month: '2024-05', rate: 3.9 },
    { month: '2024-06', rate: 4.1 },
    { month: '2024-07', rate: 4.2 },
    { month: '2024-08', rate: 4.2 },
    { month: '2024-09', rate: 4.1 },
    { month: '2024-10', rate: 4.1 },
    { month: '2024-11', rate: 4.2 },
    { month: '2024-12', rate: 4.1 },
    { month: '2025-01', rate: 4.0 },
    { month: '2025-02', rate: 4.2 },
    { month: '2025-03', rate: 4.2 },
    { month: '2025-04', rate: 4.2 },
    { month: '2025-05', rate: 4.3 },
    { month: '2025-06', rate: 4.1 },
    { month: '2025-07', rate: 4.3 },
    { month: '2025-08', rate: 4.3 },
    { month: '2025-09', rate: 4.4 },
    { month: '2025-11', rate: 4.5 },
    { month: '2025-12', rate: 4.4 },
    { month: '2026-01', rate: 4.3 },
    { month: '2026-02', rate: 4.4 },
    { month: '2026-03', rate: 4.3 },
    { month: '2026-04', rate: 4.3 },
    { month: '2026-05', rate: 4.3 },
    { month: '2026-06', rate: 4.2 },
    { month: '2026-07', rate: 4.1 },
    { month: '2026-08', rate: 4.1 },
    { month: '2026-09', rate: 4.2 },
    { month: '2026-10', rate: 4.1 },
    { month: '2026-11', rate: 4.0 },
  ],
} as const;
