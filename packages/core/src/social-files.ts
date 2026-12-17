/** Deterministic, path-safe PNG names in catalog order. */
import { ProjectFormatError } from './errors';
import { fileName } from './export-options';
import { readSocialTarget, type SocialTarget } from './social-sizes';

/** Independent of the number of sizes the author keeps. */
export const MAX_SOCIAL_FILES = 8;

function stem(text: string, fallback: string) {
  const normalized = fileName(text, '');
  if (normalized === 'chart' && !/[\p{L}\p{M}\p{N}]/u.test(text.normalize('NFKC'))) return fallback;
  const encoder = new TextEncoder();
  let head = '';
  for (const character of normalized) {
    if (encoder.encode(head + character).length > 80) break;
    head += character;
  }
  return head.replace(/-+$/, '') || fallback;
}

/** Plan one direct PNG or a flat archive without colliding names.
 * @throws ProjectFormatError for an invalid selection or target.
 */
export function socialFiles(
  title: string,
  catalog: readonly SocialTarget[],
  ids: readonly string[],
) {
  const chosen = new Set(ids);
  const targets = catalog.filter((target) => chosen.has(target.id)).map(readSocialTarget);
  if (
    !ids.length ||
    ids.length > MAX_SOCIAL_FILES ||
    chosen.size !== ids.length ||
    targets.length !== ids.length ||
    new Set(targets.map((t) => t.id)).size !== ids.length
  )
    throw new ProjectFormatError('Choose 1 to 8 available sizes.');
  const base = stem(title, 'chart');
  const used = new Set<string>();
  const files = targets.map((target) => {
    const name = `${base}--${stem(target.name, 'size')}--${target.width}x${target.height}`;
    let filename = `${name}.png`;
    let n = 2;
    while (used.has(filename)) filename = `${name}-${n++}.png`;
    used.add(filename);
    return { target, filename };
  });
  return { files, name: files.length === 1 ? files[0].filename : `${base}--social.zip` };
}
