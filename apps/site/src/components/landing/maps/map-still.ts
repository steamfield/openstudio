/**
 * Makes a build-time map still fit to put inline in the landing page. OpenChart's static map
 * renderer writes its theme into a `<style>` element in the SVG, where chart stills carry theirs
 * in attributes. The page's content security policy blocks an inline `<style>` it hasn't hashed,
 * and the build's HTML checks can't read one inside an SVG, so the still's root rules (the theme's
 * custom properties) move onto the SVG's own style attribute and the element goes; the class
 * rules it held are the same ones OpenChart's stylesheet, loaded on the landing page, applies.
 * The boundaries are redrawn on the pixel grid (compact-paths.ts). Pure; build time only.
 */
import { compactPaths } from './compact-paths';

/** Thrown when the renderer's output no longer has the shape this module expects. */
export class MapStillError extends Error {
  override name = 'MapStillError';
}

/** The declarations of every rule in `css` whose selectors all name the SVG root `#id`. */
function rootDeclarations(css: string, id: string): string {
  const root = new RegExp(`^svg\\.[\\w-]+#${id}$`);
  return [...css.matchAll(/([^{}]+)\{([^}]*)\}/g)]
    .filter(([, selectors = '']) =>
      selectors.split(',').every((selector) => root.test(selector.trim())),
    )
    .map(([, , declarations = '']) => declarations.trim().replace(/;?$/, ';'))
    .join(' ');
}

/**
 * `svg`, a static map render, with its `<style>` element folded into the root's style attribute
 * and its boundaries compacted.
 * @throws {MapStillError} When the render has no root id or no style element to fold, which
 * means OpenChart's output changed and the still needs looking at again.
 */
export function mapStill(svg: string): string {
  const id = svg.match(/^<svg\b[^>]*\bid="([^"]+)"/)?.[1];
  const style = svg.match(/<style>([^<]*)<\/style>/);
  if (!id || !style)
    throw new MapStillError('The static map render has no root id or style element to fold.');
  const declarations = rootDeclarations(style[1] ?? '', id).replaceAll('"', "'");
  const folded = svg
    .replace(style[0], '')
    .replace(/^(<svg\b[^>]*\bstyle=")([^"]*)"/, (_, open: string, own: string) => {
      return `${open}${own.trim().replace(/;?$/, ';')} ${declarations}"`;
    });
  return compactPaths(folded);
}
