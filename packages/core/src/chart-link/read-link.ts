/** Picks the chart out of a link's parameters, before anything in it is decoded. */

import { ChartLinkError } from './errors';

/** One form of a chart in a link, with its value exactly as the link wrote it. */
export interface ChartLink {
  form: 'spec' | 'json';
  payload: string;
}

/** The OpenChart major this Studio reads. A test holds it to the installed engine's version. */
export const LINK_OPENCHART_MAJOR = 10;

const WHOLE_NUMBER = /^\d+$/;

/**
 * The parameters by name, the first of each. Split by hand because `URLSearchParams` would turn
 * the `+` of standard base64 into a space. `json` runs to the end, so a hand-written spec can
 * hold a raw `&` or `=`.
 */
export function linkParameters(parameters: string): Map<string, string> {
  const found = new Map<string, string>();
  let rest = parameters;
  while (rest) {
    const end = rest.startsWith('json=') || !rest.includes('&') ? rest.length : rest.indexOf('&');
    const part = rest.slice(0, end);
    const equals = part.indexOf('=');
    const name = equals < 0 ? part : part.slice(0, equals);
    if (!found.has(name)) found.set(name, equals < 0 ? '' : part.slice(equals + 1));
    rest = rest.slice(end + 1);
  }
  return found;
}

/** Identifies the form even when the version or payload will be refused. */
export function linkForm(
  parameters: string | ReadonlyMap<string, string>,
): ChartLink['form'] | 'none' {
  const values = typeof parameters === 'string' ? linkParameters(parameters) : parameters;
  if (values.has('spec')) return 'spec';
  return values.has('json') ? 'json' : 'none';
}

/**
 * The form a link's parameters carry, `spec` before `json`.
 * @param parameters - Everything after `#/open?`, undecoded.
 * @throws {ChartLinkError} `version` when the link asks for a newer OpenChart, which is checked
 *   first because a newer link may use a form this Studio does not know; `empty` when no form
 *   has a value.
 */
export function readChartLink(parameters: string): ChartLink {
  const values = linkParameters(parameters);
  const major = values.get('openchart');
  if (major !== undefined && !(WHOLE_NUMBER.test(major) && Number(major) <= LINK_OPENCHART_MAJOR))
    throw new ChartLinkError(
      'version',
      'This chart was made for a newer OpenChart than this Studio reads. Update Studio, or open the link in the hosted one.',
    );
  const form = linkForm(values);
  const payload = values.get(form);
  if (form === 'none' || !payload)
    throw new ChartLinkError(
      'empty',
      'This link has no chart in it. Go back to where you found it and open it again.',
    );
  return { form, payload };
}
