import { useEffect, useRef, useState } from 'react';
import { useDashboard } from '../state/DashboardContext';
import { UiTabs } from '../ui/kit';
import type { TopicInfo, ViewInfo } from '../types';
import { isActive, isClosed, isOnline } from '../widgets/values';

/** How long a cell stays red after its topic sends a message. */
const FLASH_MS = 700;

interface FlowCell {
  id: string;
  label?: string;
}

interface FlowNode {
  id: string;
  type: 'stack';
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

/**
 * Lays stacks out beside a broker node, one link per stack. A topic's cell is breached (red) while it
 * needs attention or is flashing after a message; a breached cell also turns its stack's links red.
 */
export function buildGraph(
  stacks: StackSpec[],
  enabledCount: number,
  activity: Record<string, number>,
  now: number,
): { graph: FlowGraph; breached: string[] } {
  const nodes: FlowNode[] = [
    { id: 'broker', type: 'stack', position: { x: 0, y: 0 }, name: 'BROKER', cells: [{ id: 'broker_root', label: `${enabledCount} WIDGETS` }] },
  ];
  const links: FlowGraph['links'] = [];
  const breached: string[] = [];
  let y = 0;
  stacks.forEach((stack, index) => {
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
    nodes.push({ id, type: 'stack', position: { x: 280, y }, name: stack.name.toUpperCase(), cells });
    links.push({ id: `link-${index}`, from: 'broker.broker_root', to: `${id}.${id}_head` });
    y += 60 + cells.length * 28;
  });
  return { graph: { nodes, links }, breached };
}

/** The topic tree or the dashboard's groups as an Evangelion flow graph, filling the window. Without the library it falls back to a list. */
export function MapPage() {
  const { state, libraryComponent, activity } = useDashboard();
  const [now, setNow] = useState(() => Date.now());
  const [height, setHeight] = useState(560);
  const [mode, setMode] = useState<MapMode>('tree');
  const [viewId, setViewId] = useState<number | null>(null);
  const container = useRef<HTMLDivElement>(null);

  // Re-evaluate flashing a few times a second, so cells go back to mint once their flash ends.
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 200);
    return () => window.clearInterval(timer);
  }, []);

  // Fill whatever the window leaves below the map's top edge. Runs again once state arrives and the map mounts.
  const ready = state !== null;
  useEffect(() => {
    const element = container.current;
    if (!element) return;
    const update = () => setHeight(Math.max(360, window.innerHeight - element.getBoundingClientRect().top - 12));
    update();
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, [ready, mode, viewId, state?.topics.length]);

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

  const { graph, breached } = buildGraph(stacks, enabledCount, activity, now);
  const Flow = libraryComponent('Flow');
  const EvaShell = libraryComponent('Shell');
  const content = Flow ? (
    <Flow graph={graph} breached={breached} height={height} />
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
