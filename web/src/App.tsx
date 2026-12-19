import { useEffect, useState } from 'react';
import { DashboardProvider, useDashboard } from './state/DashboardContext';
import { Dashboard } from './pages/Dashboard';
import { Settings } from './pages/Settings';
import type { Theme } from './types';

type Page = 'dashboard' | 'settings';

const TITLE = { main: 'STATION', sub: 'MQTT // DASHBOARD' };

export function App() {
  return (
    <DashboardProvider>
      <Shell />
    </DashboardProvider>
  );
}

function Shell() {
  const { state } = useDashboard();
  const [page, setPage] = useState<Page>('dashboard');
  const [editing, setEditing] = useState(false);
  const linked = state?.mqtt.connected ?? false;
  const theme: Theme = state?.theme ?? 'station';

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.documentElement.dataset.frame = state?.widgetFrame ?? 'framed';
  }, [theme, state?.widgetFrame]);

  return (
    <div className="app">
      <header className="app-header">
        <div className="app-title">
          <span className="app-title-main">{TITLE.main}</span>
          <span className="app-title-sub">{TITLE.sub}</span>
        </div>
        <span className={`retro-plate tone-${linked ? 'ok' : 'alert'}`}>
          <span className="retro-led" />
          {linked ? 'LINK OK' : 'NO LINK'}
        </span>
        <nav className="page-nav" aria-label="Pages">
          <button type="button" className={`retro-tab ${page === 'dashboard' ? 'is-active' : ''}`} onClick={() => setPage('dashboard')}>
            DASHBOARD
          </button>
          <button type="button" className={`retro-tab ${page === 'settings' ? 'is-active' : ''}`} onClick={() => setPage('settings')}>
            SETTINGS
          </button>
          {page === 'dashboard' && (
            <button type="button" className={`retro-tab ${editing ? 'is-active' : ''}`} onClick={() => setEditing(!editing)}>
              {editing ? 'DONE' : 'EDIT'}
            </button>
          )}
        </nav>
      </header>
      <main className="app-main">
        {page === 'dashboard' ? <Dashboard editing={editing} /> : <Settings />}
      </main>
    </div>
  );
}
