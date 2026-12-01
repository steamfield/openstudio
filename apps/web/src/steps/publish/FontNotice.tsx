import { useEditor } from '../../editor/EditorProvider';
import { Notice } from '../../ui';

/** Standing export-font conditions, one per unresolved family. */
export function FontNotice() {
  const { missingFontFamilies } = useEditor();
  return missingFontFamilies.map((family) => (
    <Notice
      key={family}
      isLive={false}
      title={`Exports use a fallback font: “${family}” is not available to the export.`}
    />
  ));
}
