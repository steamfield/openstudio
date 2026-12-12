/** Shared helpers for the assistant setup card browser tests: the setup renderer, local endpoint stubs and the OpenRouter popup stub. */

import { renderStudio } from '../test/studio';

export async function setup() {
  const studio = await renderStudio();
  await studio.getByRole('button', { name: 'Assistant', exact: true }).click();
  return studio;
}
