/**
 * The Markdown a `<Walkthrough demo="...">` exports as: its title in bold, then
 * its chapter captions as a numbered list, read from the demo's pure metadata.
 * The registry's metadata loaders are async and the Markdown export is not, so
 * this module loads every walkthrough's metadata once, when it is imported.
 */
import { type DemoEntry, type DemoMeta, demoEntries } from '../demo/registry';
import type { ComponentRenderer } from './mdx-markdown';

/** Thrown when a page's `<Walkthrough>` names no demo, or one with no walkthrough metadata. */
export class UnknownDemoError extends Error {}

/** A walkthrough's steps as Markdown. */
export function walkthroughMarkdown(meta: DemoMeta): string {
  const heading = `**Walkthrough: ${meta.title}**`;
  const steps = meta.chapters.map((chapter, index) => `${index + 1}. ${chapter.caption}`);
  return steps.length === 0 ? heading : `${heading}\n\n${steps.join('\n')}`;
}

/**
 * The `Walkthrough` component's renderer over `walkthroughs` (demo id to metadata).
 *
 * @throws {UnknownDemoError} Naming the page when its `demo` prop is missing or names no walkthrough.
 */
export function walkthroughRenderer(
  walkthroughs: ReadonlyMap<string, DemoMeta>,
): ComponentRenderer {
  return (props, page) => {
    const id = props.demo;
    if (typeof id !== 'string') {
      throw new UnknownDemoError(
        `Docs page "${page}" has a <Walkthrough> with no demo="..." prop. Name a walkthrough from src/demo/registry.ts.`,
      );
    }
    const meta = walkthroughs.get(id);
    if (meta === undefined) {
      const known = [...walkthroughs.keys()].join(', ') || 'none are registered yet';
      throw new UnknownDemoError(
        `Docs page "${page}" names demo "${id}", which is not a walkthrough in src/demo/registry.ts (${known}).`,
      );
    }
    return walkthroughMarkdown(meta);
  };
}

/** The metadata of every walkthrough entry, by demo id. A loader that fails stops the build, naming its demo. */
async function loadWalkthroughs(
  entries: readonly DemoEntry[],
): Promise<ReadonlyMap<string, DemoMeta>> {
  const walkthroughs = entries.filter((entry) => entry.kind === 'walkthrough');
  return new Map(
    await Promise.all(
      walkthroughs.map(async (entry): Promise<[string, DemoMeta]> => {
        try {
          return [entry.id, await entry.meta()];
        } catch (cause) {
          throw new Error(
            `The metadata of walkthrough "${entry.id}" failed to load; check its meta loader in src/demo/registry.ts.`,
            { cause },
          );
        }
      }),
    ),
  );
}

/** Every registered walkthrough's metadata, loaded once for the synchronous Markdown export. */
export const registeredWalkthroughs = await loadWalkthroughs(demoEntries);
