/**
 * The exact frame one social target draws: the export spec at its logical size, the raster
 * density that turns it into the target's pixels, and where that raster sits in the final image
 * (RFC 30, "Layout and raster experiment").
 */
import { resolveTheme, type ThemeConfig } from '@opendata-ai/openchart-core';
import { ProjectFormatError } from './errors';
import { DEFAULT_IMAGE_OPTIONS, imageSpec, MAX_CANVAS_AREA } from './export-options';
import { readSocialTarget, type SocialTarget, socialGeometry } from './social-sizes';
import { type SupportedSpec, tableOf } from './spec-kind';

/** One target's drawing, ready to mount and rasterize. */
export interface SocialFrame {
  /** The spec to mount: a clone of the source at the logical size, with `chromeLayout: 'subtract'`. */
  spec: SupportedSpec;
  /** Logical CSS width the spec is laid out at; may be fractional. */
  width: number;
  /** Logical CSS height the spec is laid out at; may be fractional. */
  height: number;
  /** Raster scale from logical CSS pixels to output pixels; may be fractional. */
  density: number;
  /** Horizontal offset of the rasterized chart in the final image, in output pixels. */
  left: number;
  /** Vertical offset of the rasterized chart in the final image, in output pixels. */
  top: number;
}

/** Logical widths above this get the larger type the wide recipes were measured with. */
const TYPE_FLOOR_FROM_WIDTH = 450;

/** The size a ten pixel tick has on a 390 px wide phone screen showing the whole frame. */
const TICK_ON_PHONE = 10;
const PHONE_WIDTH = 390;

/**
 * Resolves the frame `target` draws from an already resolved `source`. Never mutates `source`.
 * @throws {ProjectFormatError} For a table, an unknown or altered target, or a raster the
 * browser canvas cannot hold.
 */
export function socialFrame(source: SupportedSpec, target: SocialTarget): SocialFrame {
  const checked = readSocialTarget(target);
  if (tableOf(source)) throw new ProjectFormatError('Social sizes are for charts and maps only.');
  const geometry = socialGeometry(checked);
  const innerWidth = Math.round(geometry.width * geometry.density);
  const innerHeight = Math.round(geometry.height * geometry.density);
  refuseOversized(checked, innerWidth, innerHeight, geometry);
  const width = logicalLength(innerWidth, geometry.density, geometry.width);
  const height = logicalLength(innerHeight, geometry.density, geometry.height);
  const drawing = withTypeFloors(imageSpec(source, DEFAULT_IMAGE_OPTIONS), width);
  return {
    spec: { ...drawing, width, height, chromeLayout: 'subtract' },
    width,
    height,
    density: geometry.density,
    left: geometry.left,
    top: geometry.top,
  };
}

/**
 * Refuses a chart raster that would not fit the final image or a canvas.
 * @throws {ProjectFormatError} Naming the target and the sizes involved.
 */
function refuseOversized(
  target: SocialTarget,
  innerWidth: number,
  innerHeight: number,
  { left, top }: { left: number; top: number },
): void {
  if (left + innerWidth > target.width || top + innerHeight > target.height)
    throw new ProjectFormatError(
      `${target.name} places a ${innerWidth} by ${innerHeight} chart outside its ${target.width} by ${target.height} frame.`,
    );
  if (innerWidth * innerHeight > MAX_CANVAS_AREA || target.width * target.height > MAX_CANVAS_AREA)
    throw new ProjectFormatError(`${target.name} is too large for this browser to draw.`);
}

/**
 * The logical length whose product with `density` truncates to exactly `pixels`, as a canvas
 * truncates its width and height. Dividing and multiplying back can land one step below the
 * integer, which would drop a pixel row, so it steps up to the next representable number.
 * @throws {ProjectFormatError} When no nearby length reaches the pixel count.
 */
function logicalLength(pixels: number, density: number, approximate: number): number {
  let length = approximate;
  for (let step = 0; step < 4; step++) {
    if (Math.trunc(length * density) === pixels) return length;
    length = nextUp(length);
  }
  throw new ProjectFormatError(`No layout size draws ${pixels} pixels at ${density}x.`);
}

/** The smallest double above a positive finite `value`. */
function nextUp(value: number): number {
  const float = new Float64Array([value]);
  const bits = new BigUint64Array(float.buffer);
  bits[0] += 1n;
  return float[0];
}

/**
 * Raises the theme's type to the lower bounds the wide recipes were measured with, so ticks
 * still read at about ten pixels when the whole frame is shown on a phone. Larger authored sizes
 * are kept. An unauthored tick size is written even when it already meets the floor, because
 * OpenChart shrinks an automatic category-axis tick by a pixel to fit its labels.
 */
function withTypeFloors(spec: SupportedSpec, width: number): SupportedSpec {
  if (width <= TYPE_FLOOR_FROM_WIDTH) return spec;
  const axisTick = Math.ceil((TICK_ON_PHONE * width) / PHONE_WIDTH);
  const floors = {
    axisTick,
    small: Math.max(12, Math.round(0.8 * axisTick)),
    endpointLabel: Math.max(13, Math.round(0.84 * axisTick)),
    title: Math.max(24, Math.round(0.042 * width)),
  };
  const theme: ThemeConfig = spec.theme ?? {};
  const resolved = resolveTheme(theme).fonts.sizes;
  const automaticTick = theme.fonts?.sizes?.axisTick === undefined;
  const raised = Object.fromEntries(
    Object.entries(floors).filter(([key, floor]) => {
      const size = resolved[key as keyof typeof floors];
      return floor > size || (key === 'axisTick' && automaticTick && floor === size);
    }),
  );
  if (Object.keys(raised).length === 0) return spec;
  return {
    ...spec,
    theme: { ...theme, fonts: { ...theme.fonts, sizes: { ...theme.fonts?.sizes, ...raised } } },
  };
}
