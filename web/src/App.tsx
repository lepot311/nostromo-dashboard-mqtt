import { useEffect, useState, type ReactNode } from 'react';
import { DashboardProvider, useDashboard } from './state/DashboardContext';
import { Dashboard } from './pages/Dashboard';
import { Settings } from './pages/Settings';
import { MapPage } from './pages/Map';
import { UiButton, UiStatus, UiTabs } from './ui/kit';
import type { Theme } from './types';

type Page = 'dashboard' | 'settings' | 'map';

const TITLE = { main: 'STATION', sub: 'MQTT // DASHBOARD' };

export function App() {
  return (
    <DashboardProvider>
      <Shell />
    </DashboardProvider>
  );
}

function Shell() {
  const { state, libraryComponent } = useDashboard();
  const [page, setPage] = useState<Page>('dashboard');
  const [editing, setEditing] = useState(false);
  const linked = state?.mqtt.connected ?? false;
  const theme: Theme = state?.theme ?? 'station';

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.documentElement.dataset.frame = state?.widgetFrame ?? 'framed';
  }, [theme, state?.widgetFrame]);

  const app = (
    <div className="app">
      <header className="app-header">
        <div className="app-title">
          <span className="app-title-main">{state?.appTitle ?? TITLE.main}</span>
          <span className="app-title-sub">{TITLE.sub}</span>
        </div>
        <UiStatus tone={linked ? 'ok' : 'alert'} label={linked ? 'LINK OK' : 'NO LINK'} />
        <nav className="page-nav" aria-label="Pages">
          <UiTabs
            items={[
              { value: 'dashboard', label: 'DASHBOARD' },
              { value: 'settings', label: 'SETTINGS' },
              { value: 'map', label: 'MAP' },
            ]}
            value={page}
            onChange={(next) => setPage(next as Page)}
            trailing={
              page === 'dashboard' ? (
                <UiButton variant="tab" active={editing} onClick={() => setEditing(!editing)}>
                  {editing ? 'DONE' : 'EDIT'}
                </UiButton>
              ) : null
            }
          />
        </nav>
      </header>
      <main className="app-main">
        {page === 'dashboard' && <Dashboard editing={editing} />}
        {page === 'settings' && <Settings />}
        {page === 'map' && <MapPage />}
      </main>
    </div>
  );

  // EVA's components are styled by the Evangelion shell, so the whole app goes inside it.
  const EvaShell = theme === 'eva' ? libraryComponent('Shell') : null;
  return EvaShell ? <EvaShell theme="original">{app as ReactNode}</EvaShell> : app;
}
