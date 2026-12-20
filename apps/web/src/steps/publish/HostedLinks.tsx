/**
 * What a published chart offers once it is live: the public link, the server's three embed
 * codes, a notice when the iframe height moved, and the versions the server keeps.
 */
import type { PublishStatus } from '@openstudio/library/publishing';
import { type JSX, useState } from 'react';
import { CodeBlock, Field, Notice, Segmented } from '../../ui';

type SnippetKind = keyof NonNullable<PublishStatus['snippets']>;

const SNIPPET_OPTIONS: { value: SnippetKind; label: string }[] = [
  { value: 'responsive', label: 'Responsive' },
  { value: 'iframe', label: 'Iframe' },
  { value: 'image', label: 'Image link' },
];

const SNIPPET_HELP: Record<SnippetKind, string> = {
  responsive: 'The chart sizes itself to the article.',
  iframe: 'An iframe keeps a fixed height. Use Responsive if your site allows scripts.',
  image: 'A picture of the chart that links to the public page, for places that allow no code.',
};

const publishedTime = new Intl.DateTimeFormat(undefined, {
  dateStyle: 'medium',
  timeStyle: 'short',
});

/** A publication moment as a `<time>` element, read the way the author's locale writes it. */
export function PublishedTime({ at }: { at: number }): JSX.Element {
  return <time dateTime={new Date(at).toISOString()}>{publishedTime.format(at)}</time>;
}

/** The versions the server still serves, newest first, each with a link to view it. */
function VersionList({ publication }: { publication: PublishStatus }): JSX.Element {
  return (
    <section aria-label="Versions" className="grid gap-1">
      <h3 className="type-label-strong text-ink">Versions</h3>
      <ul className="grid gap-1">
        {publication.versions.map((edition) => (
          <li key={edition.version} className="type-body flex items-center gap-2">
            <span className="grow">
              Version {edition.version}, <PublishedTime at={edition.createdAt} />
            </span>
            <a
              href={edition.url}
              target="_blank"
              rel="noreferrer"
              aria-label={`View version ${edition.version}`}
              className="text-accent underline focus-visible:focus-ring"
            >
              View
            </a>
            {edition.version === publication.version && (
              <span className="type-caption text-muted">Live</span>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

/** The links and embed codes of a live publication, exactly as the server wrote them. */
export function HostedLinks({
  publication,
}: {
  publication: PublishStatus & { url: string };
}): JSX.Element {
  const [kind, setKind] = useState<SnippetKind>('responsive');
  const { snippets } = publication;
  return (
    <div className="grid gap-3">
      <a
        href={publication.url}
        target="_blank"
        rel="noreferrer"
        className="type-body text-accent underline focus-visible:focus-ring"
      >
        View published chart
      </a>
      <CodeBlock title="Public link" code={publication.url} />
      {snippets && (
        <>
          <Field label="Code" layout="stack">
            <Segmented label="Code" value={kind} options={SNIPPET_OPTIONS} onChange={setKind} />
          </Field>
          <CodeBlock title="Embed code" code={snippets[kind]} language="xml" />
          <p className="type-caption text-muted">{SNIPPET_HELP[kind]}</p>
        </>
      )}
      {publication.heightChanged && (
        <Notice tone="warning" title="The chart’s height changed in this version.">
          Pages that use the iframe code keep the old height. Copy the iframe code again for them.
        </Notice>
      )}
      {publication.versions.length > 0 && <VersionList publication={publication} />}
    </div>
  );
}
