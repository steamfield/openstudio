/** llms-full.txt: every docs page's Markdown export in one file, for agents. */
import type { APIRoute } from 'astro';
import { allPages } from '../lib/collection';
import { llmsFull } from '../lib/docs';
import { repoPages } from '../lib/repo-docs';

export const GET: APIRoute = async () =>
  new Response(llmsFull(await allPages(), repoPages()), {
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  });
