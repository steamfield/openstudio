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

it.each([
  {
    name: 'keeps EXTRACT aliases out of dataset references',
    sql: 'SELECT EXTRACT(year FROM r.date) AS y FROM "hud/fmr" r',
    url: 'https://tryopendata.ai/sandbox?dataset=hud%2Ffmr&sql=SELECT+EXTRACT%28year+FROM+r.date%29+AS+y+FROM+%22hud%2Ffmr%22+r',
  },
  {
    name: 'rewrites a subquery dataset without rewriting its function arguments',
    sql: 'SELECT * FROM (SELECT EXTRACT(year FROM r.date) AS y FROM provider.dataset r) q',
    url: 'https://tryopendata.ai/sandbox?dataset=provider%2Fdataset&sql=SELECT+*+FROM+%28SELECT+EXTRACT%28year+FROM+r.date%29+AS+y+FROM+%22provider%2Fdataset%22+r%29+q',
  },
])('$name', ({ sql, url }) => {
  expect(sandboxUrl(sql)).toBe(url);
});

it('inlines parameters in statement order while preserving quoted and commented question marks', () => {
  expect(
    sandboxUrl(
      `SELECT ?, '?', "?" FROM hud.fmr -- ?
WHERE state = ? AND name = ? AND rent > ? AND missing IS ? AND enabled = ? AND extra = ?; SELECT ?`,
      [2025, 'Texas', "O'Brien", 1000.5, null, true],
    ),
  ).toBe(
    'https://tryopendata.ai/sandbox?dataset=hud%2Ffmr&sql=SELECT+2025%2C+%27%3F%27%2C+%22%3F%22+FROM+%22hud%2Ffmr%22+--+%3F%0AWHERE+state+%3D+%27Texas%27+AND+name+%3D+%27O%27%27Brien%27+AND+rent+%3E+1000.5+AND+missing+IS+NULL+AND+enabled+%3D+TRUE+AND+extra+%3D+%3F%3B+SELECT+%3F',
  );
});

it.each([
  {
    sql: 'SELECT rent-? AS d FROM hud.fmr WHERE state = ?',
    params: [-5, 'TX'],
    url: 'https://tryopendata.ai/sandbox?dataset=hud%2Ffmr&sql=SELECT+rent-%28-5%29+AS+d+FROM+%22hud%2Ffmr%22+WHERE+state+%3D+%27TX%27',
  },
  {
    sql: 'SELECT * FROM hud.fmr WHERE x = -?',
    params: [-3],
    url: 'https://tryopendata.ai/sandbox?dataset=hud%2Ffmr&sql=SELECT+*+FROM+%22hud%2Ffmr%22+WHERE+x+%3D+-%28-3%29',
  },
])('parenthesizes negative parameters in $sql', ({ sql, params, url }) => {
  expect(sandboxUrl(sql, params)).toBe(url);
});
