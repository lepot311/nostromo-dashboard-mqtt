import { Fragment, useEffect, useRef, useState, type ReactNode } from 'react';
import {
  DndContext,
  PointerSensor,
  pointerWithin,
  rectIntersection,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragEndEvent,
  type DragOverEvent,
} from '@dnd-kit/core';
import { api } from '../api';
import { useDashboard } from '../state/DashboardContext';
import { ChartHeightContext, WidgetPanel } from '../widgets/Widget';
import type { GroupInfo, ViewInfo } from '../types';

/** Where a dragged widget should land. */
type Placement =
  | { kind: 'before' | 'after' | 'above' | 'below'; topic: string }
  | { kind: 'gap'; groupId: number; index: number }
  | { kind: 'group-end'; groupId: number }
  | { kind: 'ungrouped' };

type Layout = Map<number, string[][]>;

/** Prefer whatever is under the pointer, so thin gaps between widgets can be targeted. */
const collision: CollisionDetection = (args) => {
  const under = pointerWithin(args);
  return under.length > 0 ? under : rectIntersection(args);
};

/**
 * Works out where a dragged widget would land. Over a widget: the left or right half joins its row,
 * and its top or bottom quarter starts a new row. Over a gap or group end: a new row at that point.
 */
function placementFor(event: DragOverEvent | DragEndEvent): Placement | null {
  const { over } = event;
  if (!over) return null;
  const id = String(over.id);
  if (id === 'ungrouped') return { kind: 'ungrouped' };
  if (id.startsWith('slot:')) {
    // slot:before:<topic> or slot:after:<topic>, the gaps between widgets in a row.
    const side = id.startsWith('slot:after:') ? 'after' : 'before';
    return { kind: side, topic: id.slice(id.indexOf(':', 5) + 1) };
  }
  if (id.startsWith('end:')) return { kind: 'group-end', groupId: Number(id.slice(4)) };
  if (id.startsWith('gap:')) {
    const [groupId, index] = id.slice(4).split(':').map(Number);
    return { kind: 'gap', groupId, index };
  }
  if (id.startsWith('widget:')) {
    // Use the pointer, not the dragged card's centre: the card is grabbed by its corner handle.
    const pointer = event.activatorEvent as PointerEvent;
    const pointerX = pointer.clientX + event.delta.x;
    const pointerY = pointer.clientY + event.delta.y;
    const x = (pointerX - over.rect.left) / over.rect.width;
    const y = (pointerY - over.rect.top) / over.rect.height;
    const side = y < 0.25 ? 'above' : y > 0.75 ? 'below' : x < 0.5 ? 'before' : 'after';
    return { kind: side, topic: id.slice('widget:'.length) };
  }
  return null;
}

/** The layout of every group in a view after moving one widget. Pure, so it can be tested. */
function nextLayout(groups: GroupInfo[], topic: string, placement: Placement): Layout {
  const layout: Layout = new Map(
    groups.map((group) => [group.id, group.rows.map((row) => row.filter((t) => t !== topic)).filter((row) => row.length > 0)]),
  );
  switch (placement.kind) {
    case 'ungrouped':
      break;
    case 'group-end':
      layout.get(placement.groupId)?.push([topic]);
      break;
    case 'gap':
      layout.get(placement.groupId)?.splice(placement.index, 0, [topic]);
      break;
    case 'before':
    case 'after':
    case 'above':
    case 'below':
      for (const rows of layout.values()) {
        const r = rows.findIndex((row) => row.includes(placement.topic));
        if (r === -1) continue;
        if (placement.kind === 'above') rows.splice(r, 0, [topic]);
        else if (placement.kind === 'below') rows.splice(r + 1, 0, [topic]);
        else {
          const c = rows[r].indexOf(placement.topic);
          rows[r].splice(placement.kind === 'before' ? c : c + 1, 0, topic);
        }
        break;
      }
      break;
  }
  return layout;
}

