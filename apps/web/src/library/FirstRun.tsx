/** The empty library's starting surface: the shared chart intake, drawn compact in place. */

import { ChartIntake } from './ChartIntake';

/** Offers intake directly in the library while it holds no chart outside Examples. */
export function FirstRun() {
  return (
    <section className="grid w-full min-w-0 max-w-276 gap-6 pb-6">
      <ChartIntake first />
    </section>
  );
}
