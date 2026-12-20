import { useEffect, useState, type ReactNode } from 'react';
import { api } from './api';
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
  const { state, libraryComponent, refresh } = useDashboard();
  const [page, setPage] = useState<Page>('dashboard');
  const [editing, setEditing] = useState(false);
  const [viewId, setViewId] = useState<number | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const view = state?.views.find((v) => v.id === viewId) ?? state?.views[0];
  const linked = state?.mqtt.connected ?? false;
  const theme: Theme = state?.theme ?? 'station';

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.documentElement.dataset.frame = state?.widgetFrame ?? 'framed';
  }, [theme, state?.widgetFrame]);

  /** Switches page from the menu, closing the menu. */
  const go = (next: Page) => {
    setPage(next);
    setMenuOpen(false);
  };

  const createView = () => {
    const name = window.prompt('View name');
    if (name?.trim()) void api.createView(name.trim()).then(({ id }) => {
      setViewId(id);
      return refresh();
    });
  };

  const app = (
    <div className="app">
      <header className="app-header">
        <div className="app-title">
          <span className="app-title-main">{state?.appTitle ?? TITLE.main}</span>
          <span className="app-title-sub">{TITLE.sub}</span>
        </div>
        {page === 'dashboard' && state && (
          <nav className="header-views" aria-label="Views">
            <UiTabs
              items={state.views.map((v) => ({ value: String(v.id), label: v.name.toUpperCase() }))}
              value={view ? String(view.id) : null}
              onChange={(value) => setViewId(Number(value))}
              trailing={editing ? <UiButton variant="tab" onClick={createView}>+ VIEW</UiButton> : undefined}
            />
          </nav>
        )}
        {page !== 'dashboard' && <span className="header-spacer" />}
        <span className="header-status">
          <UiStatus tone={linked ? 'ok' : 'alert'} label={linked ? 'CONNECTED' : 'DISCONNECTED'} />
        </span>
        <button
          type="button"
          className="menu-toggle"
          aria-label="Menu"
          aria-expanded={menuOpen}
          onClick={() => setMenuOpen(!menuOpen)}
        >
          <span />
          <span />
          <span />
        </button>
        {menuOpen && (
          <nav className="menu-panel" aria-label="Pages">
            <UiButton variant="tab" active={page === 'dashboard'} onClick={() => go('dashboard')}>
              DASHBOARD
            </UiButton>
            <UiButton variant="tab" active={page === 'settings'} onClick={() => go('settings')}>
              SETTINGS
            </UiButton>
            <UiButton variant="tab" active={page === 'map'} onClick={() => go('map')}>
              MAP
            </UiButton>
            {page === 'dashboard' && (
              <UiButton
                variant="tab"
                active={editing}
                onClick={() => {
                  setEditing(!editing);
                  setMenuOpen(false);
                }}
              >
                {editing ? 'DONE' : 'EDIT'}
              </UiButton>
            )}
          </nav>
        )}
      </header>
      <main className="app-main">
        {page === 'dashboard' && <Dashboard editing={editing} viewId={viewId} />}
        {page === 'settings' && <Settings />}
        {page === 'map' && <MapPage />}
      </main>
    </div>
  );

  // EVA's components are styled by the Evangelion shell, so the whole app goes inside it.
  const EvaShell = theme === 'eva' ? libraryComponent('Shell') : null;
  return EvaShell ? <EvaShell theme="original">{app as ReactNode}</EvaShell> : app;
}
