/**
 * Life expectancy at birth, both sexes, 2022, for the 12 states of the Census Bureau's
 * Midwest region. Transcribed from Table A of "U.S. State Life Tables, 2022", National Vital
 * Statistics Reports Vol. 74, No. 12 (NCHS, December 4, 2025),
 * https://www.cdc.gov/nchs/data/nvsr/nvsr74/nvsr74-12.pdf, fetched 2026-12-07. In the table's
 * rank order, highest first.
 */
export const midwestLifeExpectancy = {
  source: 'NCHS, U.S. State Life Tables, 2022',
  sourceURL: 'https://www.cdc.gov/nchs/data/nvsr/nvsr74/nvsr74-12.pdf',
  rows: [
    { state: 'Minnesota', years: 79.3 },
    { state: 'Nebraska', years: 78.3 },
    { state: 'Wisconsin', years: 78.1 },
    { state: 'North Dakota', years: 77.9 },
    { state: 'Iowa', years: 77.9 },
    { state: 'Illinois', years: 77.5 },
    { state: 'South Dakota', years: 77.3 },
    { state: 'Michigan', years: 76.8 },
    { state: 'Kansas', years: 76.5 },
    { state: 'Ohio', years: 75.6 },
    { state: 'Indiana', years: 75.4 },
    { state: 'Missouri', years: 75.2 },
  ],
} as const;
