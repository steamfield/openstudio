/** The size and shape limits of an uploaded boundary file, read by the reader and its sentences. */

/** The largest file the dialog reads, in bytes (10 MB, counted as a file browser counts it). */
export const MAX_UPLOAD_BYTES = 10_000_000;

/**
 * The most shapes one upload may hold. OpenChart's map layout takes about 40 ms per thousand
 * ten-point shapes (measured in Bun on an M-series laptop: 3,200 in 0.2 s, 10,000 in 0.43 s,
 * 20,000 in 0.85 s), and every edit lays the map out again. Through the editor's built preview in
 * Chromium on the same laptop (5-point wards, Use these boundaries to first draw, then one hover):
 * 5,000 shapes drew in 0.63 s (longest task 0.33 s) and 10,000 in 1.1 s (longest 0.64 s), with a
 * hover answering in 44 ms and 23 ms. 10,000 is kept as the cap: slow to draw, quick to use.
 */
export const MAX_UPLOAD_SHAPES = 10_000;
