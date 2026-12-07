import { useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import {
  chartHeightStyle,
  type DemoCheckpoint,
  type DemoFile,
  type DemoScript,
  type DemoTiming,
  playCalls,
  useDemo,
  useDemoProject,
  useLiveChart,
} from '../../../demo';
import { chapterResult } from '../../../demo/react/WalkthroughIsland';
import { demoContext, specFor } from '../../../lib/studio-demo';
import {
  CREATE,
  SAMPLE_SHEET,
  SHEETS,
  UPLOAD_FILE_END_CALLS,
  UPLOAD_FILE_END_UI,
  UPLOAD_FILE_ID,
  UPLOAD_FILE_SCRIPT,
  WORKBOOK,
} from './upload-a-file';
import { UploadFilePanel } from './upload-a-file-panels';
import { chartDescription, projectForSheet, start } from './upload-a-file-project';
import { START_UI, type UploadFileUi, uiFromCheckpoint } from './upload-a-file-ui';

export type UploadFileOptions = {
  label?: string;
  autoplay?: boolean;
  timing?: Partial<DemoTiming>;
  script?: DemoScript;
};
const context = () => demoContext('upload-file', () => 1000);
const end = () => playCalls(start(), UPLOAD_FILE_END_CALLS, context());
const END: DemoCheckpoint = { calls: UPLOAD_FILE_END_CALLS, ui: UPLOAD_FILE_END_UI };
const END_UI = uiFromCheckpoint(END.ui);
const SIZES = { phone: 320, host: { narrow: 320, wide: 520 }, drawn: { narrow: 320, wide: 520 } };
export const OWN_FILE_NOTICE =
  'This demo imports its sample workbook. Try your own file in the editor.';

export function useUploadFile({
  label = UPLOAD_FILE_ID,
  autoplay = false,
  timing,
  script = UPLOAD_FILE_SCRIPT,
}: UploadFileOptions = {}) {
  const rootRef = useRef<HTMLElement | null>(null);
  const host = useRef<HTMLDivElement>(null);
  const sheet = useRef(SAMPLE_SHEET);
  const [ui, setUi] = useState<UploadFileUi>(END_UI);
  const [notice, setNotice] = useState<string | null>(null);
  const project = useDemoProject({
    start: () => projectForSheet(sheet.current),
    end,
    context,
    fieldCall: () => null,
    fieldValue: () => undefined,
  });
  const showChart = ui.screen !== 'new' && project.project.chartType !== 'table';
  const spec = useMemo(
    () => ({ ...specFor(project.project, { chromeLayout: 'subtract' }), animation: false }),
    [project.project],
  );
  const live = useLiveChart(host, showChart ? spec : null, {
    label: 'upload file',
    waitForEntrance: false,
  });
  const show = (next: UploadFileUi) => {
    setUi(next);
    setNotice(null);
  };
  const showEnd = () => {
    sheet.current = SAMPLE_SHEET;
    project.showEnd();
    show(END_UI);
  };
  const reset = () => {
    sheet.current = SAMPLE_SHEET;
    project.reset();
    show(START_UI);
  };
  const restore = async (checkpoint: DemoCheckpoint) => {
    sheet.current = SAMPLE_SHEET;
    await project.applyCheckpoint(checkpoint);
    flushSync(() => show(uiFromCheckpoint(checkpoint.ui)));
  };
  const drop = (file: DemoFile) => {
    if (
      file.name !== WORKBOOK.name ||
      file.type !== WORKBOOK.type ||
      JSON.stringify(file.rows) !== JSON.stringify(WORKBOOK.rows)
    ) {
      setNotice(OWN_FILE_NOTICE);
      return;
    }
    show({ ...START_UI, picker: true });
  };
  const player = useDemo(
    rootRef,
    script,
    {
      reset,
      showEnd,
      drop: ({ file }) => drop(file),
      applyCheckpoint: async (checkpoint) => {
        await restore(checkpoint);
        await live.settle();
      },
      settle: live.settle,
    },
    { id: UPLOAD_FILE_ID, label, autoplay, timing },
  );
  const panel = (
    <UploadFilePanel
      ui={ui}
      project={project.project}
      notice={notice ?? project.refusal}
      undoLabel={project.undoLabel}
      onUndo={project.undo}
      onScreen={(screen) => show({ ...ui, screen, picker: false })}
      onChooseFile={() => drop(WORKBOOK)}
      onOwnFile={() => setNotice(OWN_FILE_NOTICE)}
      onSheet={(name) => {
        if (SHEETS.some((sheet) => sheet.name === name))
          setUi((current) => ({ ...current, sheet: name }));
      }}
      onImport={(name) => {
        if (!SHEETS.some((sheet) => sheet.name === name)) return;
        sheet.current = name;
        project.reset();
        if (project.apply(CREATE).ok) show({ screen: 'data', picker: false, sheet: name });
      }}
      onCancel={() => setUi((current) => ({ ...current, picker: false }))}
    />
  );
  const chartState = showChart ? live.state : 'waiting';
  const drawn = chartState === 'drawn';
  const chart = (
    <section
      className="demo-stage"
      aria-label={chartDescription(showChart ? project.project : null)}
      style={{
        ...chartHeightStyle(SIZES),
        ['--demo-stacked-overflow' as string]: '0px',
      }}
    >
      <div className="demo-chart-slot" data-drawn={drawn ? '' : undefined}>
        <div ref={host} className="demo-chart demo-live" data-drawn={drawn ? '' : undefined} />
      </div>
    </section>
  );
  return {
    sizes: SIZES,
    rootRef,
    player,
    panel,
    chart,
    chartFailed: chartState === 'failed',
    showStart: (index: number) => restore(UPLOAD_FILE_SCRIPT[index].checkpoint),
    showResult: (index: number) => restore(chapterResult(UPLOAD_FILE_SCRIPT, END, index)),
    showEnd,
  };
}