export function Dashboard({ editing }: { editing: boolean }) {
  const { state, refresh } = useDashboard();
  const [activeViewId, setActiveViewId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [hint, setHint] = useState<Placement | null>(null);
  const [expanded, setExpanded] = useState<string | null>(null);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }));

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

  const groupedTopics = new Set(view?.groups.flatMap((g) => g.topics) ?? []);
  const ungrouped = enabled.filter((topic) => !groupedTopics.has(topic));

  /** Applies a move to every group in the view that changed. */
  const applyPlacement = (topic: string, placement: Placement) =>
    run(async () => {
      if (!view) return;
      if ('topic' in placement && placement.topic === topic) return;
      const layout = nextLayout(view.groups, topic, placement);
      const changed = view.groups.filter((g) => JSON.stringify(g.rows) !== JSON.stringify(layout.get(g.id)));
      await Promise.all(changed.map((g) => api.setGroupRows(g.id, layout.get(g.id) ?? [])));
    });

  /** Puts a topic in a group at the end of the layout, or removes it when target is null. */
  const moveTopic = (topic: string, target: GroupInfo | null) =>
    applyPlacement(topic, target ? { kind: 'group-end', groupId: target.id } : { kind: 'ungrouped' });

  const onDragOver = (event: DragOverEvent) => setHint(placementFor(event));

  const onDragEnd = (event: DragEndEvent) => {
    const placement = placementFor(event);
    setHint(null);
    if (placement) void applyPlacement(String(event.active.id).slice('drag:'.length), placement);
  };

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={collision}
      onDragOver={onDragOver}
      onDragEnd={onDragEnd}
      onDragCancel={() => setHint(null)}
    >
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
        </nav>

        {error && <p className="retro-alert" role="alert">{error}</p>}

        {!view && <p className="retro-dim">NO VIEWS CONFIGURED. CREATE ONE WITH + VIEW.</p>}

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
                      {group.collapsed ? '▸' : '▾'} {group.name.toUpperCase()}{' '}
                      <span className="retro-dim">[{visible.length}]</span>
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
                        <AddToGroup options={ungrouped} label="ADD WIDGET…" onPick={(topic) => void moveTopic(topic, group)} />
                      </span>
                    )}
                  </header>
                  {!group.collapsed && (
                    <div className="group-body">
                      <RowGap groupId={group.id} index={0} editing={editing} />
                      {group.rows.map((row, rowIndex) => {
                        const shown = row.filter((t) => enabledSet.has(t));
                        return (
                          <Fragment key={rowIndex}>
                            {shown.length > 0 && (
                              <div className="widget-row">
                                {shown.map((topic, i) => (
                                  <Fragment key={topic}>
                                    <SlotDrop side="before" topic={topic} editing={editing} />
                                    <DraggableWidget
                                      topic={topic}
                                      editing={editing}
                                      hint={hintFor(hint, topic)}
                                      onExpand={() => setExpanded(topic)}
                                    >
                                      {editing && (
                                        <MoveWidget
                                          groups={view.groups}
                                          currentId={group.id}
                                          onPick={(target) => void moveTopic(topic, target)}
                                        />
                                      )}
                                    </DraggableWidget>
                                    {i === shown.length - 1 && <SlotDrop side="after" topic={topic} editing={editing} />}
                                  </Fragment>
                                ))}
                              </div>
                            )}
                            <RowGap groupId={group.id} index={rowIndex + 1} editing={editing} />
                          </Fragment>
                        );
                      })}
                      {visible.length === 0 && <p className="retro-dim">NO WIDGETS IN THIS GROUP</p>}
                      <EndDrop groupId={group.id} editing={editing} />
                    </div>
                  )}
                </section>
              );
            })}

            {(ungrouped.length > 0 || editing) && (
              <section className="group">
                <header className="group-header">
                  <span className="retro-dim">UNGROUPED [{ungrouped.length}]</span>
                </header>
                <UngroupedDrop editing={editing}>
                  {ungrouped.map((topic) => (
                    <DraggableWidget
                        key={topic}
                        topic={topic}
                        editing={editing}
                        hint={undefined}
                        dropTarget={false}
                        onExpand={() => setExpanded(topic)}
                      >
                      {editing && (
                        <MoveWidget groups={view.groups} currentId={null} onPick={(target) => void moveTopic(topic, target)} />
                      )}
                    </DraggableWidget>
                  ))}
                </UngroupedDrop>
              </section>
            )}
          </>
        )}

        {expanded && <ExpandedWidget topic={expanded} onClose={() => setExpanded(null)} />}
      </div>
    </DndContext>
  );
}

/**
 * A widget filling the whole window, in browser fullscreen where the browser allows it.
 * Closed with its button, the Escape key, or by leaving fullscreen.
 */
