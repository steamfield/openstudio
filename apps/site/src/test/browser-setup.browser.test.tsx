import '../styles/global.css';
import { expect, it } from 'vitest';

it('loads all registered page font faces before an island measures text', () => {
  const faces = [...document.fonts].filter((face) =>
    /Schibsted Grotesk Variable|Newsreader Variable|IBM Plex Mono/.test(face.family),
  );
  expect({
    variants: [
      ...new Set(
        faces.map((face) => `${face.family.replaceAll('"', '')}: ${face.weight} ${face.style}`),
      ),
    ].sort(),
    unloaded: faces
      .filter((face) => face.status !== 'loaded')
      .map((face) => `${face.family}: ${face.weight} ${face.style}`),
  }).toEqual({
    variants: [
      'IBM Plex Mono: 400 italic',
      'IBM Plex Mono: 400 normal',
      'IBM Plex Mono: 500 normal',
      'Newsreader Variable: 200 800 normal',
      'Schibsted Grotesk Variable: 400 900 normal',
    ],
    unloaded: [],
  });
});
