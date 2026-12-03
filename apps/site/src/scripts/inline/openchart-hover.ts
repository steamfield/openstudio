/**
 * The style OpenChart writes into a chart it makes editable (the refine and
 * annotate demos): the hover outline on a part a reader can select. The page
 * doesn't need it, since OpenChart's stylesheet (loaded in pages/index.astro)
 * has the same rule, but the browser blocks an inline style the CSP doesn't
 * hash and logs the refusal, so the page allows this exact text by its hash
 * (tryopendata/openchart#169). A browser test checks it against what the
 * engine writes, so an OpenChart upgrade that changes the rule fails there.
 */
export const openchartHoverStyle = `
.oc-editable-hover:not([data-axis]) {
  outline: 1.5px solid var(--oc-editable-hover, rgba(79, 70, 229, 0.35));
  outline-offset: 2px;
  border-radius: 2px;
}
`;
