import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useDashboard } from '../state/DashboardContext';
import { UiTabs } from '../ui/kit';
import type { TopicInfo, ViewInfo } from '../types';
import { isActive, isClosed, isOnline } from '../widgets/values';

/** How long a cell stays red after its topic sends a message. */
const FLASH_MS = 700;

/** The breached cell ids of the graph on screen, read by the step edges. */
const BreachContext = createContext<Set<string>>(new Set());

interface StepEdgeProps {
  id: string;
  sourceX: number;
  sourceY: number;
  targetX: number;
  targetY: number;
  sourceHandleId?: string | null;
  targetHandleId?: string | null;
}

/**
 * A link drawn as right-angle steps. It leaves the broker, climbs to its own lane above the stacks,
 * runs across above the columns, and drops into the gap before its stack, so no link crosses a stack.
 * A link turns red when either end is breached.
 */
function StepEdge({ id, sourceX, sourceY, targetX, targetY, sourceHandleId, targetHandleId }: StepEdgeProps) {
  const breached = useContext(BreachContext);
  const hot = breached.has(sourceHandleId ?? '') || breached.has(targetHandleId ?? '');
  const lane = Number(id.split('-')[1] ?? 0);
  const laneX = sourceX + 24 + lane * 8;
  // A handful of heights above the stacks, so every lane stays inside the frame the fit leaves.
  const laneY = -10 - (lane % 5) * 6;
  const dropX = targetX - 20 - (lane % 4) * 6;
  const d = `M ${sourceX} ${sourceY} H ${laneX} V ${laneY} H ${dropX} V ${targetY} H ${targetX}`;
  return <path className="eu-flow-edge" data-state={hot ? 'breach' : 'ok'} data-weight={1} d={d} fill="none" />;
}

// Module-level, so React Flow keeps the same edge component between renders.
const edgeTypes = { evaLink: StepEdge };

interface FlowCell {
  id: string;
  label?: string;
}

interface FlowNode {
  id: string;
  type: 'stack';
  size?: 'md' | 'lg';
  position: { x: number; y: number };
  name: string;
  cells: FlowCell[];
}

interface FlowGraph {
  nodes: FlowNode[];
  links: { id: string; from: string; to: string }[];
}

/** A stack on the map: a name and the widgets inside it. */
interface StackSpec {
  name: string;
  topics: TopicInfo[];
}

type MapMode = 'tree' | 'groups';

/** Whether a widget needs attention: an offline device, motion, or an open contact. */
export function needsAttention(topic: TopicInfo): boolean {
  if (topic.type === 'active') return isOnline(topic.value) === false;
  if (topic.type === 'motion') return isActive(topic.value);
  if (topic.type === 'contact') return isClosed(topic.value) === false;
  return false;
}

/** One stack per first topic segment, in name order. */
export function treeStacks(topics: TopicInfo[]): StackSpec[] {
  const prefixes = new Map<string, TopicInfo[]>();
  for (const topic of topics) {
    const slash = topic.topic.indexOf('/');
    const prefix = slash === -1 ? topic.topic : topic.topic.slice(0, slash);
    prefixes.set(prefix, [...(prefixes.get(prefix) ?? []), topic]);
  }
  return [...prefixes.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([name, list]) => ({ name, topics: list }));
}

/** One stack per dashboard group in the view, in the order the dashboard shows them, plus any ungrouped widgets. */
export function groupStacks(view: ViewInfo, topics: TopicInfo[]): StackSpec[] {
  const byTopic = new Map(topics.map((t) => [t.topic, t]));
  const grouped = new Set<string>();
  const stacks: StackSpec[] = view.groups.map((group) => {
    const members = group.rows.flat().map((t) => byTopic.get(t)).filter((t): t is TopicInfo => !!t && t.enabled);
    members.forEach((t) => grouped.add(t.topic));
    return { name: group.name, topics: members };
  });
  const ungrouped = topics.filter((t) => t.enabled && !grouped.has(t.topic));
  if (ungrouped.length > 0) stacks.push({ name: 'UNGROUPED', topics: ungrouped });
  return stacks.filter((s) => s.topics.length > 0);
}

