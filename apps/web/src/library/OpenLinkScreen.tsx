/** The `#/open` screen: shows the chart a link carries and creates it when the person asks. */

import type { JSX } from 'react';

/** Props for {@link OpenLinkScreen}. */
export interface OpenLinkScreenProps {
  /** Everything after `#/open?`, undecoded. */
  parameters: string;
}

/** Shows a linked chart, or why it could not be opened. Opening a link never saves anything. */
export function OpenLinkScreen(_props: OpenLinkScreenProps): JSX.Element {
  throw new Error('not implemented');
}
