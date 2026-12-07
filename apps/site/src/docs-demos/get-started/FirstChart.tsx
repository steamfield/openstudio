/**
 * W1 "Make your first chart" as an island. Phase 1 lays the hook's parts out
 * in the landing desk's frame with a plain chapter list; phase 2 swaps the body
 * for `<WalkthroughIsland demoId=... title=... {...useFirstChart()} />`.
 *
 * DemoFrame itself can't take the parts: it draws its own chart host and Undo
 * button, which the hook's `chart` and `panel` already carry.
 */
import { DemoControl, DemoPointer } from '../../demo';
import { FIRST_CHART_TITLE } from './first-chart';
import { type FirstChartOptions, useFirstChart } from './use-first-chart';
import '../../demo/styles/demo-desk.css';
import '../../demo/editor-look/editor-look.css';

export default function FirstChart(options: FirstChartOptions) {
  const label = options.label ?? FIRST_CHART_TITLE;
  const { player, panel, chart } = useFirstChart(options);
  const { chapters, chapterIndex, seek } = player;
  return (
    <section aria-label={label} className="demo-desk">
      {chart}
      <div className="demo-panel">
        {panel}
        <DemoControl player={player} />
      </div>
      <nav aria-label={`${label} chapters`} className="demo-footer" data-demo-control="">
        <button
          type="button"
          disabled={chapterIndex === 0}
          onClick={() => void seek(chapterIndex - 1)}
        >
          Back
        </button>
        <button
          type="button"
          disabled={chapterIndex === chapters.length - 1}
          onClick={() => void seek(chapterIndex + 1)}
        >
          Next
        </button>
        <ol>
          {chapters.map(({ caption }, index) => (
            <li key={caption}>
              <button
                type="button"
                aria-current={chapterIndex === index ? 'step' : undefined}
                onClick={() => void seek(index)}
              >
                {caption}
              </button>
            </li>
          ))}
        </ol>
      </nav>
      <DemoPointer player={player} />
    </section>
  );
}

export { useFirstChart };
