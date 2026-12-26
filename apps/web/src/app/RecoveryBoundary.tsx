/** Recovers a saved chart when an unexpected failure interrupts the editor. */

import { newProject } from '@openstudio/core/project';
import { revenueSpec } from '@openstudio/core/samples/patterns';
import { startedInTheme } from '@openstudio/core/theme/chart-theme';
import type { StoreLocation } from '@openstudio/library/location';
import type { ThemeStore } from '@openstudio/library/theme-types';
import type { ChartStore } from '@openstudio/library/types';
import { Component, type ReactNode } from 'react';
import { libraryFailureDetail } from '../charts/library-failure';
import { storeWords } from '../charts/store-words';
import { saveFile } from '../editor/commands/downloads';
import { startDocument } from '../editor/commands/start-chart';
import { RecoveryScreen } from '../editor/RecoveryScreen';
import { defaultTheme } from '../themes/theme-library';
import { DEFAULT_ROUTE, parseAppRoute } from './routes';
import { useChartStore, useThemeStore } from './StoreProvider';

interface RecoveryProps {
  /** The editor this boundary recovers. */
  children: ReactNode;
}

interface ChartRecoveryProps extends RecoveryProps {
  store: ChartStore;
  themes: ThemeStore;
  storeLocation: StoreLocation;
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
        this.setState({ message: storeWords(this.props.storeLocation).recoveryMissing });
        return;
      }
      saveFile(chart.body, 'openchart-recovery.studio.json');
      this.setState({ message: '' });
    } catch (error) {
      console.error('Could not download the saved chart.', error);
      this.setState({
        message: `The saved chart could not be downloaded. ${libraryFailureDetail(error, this.props.storeLocation)}`,
      });
    }
  };

  private restartWithExample = async () => {
    if (this.restarting) return;
    this.restarting = true;
    const from = location.hash;
    try {
      const theme = await defaultTheme(this.props.themes);
      const project = newProject(structuredClone(revenueSpec));
      const started = await startDocument(
        {
          store: this.props.store,
          location: this.props.storeLocation,
          now: Date.now,
          navigate(hash) {
            if (location.hash === from) location.hash = hash;
          },
        },
        theme ? startedInTheme(project, theme) : project,
        DEFAULT_ROUTE,
      );
      if (!started.ok) this.setState({ message: started.message });
    } finally {
      this.restarting = false;
    }
  };

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <RecoveryScreen
        message={this.state.message}
        location={this.props.storeLocation}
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
  const { store, location: storeLocation } = useChartStore();
  const { themes } = useThemeStore();
  const route = parseAppRoute(location.hash);
  return (
    <ChartRecovery
      store={store}
      themes={themes}
      storeLocation={storeLocation}
      chartId={route.name === 'chart' ? route.id : null}
    >
      {children}
    </ChartRecovery>
  );
}
