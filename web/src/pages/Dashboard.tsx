import { useState } from 'react';
import { api } from '../api';
import { useDashboard } from '../state/DashboardContext';
import { WidgetPanel } from '../widgets/Widget';
import type { GroupInfo, ViewInfo } from '../types';

export function Dashboard({ editing }: { editing: boolean }) {
  const { state, refresh } = useDashboard();
  const [activeViewId, setActiveViewId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (!state) return <p className="retro-dim">ESTABLISHING LINK…</p>;

  const run = async (action: () => Promise<unknown>) => {
    try {
      setError(null);
      await action();
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const view: ViewInfo | undefined = state.views.find((v) => v.id === activeViewId) ?? state.views[0];
  const enabled = state.topics.filter((t) => t.enabled).map((t) => t.topic);
  const enabledSet = new Set(enabled);

  const createView = () => {
    const name = window.prompt('View name');
    if (name?.trim()) void run(async () => setActiveViewId((await api.createView(name.trim())).id));
  };

  const generateSystems = () => {
    void run(async () => setActiveViewId((await api.generateSystems()).id));
  };

  const groupedTopics = new Set(view?.groups.flatMap((g) => g.topics) ?? []);
  const ungrouped = enabled.filter((topic) => !groupedTopics.has(topic));

  /** Puts a topic in exactly one group of the current view, or removes it when target is null. */
  const moveTopic = (topic: string, target: GroupInfo | null) =>
    run(async () => {
      if (!view) return;
      for (const group of view.groups) {
        if (group.topics.includes(topic) && group !== target) {
          await api.setGroupTopics(group.id, group.topics.filter((t) => t !== topic));
        }
      }
      if (target && !target.topics.includes(topic)) {
        await api.setGroupTopics(target.id, [...target.topics, topic]);
      }
    });

  return (
    <div className="dashboard">
      <nav className="view-bar" aria-label="Views">
        {state.views.map((v) => (
          <button
            key={v.id}
            type="button"
            className={`retro-tab ${v.id === view?.id ? 'is-active' : ''}`}
            onClick={() => setActiveViewId(v.id)}
          >
            {v.name.toUpperCase()}
          </button>
        ))}
        <button type="button" className="retro-tab" onClick={createView}>
          + VIEW
        </button>
        <button type="button" className="retro-tab" onClick={generateSystems} disabled={enabled.length === 0}>
          GENERATE SYSTEMS
        </button>
      </nav>

      {error && <p className="retro-alert" role="alert">{error}</p>}

      {!view && (
        <p className="retro-dim">
          NO VIEWS CONFIGURED. ENABLE TOPICS IN SETTINGS, THEN GENERATE A SYSTEMS VIEW OR CREATE ONE.
        </p>
      )}

      {view && (
        <>
          <div className="view-actions">
            <span className="retro-dim">VIEW // {view.name.toUpperCase()}</span>
            <button
              type="button"
              className="retro-button"
              onClick={() => {
                const name = window.prompt('Group name');
                if (name?.trim()) void run(() => api.createGroup(view.id, name.trim()));
              }}
              hidden={!editing}
            >
              + GROUP
            </button>
            <button
              type="button"
              className="retro-button retro-danger"
              hidden={!editing}
              onClick={() => {
                if (window.confirm(`Delete view "${view.name}"?`)) void run(() => api.deleteView(view.id));
              }}
            >
              DELETE VIEW
            </button>
          </div>

          {view.groups.map((group) => {
            const visible = group.topics.filter((t) => enabledSet.has(t));
            return (
              <section key={group.id} className="group">
                <header className="group-header">
                  <button
                    type="button"
                    className="retro-button group-toggle"
                    aria-expanded={!group.collapsed}
                    onClick={() => void run(() => api.updateGroup(group.id, { collapsed: !group.collapsed }))}
                  >
                    {group.collapsed ? '▸' : '▾'} {group.name.toUpperCase()} <span className="retro-dim">[{visible.length}]</span>
                  </button>
                  {editing && (
                    <span className="group-edit">
                      <button
                        type="button"
                        className="retro-button"
                        onClick={() => {
                          const name = window.prompt('Rename group', group.name);
                          if (name?.trim()) void run(() => api.updateGroup(group.id, { name: name.trim() }));
                        }}
                      >
                        RENAME
                      </button>
                      <button
                        type="button"
                        className="retro-button retro-danger"
                        onClick={() => {
                          if (window.confirm(`Delete group "${group.name}"? Widgets stay enabled.`)) {
                            void run(() => api.deleteGroup(group.id));
                          }
                        }}
                      >
                        DELETE
                      </button>
                      <AddToGroup
                        options={ungrouped}
                        label="ADD WIDGET…"
                        onPick={(topic) => void moveTopic(topic, group)}
                      />
                    </span>
                  )}
                </header>
                {!group.collapsed && (
                  <div className="widget-grid">
                    {visible.map((topic) => (
                      <WidgetPanel key={topic} topic={topic}>
                        {editing && (
                          <MoveWidget
                            groups={view.groups}
                            currentId={group.id}
                            onPick={(target) => void moveTopic(topic, target)}
                          />
                        )}
                      </WidgetPanel>
                    ))}
                    {visible.length === 0 && <p className="retro-dim">NO WIDGETS IN THIS GROUP</p>}
                  </div>
                )}
              </section>
            );
          })}

          {ungrouped.length > 0 && (
            <section className="group">
              <header className="group-header">
                <span className="retro-dim">UNGROUPED [{ungrouped.length}]</span>
              </header>
              <div className="widget-grid">
                {ungrouped.map((topic) => (
                  <WidgetPanel key={topic} topic={topic}>
                    {editing && (
                      <MoveWidget groups={view.groups} currentId={null} onPick={(target) => void moveTopic(topic, target)} />
                    )}
                  </WidgetPanel>
                ))}
              </div>
            </section>
          )}
        </>
      )}
    </div>
  );
}

function AddToGroup({ options, label, onPick }: { options: string[]; label: string; onPick: (topic: string) => void }) {
  if (options.length === 0) return null;
  return (
    <select
      className="retro-select"
      aria-label={label}
      value=""
      onChange={(event) => event.target.value && onPick(event.target.value)}
    >
      <option value="">{label}</option>
      {options.map((topic) => (
        <option key={topic} value={topic}>
          {topic}
        </option>
      ))}
    </select>
  );
}

function MoveWidget({
  groups,
  currentId,
  onPick,
}: {
  groups: GroupInfo[];
  currentId: number | null;
  onPick: (target: GroupInfo | null) => void;
}) {
  return (
    <select
      className="retro-select"
      aria-label="Move widget to group"
      value={currentId ?? ''}
      onChange={(event) => {
        const id = event.target.value === '' ? null : Number(event.target.value);
        onPick(groups.find((g) => g.id === id) ?? null);
      }}
    >
      <option value="">UNGROUPED</option>
      {groups.map((group) => (
        <option key={group.id} value={group.id}>
          {group.name.toUpperCase()}
        </option>
      ))}
    </select>
  );
}