function ExpandedWidget({ topic, onClose }: { topic: string; onClose: () => void }) {
  // The effects below run once per open, so they read the latest close handler through a ref.
  const closeRef = useRef(onClose);
  useEffect(() => {
    closeRef.current = onClose;
  });

  // Charts take a fixed pixel height, so size them from the space the window leaves below the title and readouts.
  const bodyRef = useRef<HTMLDivElement>(null);
  const [chartHeight, setChartHeight] = useState<number | null>(null);
  useEffect(() => {
    const element = bodyRef.current;
    if (!element) return;
    const update = () => setChartHeight(Math.min(900, Math.max(160, element.clientHeight - 220)));
    update();
    const observer = new ResizeObserver(update);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closeRef.current();
    };
    const onFullscreenChange = () => {
      if (!document.fullscreenElement) closeRef.current();
    };
    window.addEventListener('keydown', onKey);
    document.addEventListener('fullscreenchange', onFullscreenChange);
    // Needs the tap that opened the widget as its user gesture; browsers that refuse it still get the full window.
    document.documentElement.requestFullscreen?.().catch(() => undefined);
    return () => {
      window.removeEventListener('keydown', onKey);
      document.removeEventListener('fullscreenchange', onFullscreenChange);
      if (document.fullscreenElement) void document.exitFullscreen();
    };
  }, []);

  return (
    <div className="widget-overlay" role="dialog" aria-modal="true" aria-label={topic}>
      <button type="button" className="retro-button widget-overlay-close" onClick={() => onClose()}>
        ✕
      </button>
      <div className="widget-overlay-body" ref={bodyRef}>
        <ChartHeightContext.Provider value={chartHeight}>
          <WidgetPanel topic={topic} />
        </ChartHeightContext.Provider>
      </div>
    </div>
  );
}

function hintFor(hint: Placement | null, topic: string): 'before' | 'after' | 'above' | 'below' | undefined {
  return hint && 'topic' in hint && hint.topic === topic ? hint.kind : undefined;
}

function DraggableWidget({
  topic,
  editing,
  hint,
  dropTarget = true,
  onExpand,
  children,
}: {
  topic: string;
  editing: boolean;
  hint: 'before' | 'after' | 'above' | 'below' | undefined;
  dropTarget?: boolean;
  onExpand?: () => void;
  children?: ReactNode;
}) {
  const { attributes, listeners, setNodeRef: setDragRef, transform, isDragging } = useDraggable({
    id: `drag:${topic}`,
    disabled: !editing,
  });
  const { setNodeRef: setDropRef } = useDroppable({ id: `widget:${topic}`, disabled: !editing || !dropTarget });

  const classes = ['widget-cell', editing && 'is-editing', isDragging && 'is-dragging', hint && `hint-${hint}`]
    .filter(Boolean)
    .join(' ');
  return (
    <div
      ref={(element) => {
        setDragRef(element);
        setDropRef(element);
      }}
      className={classes}
      style={transform ? { transform: `translate3d(${transform.x}px, ${transform.y}px, 0)` } : undefined}
    >
      {editing && (
        <button type="button" className="drag-handle" aria-label={`Drag ${topic}`} {...attributes} {...listeners}>
          ⠿
        </button>
      )}
      <WidgetPanel topic={topic} onExpand={onExpand}>
        {children}
      </WidgetPanel>
    </div>
  );
}

/** A thin strip beside a widget in its row. Dropping here inserts the widget next to it. */
function SlotDrop({ side, topic, editing }: { side: 'before' | 'after'; topic: string; editing: boolean }) {
  const { setNodeRef, isOver } = useDroppable({ id: `slot:${side}:${topic}`, disabled: !editing });
  if (!editing) return null;
  return <div ref={setNodeRef} className={`slot-drop ${isOver ? 'is-over' : ''}`} />;
}

/** A thin strip between rows. Dropping here starts a new row at this position. */
function RowGap({ groupId, index, editing }: { groupId: number; index: number; editing: boolean }) {
  const { setNodeRef, isOver } = useDroppable({ id: `gap:${groupId}:${index}`, disabled: !editing });
  if (!editing) return null;
  return <div ref={setNodeRef} className={`row-gap ${isOver ? 'is-over' : ''}`} />;
}

function EndDrop({ groupId, editing }: { groupId: number; editing: boolean }) {
  const { setNodeRef, isOver } = useDroppable({ id: `end:${groupId}`, disabled: !editing });
  if (!editing) return null;
  return (
    <div ref={setNodeRef} className={`group-end-drop ${isOver ? 'is-over' : ''}`}>
      DROP HERE TO ADD A ROW
    </div>
  );
}

function UngroupedDrop({ editing, children }: { editing: boolean; children: ReactNode }) {
  const { setNodeRef, isOver } = useDroppable({ id: 'ungrouped', disabled: !editing });
  return (
    <div ref={setNodeRef} className={`widget-row ungrouped-drop ${isOver ? 'is-over' : ''}`}>
      {children}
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
