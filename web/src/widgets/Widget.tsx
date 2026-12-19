import type { ReactNode } from 'react';
import { useDashboard } from '../state/DashboardContext';
import type { SlotName, TopicInfo } from '../types';
import { SYSTEM_LABELS } from '../types';
import type { SlotProps } from '../libs/slots';
import { Plate, Readout, Toggle, type PlateTone } from './builtin';
import { formatNumber, isActive, isClosed, isOn, isOnline, numberOf, primaryNumber, preview } from './values';

/** Panel for one MQTT topic. Its body is chosen by the widget's effective type. */
export function WidgetPanel({ topic, children }: { topic: string; children?: ReactNode }) {
  const { topic: lookup, valueOf, renderSlot } = useDashboard();
  const info = lookup(topic);
  if (!info) return null;

  const value = valueOf(topic);
  const body = (
    <div className="retro-panel-body">
      <WidgetBody info={info} value={value} />
    </div>
  );
  return (
    <section className={`retro-panel widget widget-${info.type}`} aria-label={info.title ?? topic}>
      <header className="retro-panel-header">
        <span className="retro-panel-title">{info.title ?? topic}</span>
        <span className="retro-panel-system">{SYSTEM_LABELS[info.system]}</span>
      </header>
      {renderSlot(topic, 'Shell', { children: body }) ?? body}
      <footer className="retro-panel-footer">
        <span className="retro-panel-topic">{topic}</span>
        {children}
      </footer>
    </section>
  );
}

function WidgetBody({ info, value }: { info: TopicInfo; value: unknown }) {
  const { command, renderSlot } = useDashboard();
  const slot = (name: SlotName, props: SlotProps, fallback: ReactNode) => renderSlot(info.topic, name, props) ?? fallback;

  switch (info.type) {
    case 'light':
    case 'switch':
    case 'plug': {
      const on = isOn(value);
      const change = (next: boolean) => command(info.topic, next ? 'ON' : 'OFF');
      const power = numberOf(value, 'power');
      return (
        <>
          {slot('Switch', { checked: on, onChange: change }, <Toggle on={on} onChange={change} />)}
          {power !== undefined &&
            slot(
              'StatTile',
              { label: 'POWER', value: formatNumber(power), unit: 'W' },
              <Readout label="POWER" value={formatNumber(power)} unit="W" />,
            )}
        </>
      );
    }
    case 'climate': {
      const temperature = numberOf(value, 'temperature');
      const humidity = numberOf(value, 'humidity');
      return (
        <>
          {temperature !== undefined &&
            slot(
              'StatTile',
              { label: 'TEMP', value: formatNumber(temperature), unit: '°C' },
              <Readout label="TEMP" value={formatNumber(temperature)} unit="°C" />,
            )}
          {humidity !== undefined &&
            slot(
              'Meter',
              { value: humidity, min: 0, max: 100, label: 'HUMIDITY' },
              <Readout label="HUMIDITY" value={formatNumber(humidity, 0)} unit="%" />,
            )}
        </>
      );
    }
    case 'contact': {
      const closed = isClosed(value);
      const tone: PlateTone = closed === undefined ? 'neutral' : closed ? 'ok' : 'warn';
      const label = closed === undefined ? 'UNKNOWN' : closed ? 'CLOSED' : 'OPEN';
      return slot('StatusPlate', { tone, label }, <Plate tone={tone} label={label} />);
    }
    case 'motion': {
      const active = isActive(value);
      const tone: PlateTone = active ? 'alert' : 'ok';
      const label = active ? 'MOTION' : 'CLEAR';
      return slot('StatusPlate', { tone, label }, <Plate tone={tone} label={label} />);
    }
    case 'active': {
      const online = isOnline(value);
      const tone: PlateTone = online === undefined ? 'neutral' : online ? 'ok' : 'alert';
      const label = online === undefined ? 'UNKNOWN' : online ? 'ONLINE' : 'OFFLINE';
      return slot('StatusPlate', { tone, label }, <Plate tone={tone} label={label} />);
    }
    case 'sensor': {
      const reading = primaryNumber(value);
      const text = reading === undefined ? preview(value, null) : formatNumber(reading, 2);
      return slot('StatTile', { label: 'READING', value: text }, <Readout label="READING" value={text} />);
    }
    case 'raw':
      return <pre className="retro-raw">{preview(value, null)}</pre>;
  }
}
