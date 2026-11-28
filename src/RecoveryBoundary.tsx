import { Component, type ReactNode } from 'react';
import { DRAFT_KEY } from './drafts';
import { RecoveryScreen } from './editor/RecoveryScreen';

/** Keep an unexpected rendering failure recoverable without erasing the local draft. */
export class RecoveryBoundary extends Component<
  { children: (restoreDraft: boolean) => ReactNode },
  { failed: boolean; restoreDraft: boolean; message: string }
> {
  state = { failed: false, restoreDraft: true, message: '' };
  static getDerivedStateFromError() {
    return { failed: true };
  }

  private downloadDraft = () => {
    try {
      const raw = localStorage.getItem(DRAFT_KEY);
      if (raw === null) {
        this.setState({ message: 'No saved draft is available in this browser.' });
        return;
      }
      const url = URL.createObjectURL(new Blob([raw], { type: 'application/json' }));
      const link = document.createElement('a');
      link.href = url;
      link.download = 'openchart-recovery.json';
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      this.setState({ message: 'This browser could not read the saved draft.' });
    }
  };

  render() {
    if (!this.state.failed) return this.props.children(this.state.restoreDraft);
    return (
      <RecoveryScreen
        message={this.state.message}
        onDownloadDraft={this.downloadDraft}
        onRestart={() => this.setState({ failed: false, restoreDraft: false, message: '' })}
      />
    );
  }
}