const FIRST_COLUMN_X = 240;
/** Room above the first row, for the step lines that climb out of the broker. */
const TOP_MARGIN = 60;
const COLUMN_WIDTH = 340;

/** Height of a stack in graph units: its head and widget cells, plus the gap below it. */
const CELL_PITCH = 16;
const STACK_GAP = 40;
function stackHeight(stack: StackSpec): number {
  return 16 + (stack.topics.length + 1) * CELL_PITCH + STACK_GAP;
}

/**
 * Lays stacks out beside a broker node, filling a column down the window's height and starting the next
 * column when one would overflow. A topic's cell is breached (red) while it needs attention or is flashing
 * after a message; a breached cell also turns its stack's links red.
 */
export function buildGraph(
  stacks: StackSpec[],
  enabledCount: number,
  activity: Record<string, number>,
  now: number,
  maxHeight: number,
): { graph: FlowGraph; breached: string[]; bounds: { width: number; height: number } } {
  const nodes: FlowNode[] = [
    { id: 'broker', type: 'stack', position: { x: 0, y: TOP_MARGIN }, name: 'BROKER', cells: [{ id: 'broker_root', label: `${enabledCount} WIDGETS` }] },
  ];
  const links: FlowGraph['links'] = [];
  const breached: string[] = [];
  let column = 0;
  let y = 0;
  stacks.forEach((stack, index) => {
    if (y > 0 && y + stackHeight(stack) > maxHeight) {
      column += 1;
      y = 0;
    }
    const id = `p${index}`;
    // Cell ids must be unique across the whole graph, so each one carries its stack's id.
    const cells: FlowCell[] = [
      { id: `${id}_head`, label: stack.name },
      ...stack.topics.map((topic, j) => ({
        id: `${id}_c${j}`,
        label: `${needsAttention(topic) ? '! ' : ''}${topic.title ?? topic.topic.split('/').pop()}`,
      })),
    ];
    let anyBreached = false;
    stack.topics.forEach((topic, j) => {
      const flashing = now - (activity[topic.topic] ?? 0) < FLASH_MS;
      if (needsAttention(topic) || flashing) {
        breached.push(`${id}_c${j}`);
        anyBreached = true;
      }
    });
    if (anyBreached) breached.push(`${id}_head`);
    nodes.push({
      id,
      type: 'stack',
      size: 'lg',
      position: { x: FIRST_COLUMN_X + column * COLUMN_WIDTH, y: TOP_MARGIN + y },
      name: stack.name.toUpperCase(),
      cells,
    });
    links.push({ id: `link-${index}`, from: 'broker.broker_root', to: `${id}.${id}_head` });
    y += stackHeight(stack);
  });
  // Extent of everything drawn: the stacks with their labels to the right, and the step lanes above them.
  const width = Math.max(...nodes.map((n) => n.position.x)) + LABEL_ROOM;
  const height = Math.max(...nodes.map((n) => n.position.y + 16 + n.cells.length * CELL_PITCH)) + LANE_ROOM + LABEL_BELOW;
  return { graph: { nodes, links }, breached, bounds: { width, height } };
}

/** Room to the right of a stack for its labels, and above the first row for the step lanes. */
const LABEL_ROOM = 260;
const LANE_ROOM = 40;
/** Room under the last cell of a stack, for its name. */
const LABEL_BELOW = 60;
/** Columns are split so the graph fits the frame at about this zoom, keeping labels readable. */
const TARGET_ZOOM = 1.2;

/** The zoom and offset that show a graph of the given extent, centred in a frame, with a margin. */
export function fitViewport(
  bounds: { width: number; height: number },
  frame: { width: number; height: number },
): { x: number; y: number; zoom: number } {
  const margin = 24;
  const zoom = Math.min((frame.width - margin * 2) / bounds.width, (frame.height - margin * 2) / bounds.height, 2);
  return {
    x: (frame.width - bounds.width * zoom) / 2,
    y: margin,
    zoom,
  };
}

