/** Runs every shared theme rule against files in real temporary folders. */
import { describe, expect, it } from 'bun:test';
import { describeThemeStore } from '@openstudio/library/test/describe-theme-store';
import { folders } from './fixtures';

const fixture = folders();
describeThemeStore({ describe, it, expect }, async () => fixture.open(await fixture.temp()));
