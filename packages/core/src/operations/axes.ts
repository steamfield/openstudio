/** Cartesian axis identities and their names in operation messages. */

/** Supported Cartesian axes. @throws Never. */
export const AXES = ['x', 'y'] as const;
/** Axis names in history and refusal sentences. @throws Never. */
export const AXIS_NAMES = { x: 'horizontal axis', y: 'vertical axis' };
/** A Cartesian axis. @throws Never. */
export type Axis = (typeof AXES)[number];