/** The topic tree or the dashboard's groups as an Evangelion flow graph, filling the window. Without the library it falls back to a list. */
export function MapPage() {
  const { state, libraryComponent, activity } = useDashboard();
  const [now, setNow] = useState(() => Date.now());
  const [frame, setFrame] = useState({ width: 1000, height: 560 });
  const [mode, setMode] = useState<MapMode>('tree');
  const [viewId, setViewId] = useState<number | null>(null);
  const container = useRef<HTMLDivElement>(null);

  // Re-evaluate flashing a few times a second, so cells go back to mint once their flash ends.
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 200);
    return () => window.clearInterval(timer);
  }, []);

  // Fill whatever the window leaves below the map's top edge. Measured after every render, since the
  // controls above the map can change height, and only stored when the size really changes.
  useLayoutEffect(() => {
    const element = container.current;
    if (!element) return;
    const measure = () => {
      const rect = element.getBoundingClientRect();
      const next = { width: rect.width, height: Math.max(360, window.innerHeight - rect.top - 12) };
      setFrame((previous) => (previous.width === next.width && previous.height === next.height ? previous : next));
    };
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  });

  if (!state) return <p className="ui-dim">ESTABLISHING LINK…</p>;

  const view = state.views.find((v) => v.id === viewId) ?? state.views[0];
  const enabledCount = state.topics.filter((t) => t.enabled).length;
  const stacks = mode === 'tree' ? treeStacks(state.topics.filter((t) => t.enabled)) : view ? groupStacks(view, state.topics) : [];

  const controls = (
    <div className="map-controls">
      <UiTabs
        items={[
          { value: 'tree', label: 'TOPIC TREE' },
          { value: 'groups', label: 'DASHBOARD GROUPS' },
        ]}
        value={mode}
        onChange={(next) => setMode(next as MapMode)}
      />
      {mode === 'groups' && state.views.length > 0 && (
        <UiTabs
          items={state.views.map((v) => ({ value: String(v.id), label: v.name.toUpperCase() }))}
          value={view ? String(view.id) : null}
          onChange={(next) => setViewId(Number(next))}
        />
      )}
    </div>
  );

  if (stacks.length === 0) {
    return (
      <div className="map-page">
        {controls}
        <p className="ui-dim">
          {mode === 'groups' && !view ? 'NO VIEWS TO MAP.' : 'NO ENABLED WIDGETS TO MAP. ENABLE TOPICS IN SETTINGS.'}
        </p>
      </div>
    );
  }

  const { graph, breached, bounds } = buildGraph(stacks, enabledCount, activity, now, frame.height / TARGET_ZOOM);
  const viewport = fitViewport(bounds, frame);
  const Flow = libraryComponent('Flow');
  const EvaShell = libraryComponent('Shell');
  const content = Flow ? (
    // Everything fits the window: no pan, zoom or controls.
    <BreachContext.Provider value={new Set(breached)}>
      <Flow
        // Re-mount when the frame changes, since the viewport is only read at mount.
        key={`${Math.round(frame.width)}x${Math.round(frame.height)}`}
        graph={graph}
        breached={breached}
        height={frame.height}
        edgeTypes={edgeTypes}
        interactive={false}
        controls={false}
        fitView={false}
        defaultViewport={viewport}
      />
    </BreachContext.Provider>
  ) : (
    <div className="map-fallback">
      {stacks.map((stack) => (
        <section key={stack.name}>
          <h3 className="ui-heading">{stack.name.toUpperCase()}</h3>
          <ul>
            {stack.topics.map((topic) => (
              <li key={topic.topic} className={needsAttention(topic) ? 'ui-alarm' : undefined}>
                {topic.title ?? topic.topic}
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );

  // The flow graph's styles live inside an Evangelion shell, so the page provides one.
  return (
    <div className="map-page">
      {controls}
      <div className="map-body" ref={container}>
        {EvaShell ? <EvaShell theme="original">{content}</EvaShell> : content}
      </div>
    </div>
  );
}
