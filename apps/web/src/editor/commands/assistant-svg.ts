/**
 * Turns the engine's SVG into markup the editor assistant reads as text: only what draws stays.
 * Scripts, embedded HTML, metadata, comments, data and most accessibility attributes, embedded fonts
 * and every reference outside the document are removed. A social drawing is placed on its theme
 * background at the frame's offset, at the target's pixel size, as the PNG is.
 */
import type { SocialFrame } from '@openstudio/core/social-frame';
import type { SocialTarget } from '@openstudio/core/social-sizes';

const SVG_NS = 'http://www.w3.org/2000/svg';

/** Elements that never draw, or that could run code or carry HTML. */
const DROPPED_ELEMENTS = 'script, foreignObject, metadata, title, desc, iframe, audio, video';

/** Attributes that carry no drawing. `aria-label` stays: it names a mark, such as a map region. */
const NONVISUAL_ATTRIBUTE = /^(on|data-)|^aria-(?!label$)|^(role|tabindex|focusable)$/iu;

/** A CSS `url()` whose target is not a fragment of this document. */
const OUTSIDE_URL = /url\(\s*(?!['"]?#)[^)]*\)/giu;

/**
 * The SVG's markup with only what draws: no scripts, embedded HTML, metadata, comments,
 * nonvisual attributes, `@font-face` rules, or links and URLs outside the document. The root gets
 * `size` as its width and height when the engine left them to the page.
 * @throws {Error} When `svg` is not well-formed SVG.
 */
export function readableSvg(svg: string, size: { width: number; height: number }): string {
  const root = parsedSvg(svg);
  if (!root.hasAttribute('width')) root.setAttribute('width', String(size.width));
  if (!root.hasAttribute('height')) root.setAttribute('height', String(size.height));
  cleanTree(root);
  return new XMLSerializer().serializeToString(root);
}

/**
 * The social target's SVG: `frameSvg`, the engine's drawing of the frame at its logical size,
 * placed on `background` at the frame's offset and scaled by its density, at the target's pixel
 * size, cleaned as {@link readableSvg} cleans it.
 * @throws {Error} When `frameSvg` is not well-formed SVG.
 */
export function socialSvg(
  frameSvg: string,
  frame: SocialFrame,
  target: SocialTarget,
  background: string,
): string {
  const chart = parsedSvg(frameSvg);
  if (!chart.hasAttribute('viewBox'))
    chart.setAttribute('viewBox', `0 0 ${frame.width} ${frame.height}`);
  const placement = {
    x: frame.left,
    y: frame.top,
    width: frame.width * frame.density,
    height: frame.height * frame.density,
  };
  for (const [name, value] of Object.entries(placement)) chart.setAttribute(name, String(value));
  const outer = document.createElementNS(SVG_NS, 'svg');
  outer.setAttribute('xmlns', SVG_NS);
  outer.setAttribute('width', String(target.width));
  outer.setAttribute('height', String(target.height));
  outer.setAttribute('viewBox', `0 0 ${target.width} ${target.height}`);
  const fill = document.createElementNS(SVG_NS, 'rect');
  fill.setAttribute('width', '100%');
  fill.setAttribute('height', '100%');
  fill.setAttribute('fill', background);
  outer.append(fill, chart);
  cleanTree(outer);
  return new XMLSerializer().serializeToString(outer);
}

/** @throws {Error} When `svg` does not parse to an `<svg>` root. */
function parsedSvg(svg: string): SVGSVGElement {
  const parsed = new DOMParser().parseFromString(svg, 'image/svg+xml');
  const root = parsed.documentElement;
  if (
    parsed.querySelector('parsererror') ||
    root.localName !== 'svg' ||
    root.namespaceURI !== SVG_NS
  )
    throw new Error('The chart exported markup that is not SVG.');
  return root as unknown as SVGSVGElement;
}

/** Removes everything {@link readableSvg} leaves out, in place. */
function cleanTree(root: Element): void {
  for (const element of root.querySelectorAll(DROPPED_ELEMENTS)) element.remove();
  removeComments(root);
  for (const element of [root, ...root.querySelectorAll('*')]) {
    cleanAttributes(element);
    if (element.localName === 'style') element.textContent = drawingCss(element.textContent ?? '');
  }
  for (const element of root.querySelectorAll('image'))
    if (!element.hasAttribute('href')) element.remove();
}

function removeComments(root: Element): void {
  const walker = root.ownerDocument.createTreeWalker(root, NodeFilter.SHOW_COMMENT);
  const comments: Node[] = [];
  while (walker.nextNode()) comments.push(walker.currentNode);
  for (const comment of comments) comment.parentNode?.removeChild(comment);
}

function cleanAttributes(element: Element): void {
  for (const { name, value } of [...element.attributes]) {
    const link = name === 'href' || name === 'xlink:href' || name === 'src';
    if (
      NONVISUAL_ATTRIBUTE.test(name) ||
      (link && !value.trim().startsWith('#')) ||
      (name === 'style' && value.search(OUTSIDE_URL) !== -1)
    )
      element.removeAttribute(name);
  }
}

/** A stylesheet without `@font-face` blocks, `@import` rules or URLs outside the document. */
function drawingCss(css: string): string {
  return css
    .replace(/@font-face\s*\{[^}]*\}/giu, '')
    .replace(/@import[^;]*;/giu, '')
    .replace(OUTSIDE_URL, 'none');
}
