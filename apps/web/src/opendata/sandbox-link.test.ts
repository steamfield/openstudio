/** Complete cross-origin URLs, including SQL normalization and exact source formatting. */
import { expect, it } from 'vitest';
import { sandboxUrl } from './sandbox-link';

it.each([
  {
    name: 'quotes a bare slash ref',
    sql: 'SELECT * FROM fred/unemployment-rate',
    url: 'https://tryopendata.ai/sandbox?dataset=fred%2Funemployment-rate&sql=SELECT+*+FROM+%22fred%2Funemployment-rate%22',
  },
  {
    name: 'normalizes a dot ref',
    sql: 'SELECT * FROM fred.unemployment-rate',
    url: 'https://tryopendata.ai/sandbox?dataset=fred%2Funemployment-rate&sql=SELECT+*+FROM+%22fred%2Funemployment-rate%22',
  },
  {
    name: 'quotes JOIN refs and uses the first dataset',
    sql: 'SELECT * FROM fred/unemployment-rate JOIN bls.cpi-u USING (year)',
    url: 'https://tryopendata.ai/sandbox?dataset=fred%2Funemployment-rate&sql=SELECT+*+FROM+%22fred%2Funemployment-rate%22+JOIN+%22bls%2Fcpi-u%22+USING+%28year%29',
  },
  {
    name: 'keeps an already-quoted ref unchanged',
    sql: 'SELECT * FROM "fred/unemployment-rate"',
    url: 'https://tryopendata.ai/sandbox?dataset=fred%2Funemployment-rate&sql=SELECT+*+FROM+%22fred%2Funemployment-rate%22',
  },
  {
    name: 'preserves ref-looking literals and comments',
    sql: "SELECT 'fred/x', 'FROM a/b' -- FROM a/b\nFROM /* FROM ignored/ref */ fred/unemployment-rate WHERE note = 'JOIN c/d'",
    url: 'https://tryopendata.ai/sandbox?dataset=fred%2Funemployment-rate&sql=SELECT+%27fred%2Fx%27%2C+%27FROM+a%2Fb%27+--+FROM+a%2Fb%0AFROM+%2F*+FROM+ignored%2Fref+*%2F+%22fred%2Funemployment-rate%22+WHERE+note+%3D+%27JOIN+c%2Fd%27',
  },
  {
    name: 'omits dataset for SQL without a table',
    sql: 'SELECT 1',
    url: 'https://tryopendata.ai/sandbox?sql=SELECT+1',
  },
  {
    name: 'keeps multiline CTE formatting and normalizes refs inside it',
    sql: 'WITH latest AS (\n  SELECT year, value\n  FROM fred.unemployment-rate\n)\nSELECT * FROM latest\nJOIN bls/cpi-u USING (year)',
    url: 'https://tryopendata.ai/sandbox?dataset=fred%2Funemployment-rate&sql=WITH+latest+AS+%28%0A++SELECT+year%2C+value%0A++FROM+%22fred%2Funemployment-rate%22%0A%29%0ASELECT+*+FROM+latest%0AJOIN+%22bls%2Fcpi-u%22+USING+%28year%29',
  },
  {
    name: 'stages empty SQL without a dataset',
    sql: '',
    url: 'https://tryopendata.ai/sandbox?sql=',
  },
  {
    name: 'leaves incomplete refs and literals readable',
    sql: "SELECT 'FROM a/b', value FROM \"fred/unemployment-rate",
    url: 'https://tryopendata.ai/sandbox?sql=SELECT+%27FROM+a%2Fb%27%2C+value+FROM+%22fred%2Funemployment-rate',
  },
  {
    name: 'leaves later statements unchanged',
    sql: 'SELECT 1; SELECT * FROM fred/unemployment-rate',
    url: 'https://tryopendata.ai/sandbox?sql=SELECT+1%3B+SELECT+*+FROM+fred%2Funemployment-rate',
  },
])('$name', ({ sql, url }) => {
  expect(sandboxUrl(sql)).toBe(url);
});
