import { useRef, useState } from 'react';
import { api, type WidgetPatch } from '../api';
import { useDashboard } from '../state/DashboardContext';
import { preview } from '../widgets/values';
import {
  UiPanel,
  UiPanelHeader,
  UiPanelTitle,
  UiButton,
  UiCheckbox,
  UiChoice,
  UiInput,
  UiNotice,
  UiSelect,
  UiStatus,
  UiSwitch,
  UiTable,
  UiTag,
} from '../ui/kit';
import {
  THEME_LABELS,
  VISUAL_LABELS,
  type LibraryInfo,
  type SlotName,
  type SystemInfo,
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
  const [titleDraft, setTitleDraft] = useState<string | null>(null);

  if (!state) return <p className="ui-dim">ESTABLISHING LINK…</p>;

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
      <UiPanel>
        <UiPanelHeader>
          <UiPanelTitle>APPEARANCE</UiPanelTitle>
          <UiSelect
            value={state.theme}
            label="Theme"
            options={(Object.keys(THEME_LABELS) as Theme[]).map((theme) => ({ value: theme, label: THEME_LABELS[theme] }))}
            onChange={(theme) => void run(() => api.setTheme(theme as Theme))}
          />
        </UiPanelHeader>
        <p className="ui-dim">THE THEME IS SHARED BY EVERY DEVICE THAT OPENS THIS DASHBOARD.</p>
        <div className="bulk-bar">
          <span className="ui-dim">TOPIC LINE</span>
          <UiChoice
            label="Topic line position"
            value={state.topicPosition}
            options={[
              { value: 'top', label: 'UNDER TITLE' },
              { value: 'bottom', label: 'BOTTOM OF FRAME' },
            ]}
            onChange={(position) => void run(() => api.setTopicPosition(position as TopicPosition))}
          />
          <span className="ui-dim">WIDGET FRAME</span>
          <UiChoice
            label="Widget frame"
            value={state.widgetFrame}
            options={[
              { value: 'framed', label: 'FRAMED' },
              { value: 'frameless', label: 'FRAMELESS' },
            ]}
            onChange={(frame) => void run(() => api.setWidgetFrame(frame as WidgetFrame))}
          />
        </div>
        <div className="bulk-bar">
          <span className="ui-dim">APP TITLE</span>
          <UiInput
            aria-label="App title"
            maxLength={40}
            value={titleDraft ?? state.appTitle}
            onChange={(e) => setTitleDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') e.currentTarget.blur();
            }}
            onBlur={() => {
              const next = (titleDraft ?? state.appTitle).trim();
              setTitleDraft(null);
              if (next && next !== state.appTitle) void run(() => api.setAppTitle(next));
            }}
          />
        </div>
      </UiPanel>

      <SystemsPanel systems={state.systems} onRun={run} />

      <ConfigPanel onRun={run} />

      <UiPanel>
        <UiPanelHeader>
          <UiPanelTitle>MQTT LINK</UiPanelTitle>
          <UiStatus tone={state.mqtt.connected ? 'ok' : 'alert'} label={state.mqtt.connected ? 'CONNECTED' : 'DISCONNECTED'} />
        </UiPanelHeader>
        {state.mqtt.error && <UiNotice>{state.mqtt.error}</UiNotice>}
        <p className="ui-dim">{state.topics.length} TOPICS SEEN · {state.topics.filter((t) => t.enabled).length} ENABLED</p>
      </UiPanel>

      {(error || linkError) && <UiNotice>{error ?? linkError}</UiNotice>}

      <UiPanel>
        <UiPanelHeader>
          <UiPanelTitle>TOPICS</UiPanelTitle>
          <UiInput
            className="topic-search"
            type="search"
            placeholder="Filter by topic or title"
            aria-label="Filter topics"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <UiChoice
            label="Filter by enabled state"
            value={enabledFilter}
            options={[
              { value: 'all', label: 'ALL' },
              { value: 'enabled', label: 'ENABLED' },
              { value: 'disabled', label: 'DISABLED' },
            ]}
            onChange={(value) => setEnabledFilter(value as 'all' | 'enabled' | 'disabled')}
          />
        </UiPanelHeader>
        <div className="bulk-bar">
          <span className="ui-dim">{chosen.length} SELECTED</span>
          <UiButton disabled={chosen.length === 0} onClick={() => void bulkEnable(true)}>
            ENABLE
          </UiButton>
          <UiButton disabled={chosen.length === 0} onClick={() => void bulkEnable(false)}>
            DISABLE
          </UiButton>
          <UiSelect
            value={bulkLibrary}
            label="Library for selected widgets"
            options={[
              { value: '', label: '— choose library —' },
              { value: '__default__', label: 'USE DEFAULT' },
              ...state.libraries.map((library) => ({ value: library.id, label: library.name })),
            ]}
            onChange={setBulkLibrary}
          />
          <UiButton
            disabled={chosen.length === 0 || bulkLibrary === ''}
            onClick={() => void run(() => api.assignLibrary(chosen, bulkLibrary === '__default__' ? null : bulkLibrary))}
          >
            APPLY TO SELECTED
          </UiButton>
        </div>

        {state.topics.length === 0 && (
          <p className="ui-dim">NO MESSAGES RECEIVED YET. CHECK THE BROKER SUBSCRIPTION AND TOPIC FILTER.</p>
        )}

        {filtering && (
          <p className="ui-dim">
            SHOWING {visibleTopics.length} OF {state.topics.length} TOPICS
          </p>
        )}

        <UiTable
          head={['', 'ON', 'TOPIC / LAST VALUE', 'DETECTED', 'TYPE', 'SYSTEM', 'VISUAL', 'TITLE', 'LIBRARY']}
        >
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
        </UiTable>
      </UiPanel>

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
  systems: SystemInfo[];
  types: string[];
  allVisuals: string[];
  defaultVisuals: Record<string, string>;
  onSave: (patch: Partial<WidgetPatch>) => void;
}) {
  const [title, setTitle] = useState(topic.title ?? '');
  return (
    <tr className={topic.enabled ? '' : 'is-disabled'}>
      <td>
        <UiCheckbox checked={selected} onChange={onSelect} ariaLabel={`Select ${topic.topic}`} />
      </td>
      <td>
        <UiSwitch checked={topic.enabled} onChange={(enabled) => onSave({ enabled })} label={`Enable ${topic.topic}`} />
      </td>
      <td>
        <div className="topic-name">{topic.topic}</div>
        <div className="ui-dim topic-value">
          {preview(topic.value, topic.payload)} · ×{topic.count}
        </div>
      </td>
      <td>{topic.detectedType}</td>
      <td>
        <UiSelect
          value={topic.overrideType ?? ''}
          label={`Type for ${topic.topic}`}
          options={[{ value: '', label: `AUTO (${topic.detectedType})` }, ...types.map((type) => ({ value: type, label: type }))]}
          onChange={(value) => onSave({ type: value || null })}
        />
      </td>
      <td>
        <UiSelect
          value={topic.overrideSystem ?? ''}
          label={`System for ${topic.topic}`}
          options={[
            { value: '', label: `AUTO (${systems.find((s) => s.id === topic.system)?.label ?? 'NONE'})` },
            ...systems.map((system) => ({ value: system.id, label: system.label })),
          ]}
          onChange={(value) => onSave({ system: value || null })}
        />
      </td>
      <td>
        <UiSelect
          value={topic.overrideVisual ?? ''}
          label={`Visual for ${topic.topic}`}
          options={[
            {
              value: '',
              label: `AUTO (${VISUAL_LABELS[defaultVisuals[topic.type]] ?? defaultVisuals[topic.type]})`,
            },
            ...allVisuals.map((visual) => ({ value: visual, label: VISUAL_LABELS[visual] ?? visual })),
          ]}
          onChange={(value) => onSave({ visual: value || null })}
        />
      </td>
      <td>
        <UiInput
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
        <UiSelect
          value={topic.libraryId ?? ''}
          label={`Library for ${topic.topic}`}
          options={[{ value: '', label: 'DEFAULT' }, ...libraries.map((library) => ({ value: library.id, label: library.name }))]}
          onChange={(value) => onSave({ libraryId: value || null })}
        />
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
    <UiPanel>
      <UiPanelHeader>
        <UiPanelTitle>COMPONENT LIBRARIES</UiPanelTitle>
      </UiPanelHeader>
      <p className="ui-dim">
        PASTE A SHADCN REGISTRY ITEM URL OR A GITHUB REPOSITORY. THE SERVER FETCHES AND BUNDLES IT. ITS CODE RUNS IN YOUR
        BROWSER.
      </p>

      <div className="palette-form">
        <UiInput
          placeholder="https://www.ff.bio/r/eva-all.json or https://github.com/owner/repo"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          aria-label="Library URL"
        />
        <UiInput placeholder="Name (optional)" value={name} onChange={(e) => setName(e.target.value)} aria-label="Library name" />
        <UiCheckbox
          checked={trusted}
          onChange={setTrusted}
          label="I trust this source. Its code will run in this dashboard."
        />
        <div className="palette-actions">
          <UiButton disabled={!trusted || !url.trim()} onClick={() => void addLibrary(url.trim(), name.trim())}>
            ADD LIBRARY
          </UiButton>
          <UiButton
            onClick={() => {
              setUrl('https://www.ff.bio/r/eva-all.json');
              setName('Evangelion UI');
            }}
          >
            PRESET: EVANGELION UI
          </UiButton>
        </div>
      </div>

      {libraries.length === 0 && <p className="ui-dim">NO LIBRARIES INSTALLED.</p>}

      {libraries.map((library) => (
        <LibraryCard key={library.id} library={library} slotNames={slotNames} onRun={onRun} />
      ))}
    </UiPanel>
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
  const tone = library.status === 'ready' ? 'ok' : library.status === 'error' ? 'alert' : 'warn';
  return (
    <article className="library-card">
      <header className="library-header">
        <span className="library-name">{library.name}</span>
        <span className="ui-dim">{library.kind.toUpperCase()}</span>
        <UiStatus tone={tone} label={library.status.toUpperCase()} />
        {library.isDefault && <UiTag>DEFAULT</UiTag>}
        <span className="library-actions">
          {!library.isDefault && library.status === 'ready' && (
            <UiButton onClick={() => void onRun(() => api.updateLibrary(library.id, { isDefault: true }))}>SET DEFAULT</UiButton>
          )}
          <UiButton
            variant="danger"
            onClick={() => {
              if (window.confirm(`Remove ${library.name}? Widgets using it fall back to the default.`)) {
                void onRun(() => api.deleteLibrary(library.id));
              }
            }}
          >
            REMOVE
          </UiButton>
        </span>
      </header>

      {library.error && <UiNotice>{library.error}</UiNotice>}

      {library.status === 'ready' && (
        <div className="slot-grid">
          {slotNames.map((slot) => (
            <label key={slot} className="slot-field">
              <span className="ui-dim">{slot}</span>
              <UiSelect
                value={library.slots[slot] ?? ''}
                label={`${library.name} ${slot} slot`}
                options={[{ value: '', label: '— built-in —' }, ...library.exports.map((exported) => ({ value: exported, label: exported }))]}
                onChange={(value) => void onRun(() => api.updateLibrary(library.id, { slots: { [slot]: value || null } }))}
              />
            </label>
          ))}
        </div>
      )}
    </article>
  );
}

/** Adds, renames and removes the systems that widgets and views are grouped by. */
function SystemsPanel({
  systems,
  onRun,
}: {
  systems: SystemInfo[];
  onRun: (action: () => Promise<unknown>) => Promise<void>;
}) {
  const [label, setLabel] = useState('');
  return (
    <UiPanel>
      <UiPanelHeader>
        <UiPanelTitle>SYSTEMS</UiPanelTitle>
      </UiPanelHeader>
      <p className="ui-dim">WIDGETS ARE GROUPED BY THEIR SYSTEM. A VIEW SHOWS THE WIDGETS OF THE SYSTEMS IT LISTS.</p>
      <div className="bulk-bar">
        <UiInput
          aria-label="New system name"
          placeholder="New system name"
          value={label}
          onChange={(e) => setLabel(e.target.value)}
        />
        <UiButton
          disabled={!label.trim()}
          onClick={() =>
            void onRun(async () => {
              await api.createSystem(label.trim());
              setLabel('');
            })
          }
        >
          ADD SYSTEM
        </UiButton>
      </div>
      <div className="bulk-bar">
        {systems.map((system) => (
          <span key={system.id} className="system-chip">
            <UiInput
              key={system.label}
              aria-label={`Name of ${system.id}`}
              defaultValue={system.label}
              onBlur={(e) => {
                const next = e.target.value.trim();
                if (next && next.toUpperCase() !== system.label) void onRun(() => api.renameSystem(system.id, next));
              }}
            />
              <UiButton
                variant="danger"
                onClick={() => {
                  if (window.confirm(`Remove ${system.label}? Its widgets fall back to their default system, and views stop listing it.`)) {
                    void onRun(() => api.removeSystem(system.id));
                  }
                }}
              >
                REMOVE
              </UiButton>
          </span>
        ))}
      </div>
    </UiPanel>
  );
}

/** Exports the customizations to a file, or replaces them with one from another machine. */
function ConfigPanel({ onRun }: { onRun: (action: () => Promise<unknown>) => Promise<void> }) {
  const input = useRef<HTMLInputElement>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const importFile = async (file: File) => {
    let config: unknown;
    try {
      config = JSON.parse(await file.text());
    } catch {
      setNotice('That file is not valid JSON.');
      return;
    }
    if (
      !window.confirm(
        "Replace this dashboard's settings, systems, widgets and views with the file's? Libraries in the file are added; libraries already here are kept.",
      )
    ) {
      return;
    }
    await onRun(async () => {
      const summary = await api.importConfig(config);
      setNotice(
        `Imported ${summary.topics} widgets, ${summary.views} views and ${summary.systems} systems. ` +
          `${summary.librariesAdded} libraries are building in the background.`,
      );
    });
  };

  return (
    <UiPanel>
      <UiPanelHeader>
        <UiPanelTitle>CONFIGURATION</UiPanelTitle>
      </UiPanelHeader>
      <p className="ui-dim">
        EXPORT SAVES THE THEME, TITLE, SYSTEMS, TOPIC SETTINGS, LIBRARIES AND VIEWS. MQTT SETTINGS STAY IN .ENV AND ARE
        NOT INCLUDED.
      </p>
      <div className="bulk-bar">
        <UiButton onClick={() => (window.location.href = api.exportConfig())}>EXPORT</UiButton>
        <UiButton onClick={() => input.current?.click()}>IMPORT</UiButton>
        <input
          ref={input}
          type="file"
          accept="application/json,.json"
          hidden
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = '';
            if (file) void importFile(file);
          }}
        />
      </div>
      {notice && <p className="ui-dim">{notice}</p>}
    </UiPanel>
  );
}
