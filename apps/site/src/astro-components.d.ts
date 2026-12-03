// The workspace tsc checks the site's .ts and .tsx; `astro check` checks .astro.
// Tests import components to render them through Astro's container, so tsc needs
// to know what an .astro import is.
declare module '*.astro' {
  const Component: import('astro/runtime/server/index.js').AstroComponentFactory;
  export default Component;
}
