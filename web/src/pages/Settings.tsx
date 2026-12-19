import { useState } from 'react';
import { api, type WidgetPatch } from '../api';
import { useDashboard } from '../state/DashboardContext';
import { Toggle } from '../widgets/builtin';
import { preview } from '../widgets/values';
import {
  SYSTEM_LABELS,
  THEME_LABELS,
  VISUAL_LABELS,
  type LibraryInfo,
  type SlotName,
  type Theme,
  type TopicInfo,
  type TopicPosition,
  type WidgetFrame,
} from '../types';

export function Settings() {
  const { state, error: linkError, refresh } = useDashboard();
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const [bulkLibrary, setBulkLibrary] = useState<string>('');
  const [query, setQuery] = useState('');
  const [enabledFilter, setEnabledFilter] = useState<'all' | 'enabled' | 'disabled'>('all');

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

  const toggleSelected = (topic: string) =>
    setSelected((previous) => {
      const next = new Set(previous);
      if (next.has(topic)) next.delete(topic);
      else next.add(topic);
      return next;
    });

  const needle = query.trim().toLowerCase();
  const filtering = needle !== '' || enabledFilter !== 'all';
  const visibleTopics = state.topics.filter((t) => {
    if (enabledFilter === 'enabled' && !t.enabled) return false;
    if (enabledFilter === 'disabled' && t.enabled) return false;
    if (!needle) return true;
    return t.topic.toLowerCase().includes(needle) || (t.title ?? '').toLowerCase().includes(needle);
  });

  const chosen = [...selected];
  const bulkEnable = (enabled: boolean) => run(() => Promise.all(chosen.map((topic) => api.updateWidget({ topic, enabled }))));

  return (
    <div className="settings">
      <section className="retro-panel">
        <header className="retro-panel-header">
          <span className="retro-panel-title">APPEARANCE</span>
          <select
            className="retro-select"
            aria-label="Theme"
            value={state.theme}
            onChange={(e) => void run(() => api.setTheme(e.target.value as Theme))}
          >
            {(Object.keys(THEME_LABELS) as Theme[]).map((theme) => (
              <option key={theme} value={theme}>
                {THEME_LABELS[theme]}
              </option>
            ))}
          </select>
        </header>
        <p className="retro-dim">THE THEME IS SHARED BY EVERY DEVICE THAT OPENS THIS DASHBOARD.</p>
        <div className="bulk-bar">
          <label className="retro-dim">
            TOPIC LINE{' '}
            <select
              className="retro-select"
              aria-label="Topic line position"
              value={state.topicPosition}
              onChange={(e) => void run(() => api.setTopicPosition(e.target.value as TopicPosition))}
            >
              <option value="top">UNDER TITLE</option>
              <option value="bottom">BOTTOM OF FRAME</option>
            </select>
          </label>
          <label className="retro-dim">
            WIDGET FRAME{' '}
            <select
              className="retro-select"
              aria-label="Widget frame"
              value={state.widgetFrame}
              onChange={(e) => void run(() => api.setWidgetFrame(e.target.value as WidgetFrame))}
            >
              <option value="framed">FRAMED</option>
              <option value="frameless">FRAMELESS</option>
            </select>
          </label>
        </div>
      </section>

      <section className="retro-panel">
        <header className="retro-panel-header">
          <span className="retro-panel-title">MQTT LINK</span>
          <span className={`retro-plate tone-${state.mqtt.connected ? 'ok' : 'alert'}`}>
            <span className="retro-led" />
            {state.mqtt.connected ? 'CONNECTED' : 'DISCONNECTED'}
          </span>
        </header>
        {state.mqtt.error && <p className="retro-alert">{state.mqtt.error}</p>}
        <p className="retro-dim">{state.topics.length} TOPICS SEEN · {state.topics.filter((t) => t.enabled).length} ENABLED</p>
      </section>

      {(error || linkError) && <p className="retro-alert" role="alert">{error ?? linkError}</p>}

      <section className="retro-panel">
        <header className="retro-panel-header">
          <span className="retro-panel-title">TOPICS</span>
          <input
            className="retro-input topic-search"
            type="search"
            placeholder="Filter by topic or title"
            aria-label="Filter topics"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <select
            className="retro-select"
            aria-label="Filter by enabled state"
            value={enabledFilter}
            onChange={(e) => setEnabledFilter(e.target.value as 'all' | 'enabled' | 'disabled')}
          >
            <option value="all">ALL</option>
            <option value="enabled">ENABLED</option>
            <option value="disabled">DISABLED</option>
          </select>
        </header>
        <div className="bulk-bar">
          <span className="retro-dim">{chosen.length} SELECTED</span>
          <button type="button" className="retro-button" disabled={chosen.length === 0} onClick={() => void bulkEnable(true)}>
            ENABLE
          </button>
          <button type="button" className="retro-button" disabled={chosen.length === 0} onClick={() => void bulkEnable(false)}>
            DISABLE
          </button>
          <select className="retro-select" aria-label="Library for selected widgets" value={bulkLibrary} onChange={(e) => setBulkLibrary(e.target.value)}>
            <option value="">— choose library —</option>
            <option value="__default__">USE DEFAULT</option>
            {state.libraries.map((library) => (
              <option key={library.id} value={library.id}>
                {library.name}
              </option>
            ))}
          </select>
          <button
            type="button"
            className="retro-button"
            disabled={chosen.length === 0 || bulkLibrary === ''}
            onClick={() =>
              void run(() => api.assignLibrary(chosen, bulkLibrary === '__default__' ? null : bulkLibrary))
            }
          >
            APPLY TO SELECTED
          </button>
        </div>

        {state.topics.length === 0 && (
          <p className="retro-dim">NO MESSAGES RECEIVED YET. CHECK THE BROKER SUBSCRIPTION AND TOPIC FILTER.</p>
        )}

        {filtering && (
          <p className="retro-dim">
            SHOWING {visibleTopics.length} OF {state.topics.length} TOPICS
          </p>
        )}

        <div className="table-scroll">
          <table className="retro-table">
            <thead>
              <tr>
                <th aria-label="Select" />
                <th>ON</th>
                <th>TOPIC / LAST VALUE</th>
                <th>DETECTED</th>
                <th>TYPE</th>
                <th>SYSTEM</th>
                <th>VISUAL</th>
                <th>TITLE</th>
                <th>LIBRARY</th>
              </tr>
            </thead>
            <tbody>
              {visibleTopics.map((topic) => (
                <TopicRow
                  key={topic.topic}
                  topic={topic}
                  selected={selected.has(topic.topic)}
                  onSelect={() => toggleSelected(topic.topic)}
                  libraries={state.libraries}
                  systems={state.systems}
                  types={state.widgetTypes}
                  allVisuals={state.allVisuals}
                  defaultVisuals={state.defaultVisuals}
                  onSave={(patch) => void run(() => api.updateWidget({ topic: topic.topic, ...patch }))}
                />
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <LibraryPalette libraries={state.libraries} slotNames={state.slotNames} onRun={run} />
    </div>
  );
}

function TopicRow({
  topic,
  selected,
  onSelect,
  libraries,
  systems,
  types,
  allVisuals,
  defaultVisuals,
  onSave,
}: {
  topic: TopicInfo;
  selected: boolean;
  onSelect: () => void;
  libraries: LibraryInfo[];
  systems: string[];
  types: string[];
  allVisuals: string[];
  defaultVisuals: Record<string, string>;
  onSave: (patch: Partial<WidgetPatch>) => void;
}) {
  const [title, setTitle] = useState(topic.title ?? '');
  return (
    <tr className={topic.enabled ? '' : 'is-disabled'}>
      <td>
        <input type="checkbox" checked={selected} onChange={onSelect} aria-label={`Select ${topic.topic}`} />
      </td>
      <td>
        <Toggle on={topic.enabled} onChange={(enabled) => onSave({ enabled })} />
      </td>
      <td>
        <div className="topic-name">{topic.topic}</div>
        <div className="retro-dim topic-value">
          {preview(topic.value, topic.payload)} · ×{topic.count}
        </div>
      </td>
      <td>{topic.detectedType}</td>
      <td>
        <select
          className="retro-select"
          aria-label={`Type for ${topic.topic}`}
          value={topic.overrideType ?? ''}
          onChange={(e) => onSave({ type: e.target.value || null })}
        >
          <option value="">AUTO ({topic.detectedType})</option>
          {types.map((type) => (
            <option key={type} value={type}>
              {type}
            </option>
          ))}
        </select>
      </td>
      <td>
        <select
          className="retro-select"
          aria-label={`System for ${topic.topic}`}
          value={topic.overrideSystem ?? ''}
          onChange={(e) => onSave({ system: e.target.value || null })}
        >
          <option value="">AUTO ({SYSTEM_LABELS[topic.system]})</option>
          {systems.map((system) => (
            <option key={system} value={system}>
              {SYSTEM_LABELS[system as keyof typeof SYSTEM_LABELS]}
            </option>
          ))}
        </select>
      </td>
      <td>
        <select
          className="retro-select"
          aria-label={`Visual for ${topic.topic}`}
          value={topic.overrideVisual ?? ''}
          onChange={(e) => onSave({ visual: e.target.value || null })}
        >
          <option value="">AUTO ({VISUAL_LABELS[defaultVisuals[topic.type]] ?? defaultVisuals[topic.type]})</option>
          {allVisuals.map((visual) => (
            <option key={visual} value={visual}>
              {VISUAL_LABELS[visual] ?? visual}
            </option>
          ))}
        </select>
      </td>
      <td>
        <input
          className="retro-input"
          aria-label={`Title for ${topic.topic}`}
          value={title}
          placeholder={topic.topic.split('/').pop()}
          onChange={(e) => setTitle(e.target.value)}
          onBlur={() => {
            if (title !== (topic.title ?? '')) onSave({ title });
          }}
        />
      </td>
      <td>
        <select
          className="retro-select"
          aria-label={`Library for ${topic.topic}`}
          value={topic.libraryId ?? ''}
          onChange={(e) => onSave({ libraryId: e.target.value || null })}
        >
          <option value="">DEFAULT</option>
          {libraries.map((library) => (
            <option key={library.id} value={library.id}>
              {library.name}
            </option>
          ))}
        </select>
      </td>
    </tr>
  );
}

function LibraryPalette({
  libraries,
  slotNames,
  onRun,
}: {
  libraries: LibraryInfo[];
  slotNames: SlotName[];
  onRun: (action: () => Promise<unknown>) => Promise<void>;
}) {
  const [url, setUrl] = useState('');
  const [name, setName] = useState('');
  const [trusted, setTrusted] = useState(false);

  const addLibrary = (source: string, label: string) =>
    onRun(async () => {
      await api.addLibrary(source, label || undefined);
      setUrl('');
      setName('');
      setTrusted(false);
    });

  return (
    <section className="retro-panel">
      <header className="retro-panel-header">
        <span className="retro-panel-title">COMPONENT LIBRARIES</span>
      </header>
      <p className="retro-dim">
        PASTE A SHADCN REGISTRY ITEM URL OR A GITHUB REPOSITORY. THE SERVER FETCHES AND BUNDLES IT. ITS CODE RUNS IN YOUR
        BROWSER.
      </p>

      <div className="palette-form">
        <input className="retro-input" placeholder="https://www.ff.bio/r/eva-all.json or https://github.com/owner/repo" value={url} onChange={(e) => setUrl(e.target.value)} aria-label="Library URL" />
        <input className="retro-input" placeholder="Name (optional)" value={name} onChange={(e) => setName(e.target.value)} aria-label="Library name" />
        <label className="retro-check">
          <input type="checkbox" checked={trusted} onChange={(e) => setTrusted(e.target.checked)} />
          I trust this source. Its code will run in this dashboard.
        </label>
        <div className="palette-actions">
          <button type="button" className="retro-button" disabled={!trusted || !url.trim()} onClick={() => void addLibrary(url.trim(), name.trim())}>
            ADD LIBRARY
          </button>
          <button
            type="button"
            className="retro-button"
            onClick={() => {
              setUrl('https://www.ff.bio/r/eva-all.json');
              setName('Evangelion UI');
            }}
          >
            PRESET: EVANGELION UI
          </button>
        </div>
      </div>

      {libraries.length === 0 && <p className="retro-dim">NO LIBRARIES INSTALLED.</p>}

      {libraries.map((library) => (
        <LibraryCard key={library.id} library={library} slotNames={slotNames} onRun={onRun} />
      ))}
    </section>
  );
}

function LibraryCard({
  library,
  slotNames,
  onRun,
}: {
  library: LibraryInfo;
  slotNames: SlotName[];
  onRun: (action: () => Promise<unknown>) => Promise<void>;
}) {
  return (
    <article className="library-card">
      <header className="library-header">
        <span className="library-name">{library.name}</span>
        <span className="retro-dim">{library.kind.toUpperCase()}</span>
        <span className={`retro-plate tone-${library.status === 'ready' ? 'ok' : library.status === 'error' ? 'alert' : 'warn'}`}>
          <span className="retro-led" />
          {library.status.toUpperCase()}
        </span>
        {library.isDefault && <span className="retro-tag">DEFAULT</span>}
        <span className="library-actions">
          {!library.isDefault && library.status === 'ready' && (
            <button type="button" className="retro-button" onClick={() => void onRun(() => api.updateLibrary(library.id, { isDefault: true }))}>
              SET DEFAULT
            </button>
          )}
          <button
            type="button"
            className="retro-button retro-danger"
            onClick={() => {
              if (window.confirm(`Remove ${library.name}? Widgets using it fall back to the default.`)) {
                void onRun(() => api.deleteLibrary(library.id));
              }
            }}
          >
            REMOVE
          </button>
        </span>
      </header>

      {library.error && <p className="retro-alert">{library.error}</p>}

      {library.status === 'ready' && (
        <div className="slot-grid">
          {slotNames.map((slot) => (
            <label key={slot} className="slot-field">
              <span className="retro-dim">{slot}</span>
              <select
                className="retro-select"
                aria-label={`${library.name} ${slot} slot`}
                value={library.slots[slot] ?? ''}
                onChange={(e) => void onRun(() => api.updateLibrary(library.id, { slots: { [slot]: e.target.value || null } }))}
              >
                <option value="">— built-in —</option>
                {library.exports.map((exported) => (
                  <option key={exported} value={exported}>
                    {exported}
                  </option>
                ))}
              </select>
            </label>
          ))}
        </div>
      )}
    </article>
  );
}
