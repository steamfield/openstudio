/** Shared constants and process harness for the public config tests. */
import { processHarness } from '../helpers/process';

export const USAGE = 'Use openstudio local [folder] [--port 6170].';

export const URL_REFUSAL =
  'Choose an http or https address with no path for --public-url (OPENSTUDIO_PUBLIC_URL).';

export const TOKEN_REFUSAL =
  'OPENSTUDIO_TOKEN needs at least 32 letters, digits or . _ ~ + / = - characters.';

export const PROXY_REFUSAL = 'Set OPENSTUDIO_TRUST_PROXY to 1 or 0.';

export const HOME = { HOME: '/home/author' };

export const today = {
  folder: '/home/author/OpenStudio',
  port: 6170,
  open: true,
  token: false,
  host: '127.0.0.1',
};

export const site = {
  origin: 'https://charts.localtest.me',
  host: 'charts.localtest.me',
  secure: true,
};

export const envToken = 'abc._~+/=-'.repeat(4);

export const harness = processHarness();

export const token = 'e'.repeat(32);
