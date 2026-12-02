/** Bun's file loader returns a path for each bundled font. */
declare module '@openstudio/fonts/files/*.woff2' {
  const path: string;
  export default path;
}
