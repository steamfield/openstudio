const OPENSTUDIO_REPO = 'steamfield/openstudio';
const SURFACES = [
  'header',
  'hero',
  'footer',
  'docs',
  'blog',
  'product_block',
  'playground',
  'page',
] as const;
type Surface = (typeof SURFACES)[number];

export type OutboundProps = {
  destination: 'github';
  target_repo: typeof OPENSTUDIO_REPO;
  product: 'openstudio';
  surface: Surface;
  link_kind: 'star' | 'source';
};

type EditorEntryProps = {
  target_kind: 'editor';
  target_product: 'openstudio';
  surface: Surface;
};

function linkUrl(anchor: HTMLAnchorElement): URL | null {
  try {
    return new URL(anchor.href);
  } catch {
    return null;
  }
}

function surfaceOf(anchor: HTMLAnchorElement): Surface {
  const marked = anchor.closest('[data-track-surface]')?.getAttribute('data-track-surface');
  const surface = SURFACES.find((value) => value === marked);
  if (surface) return surface;
  if (anchor.closest('header')) return 'header';
  if (anchor.closest('footer')) return 'footer';
  const path = anchor.ownerDocument.location?.pathname;
  if (path?.startsWith('/docs')) return 'docs';
  if (path?.startsWith('/blog')) return 'blog';
  return 'page';
}

export function githubIntent(anchor: HTMLAnchorElement): OutboundProps | null {
  const url = linkUrl(anchor);
  if (!url || (url.hostname !== 'github.com' && url.hostname !== 'www.github.com')) return null;

  const [, owner, repo, section, action, next] = url.pathname.toLowerCase().split('/');
  if (!owner || !repo) return null;
  const targetRepo = `${owner}/${repo.replace(/\.git$/, '')}`;
  if (targetRepo !== OPENSTUDIO_REPO) return null;
  if (
    section === 'releases' &&
    (action === 'download' || (action === 'latest' && next === 'download'))
  ) {
    return null;
  }

  return {
    destination: 'github',
    target_repo: targetRepo,
    product: 'openstudio',
    surface: surfaceOf(anchor),
    link_kind: anchor.closest('[data-part="github-star"]') ? 'star' : 'source',
  };
}

const outboundDocs = new WeakSet<Document>();
const editorEntryDocs = new WeakSet<Document>();

function watchLinkActivations(
  doc: Document,
  watched: WeakSet<Document>,
  activate: (anchor: HTMLAnchorElement) => void,
) {
  if (watched.has(doc)) return;
  watched.add(doc);

  const onActivation = (event: MouseEvent) => {
    if (event.type === 'auxclick' && event.button !== 1) return;
    const anchor = event.target instanceof Element ? event.target.closest('a[href]') : null;
    if (anchor instanceof HTMLAnchorElement) activate(anchor);
  };
  const options = { capture: true, passive: true };
  doc.addEventListener('click', onActivation, options);
  doc.addEventListener('auxclick', onActivation, options);
}

export function watchOutboundClicks(doc: Document, send: (props: OutboundProps) => void): void {
  watchLinkActivations(doc, outboundDocs, (anchor) => {
    const props = githubIntent(anchor);
    if (props) send(props);
  });
}

export function watchEditorEntries(doc: Document, send: (props: EditorEntryProps) => void): void {
  watchLinkActivations(doc, editorEntryDocs, (anchor) => {
    const url = linkUrl(anchor);
    if (!url || url.origin !== doc.location?.origin) return;
    if (url.pathname === '/app' || url.pathname.startsWith('/app/')) {
      send({ target_kind: 'editor', target_product: 'openstudio', surface: surfaceOf(anchor) });
    }
  });
}
