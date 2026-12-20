import { createContext, useContext, type ReactNode } from 'react';
import { useDashboard } from '../state/DashboardContext';
import type { SlotName, TopicInfo } from '../types';
import type { SlotProps } from '../libs/slots';
import type { PlateTone } from './builtin';
import { UiReadout, UiSparkline, UiStatus, UiSwitch, useEva } from '../ui/kit';
import { formatNumber, isActive, isClosed, isOn, isOnline, numberOf, primaryNumber, preview } from './values';
import type { HistoryRow } from '../types';

/** Chart height for an expanded widget, or null when the widget is in the dashboard grid. */
export const ChartHeightContext = createContext<number | null>(null);

/** Panel for one MQTT topic. Its body is chosen by the widget's effective type. */
export function WidgetPanel({
  topic,
  children,
  onExpand,
}: {
  topic: string;
  children?: ReactNode;
  /** When set, the title opens the widget full screen. */
  onExpand?: () => void;
}) {
  const { topic: lookup, valueOf, renderSlot, state, isCached } = useDashboard();
  const eva = useEva();
  const info = lookup(topic);
  if (!info) return null;
  const cached = isCached(topic);

  const topicPosition = state?.topicPosition ?? 'top';
  const value = valueOf(topic);
  const title = info.title ?? topic;
  const body = <WidgetBody info={info} value={value} />;
  // Under EVA the whole app already sits in an Evangelion shell, so widgets don't add another.
  const shown = eva ? body : (renderSlot(topic, 'Shell', { children: <div className="retro-panel-body">{body}</div> }) ?? <div className="retro-panel-body">{body}</div>);
  const titleNode = onExpand ? (
    <button type="button" className={eva ? 'eu-dash-card-title ui-title-button' : 'retro-panel-title retro-panel-title-button'} onClick={onExpand}>
      {title}
    </button>
  ) : (
    <span className={eva ? 'eu-dash-card-title' : 'retro-panel-title'}>{title}</span>
  );
  const topicLine = <span className={eva ? 'ui-topic' : 'retro-panel-topic'}>{topic}</span>;

  if (eva) {
    return (
      <section className={`eu-dash-card widget widget-${info.type}`} aria-label={title}>
        <header className="eu-dash-card-head">
          <div className="ui-heading">
            {titleNode}
            {topicPosition === 'top' && topicLine}
          </div>
        </header>
        <div className="eu-dash-card-body">{shown}</div>
        {(topicPosition === 'bottom' || children) && (
          <footer className="ui-footer">
            {topicPosition === 'bottom' && topicLine}
            {children}
          </footer>
        )}
      </section>
    );
  }

  return (
    <section className={`retro-panel widget widget-${info.type}${cached ? ' is-cached' : ''}`} aria-label={title}>
      <header className="retro-panel-header">
        <div className="retro-panel-heading">
          {titleNode}
          {topicPosition === 'top' && topicLine}
        </div>
      </header>
      {shown}
      {(topicPosition === 'bottom' || children) && (
        <footer className="retro-panel-footer">
          {topicPosition === 'bottom' && topicLine}
          {children}
        </footer>
      )}
    </section>
  );
}

/** Alarm state and the plate wording for a status-type widget. */
function statusOf(info: TopicInfo, value: unknown): { alarm: boolean; tone: PlateTone; label: string } {
  if (info.type === 'contact') {
    const closed = isClosed(value);
    if (closed === undefined) return { alarm: false, tone: 'neutral', label: 'UNKNOWN' };
    return closed ? { alarm: false, tone: 'ok', label: 'CLOSED' } : { alarm: true, tone: 'warn', label: 'OPEN' };
  }
  if (info.type === 'motion') {
    const active = isActive(value);
    return active ? { alarm: true, tone: 'alert', label: 'MOTION' } : { alarm: false, tone: 'ok', label: 'CLEAR' };
  }
  const online = isOnline(value);
  if (online === undefined) return { alarm: false, tone: 'neutral', label: 'UNKNOWN' };
  return online ? { alarm: false, tone: 'ok', label: 'ONLINE' } : { alarm: true, tone: 'alert', label: 'OFFLINE' };
}

