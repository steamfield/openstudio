/**
 * The fields beside the refine chart for the part selected on it, in the
 * editor's own labels: the Title field for the title, the axis title for an
 * axis, and Highlight for a series. The island owns every value.
 */
import { refineCopy } from '../../../landing/refine';
import { highlightedSeries, titleOf } from '../../../lib/studio-data';
import type { StudioProject } from '../../../lib/studio-demo';
import { DraftField } from '../../shared/DraftField';
import { axisTitleOf, type Draft, type Part } from './refine-states';

/** The field id of a part's text field: the title, or one axis's title. */
export function textFieldOf(part: Part): string | null {
  if (part.kind === 'title') return 'title';
  return part.kind === 'axis' ? `axis:${part.axis}` : null;
}

/** The heading over the fields, naming the selected part as the editor's inspector does. */
function partHeading(part: Part): string {
  if (part.kind === 'title') return 'Title';
  if (part.kind === 'axis') return part.axis === 'x' ? 'Horizontal axis' : 'Vertical axis';
  return part.name;
}

/** The selected part's values and reader actions. */
export type RefineFieldsProps = {
  project: StudioProject;
  selected: Part | null;
  draft: Draft | null;
  refusal: string | null;
  disabled: boolean;
  /** Stacked fields use the same labelled control shape for text and Highlight. */
  stacked: boolean;
  onDraft: (field: string, text: string) => void;
  onCommit: (field: string, text: string) => void;
  onHighlight: (series: string) => void;
};

/** The selected part's heading and fields, or a line saying what to click. */
export function RefineFields({
  project,
  selected,
  draft,
  refusal,
  disabled,
  stacked,
  onDraft,
  onCommit,
  onHighlight,
}: RefineFieldsProps) {
  if (!selected) return <p className="demo-hint">{refineCopy.nothingSelected}</p>;
  const field = textFieldOf(selected);
  const typed = draft && draft.field === field ? draft.text : null;
  return (
    <div className="demo-fields">
      <h3 className="demo-part">{partHeading(selected)}</h3>
      {field && selected.kind !== 'series' ? (
        <DraftField
          field={field}
          label={
            selected.kind === 'title'
              ? refineCopy.titleField
              : refineCopy.axisTitleField(selected.axis)
          }
          value={selected.kind === 'title' ? titleOf(project) : axisTitleOf(project, selected.axis)}
          draft={typed}
          disabled={disabled}
          error={refusal}
          onDraft={(text) => onDraft(field, text)}
          onCommit={(text) => onCommit(field, text)}
        />
      ) : null}
      {selected.kind === 'series' && stacked ? <span className="demo-label">Highlight</span> : null}
      {selected.kind === 'series' ? (
        <button
          type="button"
          className="demo-option"
          aria-pressed={highlightedSeries(project).includes(selected.name)}
          disabled={disabled}
          onClick={() => onHighlight(selected.name)}
        >
          {refineCopy.highlight(selected.name)}
        </button>
      ) : null}
    </div>
  );
}
