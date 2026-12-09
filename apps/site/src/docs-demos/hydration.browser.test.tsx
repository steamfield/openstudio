import { hydrateRoot } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
import { expect, it, onTestFinished } from 'vitest';
import { page } from 'vitest/browser';
import { demoEntries } from '../demo/registry';
import CheckColumns from './add-data/check-columns/CheckColumns';
import FindPublicData from './add-data/find-public-data/FindPublicData';
import PasteATable from './add-data/paste-a-table/PasteATable';
import ShapeYourData from './add-data/shape-your-data/ShapeYourData';
import UploadAFile from './add-data/upload-a-file/UploadAFile';
import AskTheAssistant from './assistant/ask-the-assistant/AskTheAssistant';
import FirstChart from './get-started/FirstChart';
import AxesLabelsSorting from './make-the-chart/axes-labels-sorting/AxesLabelsSorting';
import ChooseAChartType from './make-the-chart/choose-a-chart-type/ChooseAChartType';
import HighlightAndColor from './make-the-chart/highlight-and-color/HighlightAndColor';
import MakeAMap from './make-the-chart/maps/MakeAMap';
import NotesAndText from './make-the-chart/notes-and-text/NotesAndText';
import Tables from './make-the-chart/tables/Tables';
import EmbedOnYourSite from './share/embed-on-your-site/EmbedOnYourSite';
import ExportAnImage from './share/export-an-image/ExportAnImage';
import UseATheme from './style/use-a-theme/UseATheme';
import '../styles/global.css';

const ISLANDS = {
  FirstChart,
  PasteATable,
  UploadAFile,
  FindPublicData,
  CheckColumns,
  ShapeYourData,
  AxesLabelsSorting,
  NotesAndText,
  Tables,
  MakeAMap,
  AskTheAssistant,
  EmbedOnYourSite,
  ExportAnImage,
  UseATheme,
  HighlightAndColor,
  ChooseAChartType,
};
const walkthroughs = demoEntries.filter(({ kind }) => kind === 'walkthrough');

it('covers every registered walkthrough island', () => {
  expect(Object.keys(ISLANDS).sort()).toEqual(walkthroughs.map(({ island }) => island).sort());
});

// Hydration is the boundary: the server frame must hold the live renderer's room.
it.each(
  Object.values(ISLANDS).flatMap((Island) =>
    [1280, 800, 390].map((width) => ({ Island, name: Island.name, width })),
  ),
)('$name reserves its frame before hydration at $width px', async ({ Island, width }) => {
  await page.viewport(width, 900);
  const container = document.createElement('div');
  container.innerHTML = renderToString(<Island />);
  document.body.append(container);
  const frame = page
    .getByRole('group', { name: /^Walkthrough:/, includeHidden: true })
    .getByRole('region', { name: 'Chart', exact: true, includeHidden: true })
    .element();
  const before = frame.getBoundingClientRect().height;
  expect(before).toBeGreaterThan(0);
  const hydrated = hydrateRoot(container, <Island />);
  onTestFinished(() => {
    hydrated.unmount();
    container.remove();
  });
  const chart = page.getByRole('region', { name: 'Chart', exact: true });
  await expect
    .poll(() =>
      [...chart.element().querySelectorAll('svg, table')].some((node) =>
        node.checkVisibility({ visibilityProperty: true }),
      ),
    )
    .toBe(true);
  expect(frame.getBoundingClientRect().height).toBe(before);
});