/** Last n numeric fields of the history as chart series. */
function seriesFor(rows: HistoryRow[], keys?: string[]): { key: string; label: string; tone: string }[] {
  const latest = rows[rows.length - 1];
  if (!latest) return [];
  const available = Object.keys(latest).filter((k) => k !== 't' && (!keys || keys.includes(k)));
  const tones = ['mint', 'amber', 'blue'];
  return available.slice(0, 3).map((key, i) => ({ key, label: key.toUpperCase(), tone: tones[i % tones.length] }));
}

function chartRows(rows: HistoryRow[]): Record<string, number | string>[] {
  return rows.map(({ t, ...fields }) => ({
    time: new Date(t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    ...fields,
  }));
}

/** The history field that holds a boolean-like type's state, from the latest sample. */
const TIMELINE_KEYS: Partial<Record<TopicInfo['type'], string[]>> = {
  light: ['state'],
  switch: ['state'],
  plug: ['state'],
  contact: ['contact'],
  motion: ['occupancy', 'motion', 'presence'],
  active: ['online', 'state', 'availability'],
};

function timelineKey(type: TopicInfo['type'], rows: HistoryRow[]): string | undefined {
  const latest = rows[rows.length - 1];
  if (!latest) return undefined;
  return (TIMELINE_KEYS[type] ?? []).find((key) => key in latest) ?? ('value' in latest ? 'value' : undefined);
}

/** A state chart's y-axis reads only 0 and 1. */
const binaryLabel = (value: number) => (value === 0 ? '0' : value === 1 ? '1' : '');

function WidgetBody({ info, value }: { info: TopicInfo; value: unknown }) {
  const { command, renderSlot, historyOf } = useDashboard();
  const height = useContext(ChartHeightContext) ?? undefined;
  const slot = (name: SlotName, props: SlotProps, fallback: ReactNode) => renderSlot(info.topic, name, props) ?? fallback;
  const rows = historyOf(info.topic);
  const on = isOn(value);
  const change = (next: boolean) => command(info.topic, next ? 'ON' : 'OFF');
  const toggle = slot('Switch', { checked: on, onChange: change }, <UiSwitch checked={on} onChange={change} label={info.title ?? info.topic} />);
  // A chart needs at least two samples; topics without numeric history fall back to the sparkline.
  const chart = (name: SlotName, props: SlotProps, fallback: ReactNode) =>
    rows.length >= 2 ? slot(name, props, fallback) : fallback;

  switch (info.visual) {
    case 'toggle':
      return <>{toggle}</>;

    case 'levels': {
      const power = numberOf(value, 'power');
      const fallback = power === undefined ? null : <UiReadout label="POWER" value={formatNumber(power)} unit="W" />;
      const levels =
        power === undefined
          ? null
          : slot(
              'LevelBars',
              { columns: [{ key: 'power', label: 'POWER', value: power, max: 2000 }], max: 2000 },
              fallback,
            );
      return (
        <>
          {toggle}
          {levels}
        </>
      );
    }

    case 'stat': {
      if (info.type === 'climate') {
        const temperature = numberOf(value, 'temperature');
        const humidity = numberOf(value, 'humidity');
        return (
          <>
            {temperature !== undefined &&
              slot(
                'StatTile',
                { label: 'TEMP', value: formatNumber(temperature), unit: '°C' },
                <UiReadout label="TEMP" value={formatNumber(temperature)} unit="°C" />,
              )}
            {humidity !== undefined &&
              slot(
                'Meter',
                { value: humidity, min: 0, max: 100, label: 'HUMIDITY' },
                <UiReadout label="HUMIDITY" value={formatNumber(humidity, 0)} unit="%" />,
              )}
          </>
        );
      }
      if (info.type === 'plug') {
        const power = numberOf(value, 'power');
        return (
          <>
            {toggle}
            {power !== undefined &&
              slot(
                'StatTile',
                { label: 'POWER', value: formatNumber(power), unit: 'W' },
                <UiReadout label="POWER" value={formatNumber(power)} unit="W" />,
              )}
          </>
        );
      }
      const reading = primaryNumber(value);
      const text = reading === undefined ? preview(value, null) : formatNumber(reading, 2);
      return slot('StatTile', { label: 'READING', value: text }, <UiReadout label="READING" value={text} />);
    }

    case 'area': {
      const series = seriesFor(rows, ['temperature', 'humidity']);
      const temperature = numberOf(value, 'temperature');
      const humidity = numberOf(value, 'humidity');
      return (
        <>
          <div className="readout-row">
            {temperature !== undefined && <UiReadout label="TEMP" value={formatNumber(temperature)} unit="°C" />}
            {humidity !== undefined && <UiReadout label="HUMIDITY" value={formatNumber(humidity, 0)} unit="%" />}
          </div>
          {chart(
            'AreaChart',
            { data: chartRows(rows), xKey: 'time', series, height },
            <UiSparkline values={rows.map((r) => r.temperature ?? r.value).filter((v): v is number => v !== undefined)} />,
          )}
        </>
      );
    }

    case 'timeline':
    case 'statusline': {
      // On/off history as a stepped area chart. A timeline keeps a switch's control or a status type's plate;
      // a statusline always shows a plate above the chart.
      const key = timelineKey(info.type, rows);
      const series = key ? [{ key, label: key.toUpperCase(), tone: 'amber' }] : [];
      const plate = () => {
        const { tone, label } = ['light', 'switch', 'plug'].includes(info.type)
          ? { tone: isOn(value) ? ('ok' as const) : ('neutral' as const), label: isOn(value) ? 'ON' : 'OFF' }
          : statusOf(info, value);
        return slot('StatusPlate', { tone, label }, <UiStatus tone={tone} label={label} />);
      };
      const control =
        info.visual === 'statusline'
          ? plate()
          : ['light', 'switch', 'plug'].includes(info.type)
            ? toggle
            : ['contact', 'motion', 'active'].includes(info.type)
              ? plate()
              : null;
      return (
        <>
          {control}
          {chart(
            'LineChart',
            { data: chartRows(rows), xKey: 'time', series, curve: 'step', max: 1, formatY: binaryLabel, height },
            <UiSparkline values={key ? rows.map((r) => r[key]) : []} />,
          )}
        </>
      );
    }

    case 'line': {
      const reading = primaryNumber(value);
      const series = seriesFor(rows);
      const key = series[0]?.key;
      return (
        <>
          {reading !== undefined && <UiReadout label="READING" value={formatNumber(reading, 2)} />}
          {chart(
            'LineChart',
            { data: chartRows(rows), xKey: 'time', series, height },
            <UiSparkline values={key ? rows.map((r) => r[key]) : []} />,
          )}
        </>
      );
    }

    case 'wave': {
      const reading = primaryNumber(value);
      const samples = rows.map((r) => r.value).filter((v): v is number => typeof v === 'number');
      const low = Math.min(...samples);
      const high = Math.max(...samples);
      const position = reading === undefined || samples.length === 0 ? 0.5 : (reading - low) / (high - low || 1);
      const phase = Math.max(-50, Math.min(50, (position - 0.5) * 100));
      const text = reading === undefined ? '—' : formatNumber(reading, 2);
      return slot(
        'Waveform',
        { phase, title: 'SIGNAL', readout: { label: 'READING', value: text }, height },
        <UiReadout label="READING" value={text} />,
      );
    }

    case 'plate': {
      const { tone, label } = statusOf(info, value);
      return slot('StatusPlate', { tone, label }, <UiStatus tone={tone} label={label} />);
    }

    case 'hex': {
      const { alarm, tone, label } = statusOf(info, value);
      return slot(
        'HexField',
        { mode: alarm ? 'breach' : 'operation', intensity: alarm ? 90 : 40, title: label },
        <UiStatus tone={tone} label={label} />,
      );
    }

    case 'alert': {
      const { alarm, tone, label } = statusOf(info, value);
      return (
        <>
          {slot('AlertFlash', { variant: 'alert', open: alarm, word: label }, null)}
          <UiStatus tone={tone} label={label} />
        </>
      );
    }

    case 'raw':
      return <pre className="ui-raw">{preview(value, null)}</pre>;

    default:
      return <UiStatus tone="neutral" label="UNSUPPORTED" />;
  }
}
