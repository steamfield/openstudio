/** Static file imports let Bun copy bundled faces and embed compiled faces. */
import { FONT_FILES } from '@openstudio/fonts';
import plexMonoMedium from '@openstudio/fonts/files/IBMPlexMono-Medium.woff2' with { type: 'file' };
import plexMonoRegular from '@openstudio/fonts/files/IBMPlexMono-Regular.woff2' with {
  type: 'file',
};
import plexMonoSemiBold from '@openstudio/fonts/files/IBMPlexMono-SemiBold.woff2' with {
  type: 'file',
};
import plexSans from '@openstudio/fonts/files/IBMPlexSans-Variable.woff2' with { type: 'file' };
import inter from '@openstudio/fonts/files/InterVariable.woff2' with { type: 'file' };
import libreFranklin from '@openstudio/fonts/files/LibreFranklin-Variable.woff2' with {
  type: 'file',
};
import lora from '@openstudio/fonts/files/Lora-Variable.woff2' with { type: 'file' };
import merriweather from '@openstudio/fonts/files/Merriweather-Variable.woff2' with {
  type: 'file',
};
import montserrat from '@openstudio/fonts/files/Montserrat-Variable.woff2' with { type: 'file' };
import newsreader from '@openstudio/fonts/files/Newsreader-Variable.woff2' with { type: 'file' };
import openSans from '@openstudio/fonts/files/OpenSans-Variable.woff2' with { type: 'file' };
import playfairDisplay from '@openstudio/fonts/files/PlayfairDisplay-Variable.woff2' with {
  type: 'file',
};
import roboto from '@openstudio/fonts/files/Roboto-Variable.woff2' with { type: 'file' };
import robotoCondensed from '@openstudio/fonts/files/RobotoCondensed-Variable.woff2' with {
  type: 'file',
};
import schibstedGrotesk from '@openstudio/fonts/files/SchibstedGrotesk-Variable.woff2' with {
  type: 'file',
};
import sourceSans3 from '@openstudio/fonts/files/SourceSans3-Variable.woff2' with { type: 'file' };
import sourceSerif4 from '@openstudio/fonts/files/SourceSerif4-Variable.woff2' with {
  type: 'file',
};

// Bundles rename the files, so each face is matched by its source file name.
const paths: Record<string, string> = {
  'InterVariable.woff2': inter,
  'IBMPlexMono-Regular.woff2': plexMonoRegular,
  'IBMPlexMono-Medium.woff2': plexMonoMedium,
  'IBMPlexMono-SemiBold.woff2': plexMonoSemiBold,
  'IBMPlexSans-Variable.woff2': plexSans,
  'LibreFranklin-Variable.woff2': libreFranklin,
  'Lora-Variable.woff2': lora,
  'Merriweather-Variable.woff2': merriweather,
  'Montserrat-Variable.woff2': montserrat,
  'Newsreader-Variable.woff2': newsreader,
  'OpenSans-Variable.woff2': openSans,
  'PlayfairDisplay-Variable.woff2': playfairDisplay,
  'Roboto-Variable.woff2': roboto,
  'RobotoCondensed-Variable.woff2': robotoCondensed,
  'SchibstedGrotesk-Variable.woff2': schibstedGrotesk,
  'SourceSans3-Variable.woff2': sourceSans3,
  'SourceSerif4-Variable.woff2': sourceSerif4,
};

export const FONT_FACES = FONT_FILES.map((face) => {
  const path = paths[face.file];
  if (!path) throw new Error(`No bundled file is imported for the font ${face.file}.`);
  return { ...face, path };
});
