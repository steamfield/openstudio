/**
 * The Publish card a signed-out demo visitor sees: publishing needs an account, so it offers
 * Request access, the self-hosting docs and, when this browser remembers one, their own request.
 */
import type { JSX } from 'react';
import { rememberedRequest } from '../../store/demo-mode';
import { Section, type SectionProps } from '../../ui';

const LINK_CLASSES = 'type-body-strong text-accent underline focus-visible:focus-ring';

/** Explains why the visitor can't publish and links to the two ways forward. */
export function DemoAccessCard({
  focusRequest,
}: {
  focusRequest?: SectionProps['focusRequest'];
}): JSX.Element {
  const request = rememberedRequest();
  return (
    <Section title="Publish" meta="Needs an account" focusRequest={focusRequest}>
      <p className="type-body text-ink-2">
        Publishing needs an account. Request access, or run OpenStudio yourself.
      </p>
      <p className="type-caption text-muted">
        Your charts stay in this browser. After you sign in, you choose which ones to move to your
        account.
      </p>
      <div className="flex flex-wrap items-center gap-4">
        <a className={LINK_CLASSES} href="/request-access">
          Request access
        </a>
        {request && (
          <a className={LINK_CLASSES} href={request}>
            Check request
          </a>
        )}
        <a className={LINK_CLASSES} href="/docs/self-hosting/docker/">
          Run OpenStudio
        </a>
      </div>
    </Section>
  );
}
