/** The editable title and actions of the rename dialog. */
export interface RenameDialogProps {
  title: string;
  isOpen: boolean;
  onRename(title: string): void;
  onClose(): void;
}

/** Names a chart from its library row. */
export function RenameDialog(_props: RenameDialogProps) {
  return null;
}
