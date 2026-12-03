/**
 * The publish section's downloads as static files: the PNG, SVG and CSV that
 * `publishDownloads` makes for the section's chart at build time, each at the
 * name the editor would give it (`imageFileName`), such as
 * /downloads/longer-lives-persistent-gaps.png.
 */
import type { APIRoute, GetStaticPaths } from 'astro';
import { PUBLISH_SAMPLE } from '../../landing/publish';
import { sampleProject } from '../../lib/studio-demo';
import { type DownloadFile, publishDownloads } from '../../lib/studio-export';

export const getStaticPaths = (async () => {
  const files = await publishDownloads(sampleProject(PUBLISH_SAMPLE));
  return files.map((file) => ({ params: { file: file.fileName }, props: { file } }));
}) satisfies GetStaticPaths;

/** The file's bytes, typed so a browser opening the URL directly shows or saves it correctly. */
export const GET: APIRoute<{ file: DownloadFile }> = ({ props }) =>
  new Response(props.file.bytes, { headers: { 'Content-Type': props.file.contentType } });
