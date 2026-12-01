/** Refuse release tags that disagree with any workspace's version. Run from the root. */
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

async function checkTag(): Promise<void> {
  const root = process.cwd();
  const manifest = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'));
  const tag = process.argv[2];
  if (tag !== `v${manifest.version}`)
    throw new Error(
      `Tag ${tag ?? '(missing)'} must equal v${manifest.version} (${manifest.name}).`,
    );
  for (const pattern of manifest.workspaces) {
    for await (const path of new Bun.Glob(`${pattern}/package.json`).scan(root)) {
      const workspace = JSON.parse(await readFile(join(root, path), 'utf8'));
      if (workspace.version !== manifest.version)
        throw new Error(
          `${workspace.name} (${path}) has version ${workspace.version}; expected ${manifest.version}.`,
        );
    }
  }
}

await checkTag().catch((error: unknown) => {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
});
