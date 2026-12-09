/**
 * Pure functions over the published pages for the docs home: the row of areas
 * with their page counts, and the links of the steps beside the lead chart.
 * A step that names a page no one published fails the build here, so a renamed
 * page never leaves a dead link on the home.
 */
import { docsAreas } from '../../../config';
import { AREA_AUDIENCE, docHref, docsNav } from '../../../lib/docs';
import type { AreaId, DocPage, NavItem } from '../../../lib/docs-types';
import type { LeadStep } from './home-copy';

/** Thrown at build time when the docs home names a page that does not exist. */
export class DocsHomeError extends Error {
  override name = 'DocsHomeError';
}

/** One area in the row under the lead figure: its name, page count and who it is for. */
export type AreaSummary = {
  id: AreaId;
  label: string;
  count: number;
  audience: string;
  /** The area's heading lower on the page. */
  href: string;
};

/** Every area that has pages, in `docsAreas` order, with how many pages it holds. */
export function areaSummaries(pages: readonly DocPage[]): AreaSummary[] {
  return docsAreas.flatMap((area) => {
    const count = docsNav(pages, area.id).reduce((total, s) => total + s.items.length, 0);
    return count === 0
      ? []
      : [
          {
            id: area.id,
            label: area.label,
            count,
            audience: AREA_AUDIENCE[area.id],
            href: `#area-${area.id}`,
          },
        ];
  });
}

/** A lead step with the link to the page that teaches it. */
export type StepLink = { text: string; link: NavItem };

/**
 * Each step with a link labelled as the sidebar labels its page.
 * @throws {DocsHomeError} Naming the id when a step's page does not exist.
 */
export function stepLinks(pages: readonly DocPage[], steps: readonly LeadStep[]): StepLink[] {
  return steps.map(({ text, page: id }) => {
    const page = pages.find((candidate) => candidate.id === id);
    if (!page) {
      throw new DocsHomeError(
        `The docs home links the step "${text}" to "${id}", but no docs page has that id. Fix LEAD_STEPS in src/components/docs/home/home-copy.ts.`,
      );
    }
    return { text, link: { id, label: page.sidebarLabel ?? page.title, href: docHref(id) } };
  });
}
