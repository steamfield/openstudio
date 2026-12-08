/** Presents the configured address and the address used for this request. */
import type { SystemStatus } from '../../accounts/api';
import { Notice } from '../../ui';
import { SystemSection } from './SystemSection';

/** Explains mismatched public URLs without inferring the browser's proxy address. */
export function AddressSection({ url }: { url: SystemStatus['url'] }) {
  const same = url.configured === url.current;
  return (
    <SystemSection
      title="Address"
      help="The configured public URL comes from OPENSTUDIO_PUBLIC_URL."
    >
      <dl className="grid grid-cols-2 gap-x-4 gap-y-2">
        <dt>Configured</dt>
        <dd className="type-data">{url.configured}</dd>
        <dt>In use by this page</dt>
        <dd className={`type-data ${same ? '' : 'text-warning'}`}>{url.current}</dd>
      </dl>
      {same ? (
        <p className="type-caption text-muted">Same as configured.</p>
      ) : (
        <Notice tone="warning" title="This page is open at a different address">
          Invite and reset links, and sign-in, use {url.configured}. Open the server there, or set
          OPENSTUDIO_PUBLIC_URL to the address people use and restart it.
        </Notice>
      )}
    </SystemSection>
  );
}
