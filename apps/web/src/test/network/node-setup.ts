/** Vitest setup file for the `web-node` project: wires the shared faked network for Node tests. */
import { wireNodeNetwork } from '@openstudio/test-network/node';

wireNodeNetwork();
