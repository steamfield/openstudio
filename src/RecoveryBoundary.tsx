/** Recovers a saved chart when an unexpected failure interrupts the editor. */

import { Component, type ReactNode } from 'react';
import { useChartStore } from './app/StoreProvider';
import { createChart } from './charts/library-actions';
import { newProject } from './core/project';
import { saveFile } from './editor/downloads';
import { messageOf } from './editor/errors';
import { RecoveryScreen } from './editor/RecoveryScreen';
import { chartHash, parseAppRoute } from './editor/routes';
import { revenueSpec } from './patterns';
import type { ChartStore } from './store/types';

interface RecoveryProps {
  children: (restoreDraft: boolean) => ReactNode;
}

interface ChartRecoveryProps extends RecoveryProps {
  store: ChartStore;
  chartId: string | null;
}

class ChartRecovery extends Component<ChartRecoveryProps> {
  state = { failed: false, message: '' };
  private restarting = false;

  static getDerivedStateFromError() {
    return { failed: true };
  }

  private downloadSavedChart = async () => {
    const { chartId, store } = this.props;
    try {
      const chart = chartId === null ? null : await store.get(chartId);
      if (chart === null) {
        this.setState({ message: 'No saved chart is available in this browser.' });
        return;
      }
      saveFile(chart.body, 'openchart-recovery.studio.json');
      this.setState({ message: '' });
    } catch (error) {
      console.error('Could not download the saved chart.', error);
      this.setState({ message: `The saved chart could not be downloaded. ${messageOf(error)}` });
    }
  };

  private restartWithExample = async () => {
    if (this.restarting) return;
    this.restarting = true;
    const from = location.hash;
    try {
      const example = newProject(structuredClone(revenueSpec));
      const chart = await createChart(this.props.store, example, Date.now());
      if (location.hash === from)
        location.hash = chartHash(chart.id, { name: 'visualize', tab: 'refine' });
    } catch (error) {
      console.error('Could not start again with an example.', error);
      this.setState({ message: `The example could not be opened. ${messageOf(error)}` });
    } finally {
      this.restarting = false;
    }
  };

  render() {
    if (!this.state.failed) return this.props.children(true);
    return (
      <RecoveryScreen
        message={this.state.message}
        onDownloadDraft={this.downloadSavedChart}
        onRestart={this.restartWithExample}
      />
    );
  }
}

/**
 * Gives the editor's recovery screen access to the current chart's saved body.
 * @throws {Error} When mounted outside a StoreProvider.
 */
export function RecoveryBoundary({ children }: RecoveryProps) {
  const { store } = useChartStore();
  const route = parseAppRoute(location.hash);
  return (
    <ChartRecovery store={store} chartId={route.name === 'chart' ? route.id : null}>
      {children}
    </ChartRecovery>
  );
}
