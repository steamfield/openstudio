/** Wires MSW only for the normal browser project; DevTools interception stays native. */
import { wireBrowserNetwork } from './network';

wireBrowserNetwork();
