/** Each docs page as Markdown at /docs/<id>.md, linked from the page head as rel="alternate". */
import type { APIRoute, GetStaticPaths } from 'astro';
import { allPages, type PageEntry } from '../../lib/collection';
import { toMarkdownExport } from '../../lib/docs';
import { repoPages } from '../../lib/repo-docs';

export const getStaticPaths = (async () =>
  (await allPages()).map((entry) => ({
    params: { slug: entry.page.id },
    props: entry,
  }))) satisfies GetStaticPaths;

export const GET: APIRoute<PageEntry> = ({ props }) =>
  new Response(toMarkdownExport(props.page, props.body, repoPages(), props.lastUpdated), {
    headers: { 'Content-Type': 'text/markdown; charset=utf-8' },
  });
