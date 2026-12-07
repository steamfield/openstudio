/** Public runtime API for islands. Pure metadata imports ./authoring instead. */
export type {
  DemoController,
  DemoEvent,
  DemoHandlers,
  DemoStatus,
} from './player/controller';
export { DemoTargetError, resolveTarget } from './player/resolve-target';
export {
  type DemoDragging,
  DemoSettleError,
  type DemoSettling,
  type DemoTyping,
  INERT_SELECTOR,
  PRESSED_ATTRIBUTE,
  type RunIsland,
} from './player/run-script';
export {
  chapter,
  click,
  compileScript,
  DEFAULT_TIMING,
  type DemoChapter,
  type DemoCheckpoint,
  type DemoFile,
  type DemoOffset,
  type DemoScript,
  type DemoStep,
  type DemoTarget,
  type DemoTimeline,
  type DemoTiming,
  describeTarget,
  drag,
  dropFile,
  hover,
  move,
  paste,
  scrollWithin,
  settle,
  type TimedStep,
  type,
  wait,
} from './player/script';
export { whenEntranceEnded } from './player/stage';
export { DemoControl } from './react/DemoControl';
export { DemoDesk, type DemoDeskProps } from './react/DemoDesk';
export { DemoPointer } from './react/DemoPointer';
export {
  type ChartHeights,
  type ChartSizes,
  chartHeightStyle,
  demoStills,
  STILL_WIDTHS,
  type StillId,
  type StillSize,
} from './react/demo-stills';
export {
  boxAroundPoint,
  boxWithin,
  type PartTarget,
  PartTargets,
  type TargetBox,
} from './react/part-targets';
export { LIVE_UNAVAILABLE_TEXT, NO_SCRIPT_TEXT, StillNote } from './react/StillNote';
export {
  COARSE_POINTER_QUERY,
  type DemoOptions,
  type DemoPlayer,
  useDemo,
} from './react/use-demo';
export { useHydrated } from './react/use-hydrated';
export {
  type LiveChart,
  type LiveChartOptions,
  type LiveChartState,
  useLiveChart,
} from './react/use-live-chart';
export { useMeasuredStage } from './react/use-measured-stage';
export { useMediaQuery } from './react/use-media-query';
export { useMotionTools } from './react/use-motion-tools';
export {
  type DemoHistory,
  DemoScriptError,
  type OperationContext,
  playCalls,
  type RecordResult,
  record,
  recordStep,
  redo,
  redoLabel,
  startHistory,
  undo,
  undoLabel,
} from './state/demo-history';

// Site-written editor lookalikes.

export { CheckRow, type CheckRowProps } from './editor-look/CheckRow';
export { ColumnHeader, type ColumnHeaderProps } from './editor-look/ColumnHeader';
export { ColumnNotice } from './editor-look/ColumnNotice';
export { DatasetDetail, type DatasetDetailProps } from './editor-look/DatasetDetail';
export { DraftField, type DraftFieldProps } from './editor-look/DraftField';
export { Dropzone, type DropzoneProps } from './editor-look/Dropzone';
export { EmbedPanel, type EmbedPanelProps } from './editor-look/EmbedPanel';
export { FilterDialog, type FilterDialogProps, type FilterDraft } from './editor-look/FilterDialog';
export { ImportDialog, type ImportDialogProps } from './editor-look/ImportDialog';
export { InspectorPanel, type InspectorPanelProps } from './editor-look/InspectorPanel';
export { PasteBox, type PasteBoxProps } from './editor-look/PasteBox';
export { RadioRow, type RadioRowProps } from './editor-look/RadioRow';
export { RecipeList, type RecipeListProps } from './editor-look/RecipeList';
export { SearchPanel, type SearchPanelProps } from './editor-look/SearchPanel';
export { SegmentedRow, type SegmentedRowProps } from './editor-look/SegmentedRow';
export {
  SelectRow,
  type SelectRowOption,
  type SelectRowProps,
} from './editor-look/SelectRow';
export { SheetPicker, type SheetPickerProps } from './editor-look/SheetPicker';
export { ShowAsRow, type ShowAsRowProps } from './editor-look/ShowAsRow';
export { SuggestionRow } from './editor-look/SuggestionRow';
export { SwitchRow, type SwitchRowProps } from './editor-look/SwitchRow';
export { type TabEntry, type TabIds, Tabs, type TabsProps, useTabIds } from './editor-look/Tabs';
export { ThemeList, type ThemeListProps } from './editor-look/ThemeList';
export { ToolButtons, type ToolButtonsProps } from './editor-look/ToolButtons';
export { TypeGrid, type TypeGridProps, type TypeTile } from './editor-look/TypeGrid';
export {
  NOTHING_TO_UNDO,
  UndoButton,
  type UndoButtonProps,
  undoText,
} from './editor-look/UndoButton';
export { WalkthroughHistoryButton } from './editor-look/WalkthroughHistoryButton';
export type { DemoCaption } from './player/caption';
export { watchReaderInput } from './player/controller';
export type { StepOptions } from './player/script';
export { DemoFrame, type DemoFrameProps } from './react/DemoFrame';
export { DemoPlaybar } from './react/DemoPlaybar';
export { DemoStill, type DemoStillProps } from './react/DemoStill';
export { compactSpec, compactTitle, legendForEndLabels } from './react/pinned-chart/compact-spec';
export { PinnedChart, usePinnedChartHeight } from './react/pinned-chart/PinnedChart';
export { PINNED_KEYBOARD_SETTLE_MS } from './react/pinned-chart/pinned-focus';
export { reportDemo } from './react/report-demo';
export { StepList, type StepListProps } from './react/StepList';
export type { DemoDock } from './react/use-demo';
export { PHONE_QUERY, STACKED_QUERY, WIDE_STACK_QUERY } from './react/use-media-query';
export { useMotionGate } from './react/use-motion-gate';
export { useStage } from './react/use-stage';
export {
  CHART_FAILED_TEXT,
  EDITOR_HREF,
  INERT_HINT,
  InertControl,
  type InertControlProps,
  WalkthroughIsland,
  type WalkthroughIslandProps,
} from './react/WalkthroughIsland';
export { type DemoEntry, type DemoMeta, demoEntry } from './registry';
export { bindField } from './state/bind-field';
export { type DemoProjectOptions, useDemoProject } from './state/use-demo-project';
