import type { ComponentType, ReactNode } from 'react';
import type { SlotName } from '../types';

/** Generic props every slot understands. Each slot picks the ones its component takes. */
export interface SlotProps {
  value?: number | string | null;
  // Charts
  data?: Record<string, number | string>[];
  xKey?: string;
  series?: { key: string; label: string; tone: string }[];
  // Level bars
  columns?: { key: string; label: string; value: number; max?: number }[];
  // Waveform
  phase?: number;
  readout?: { label: string; value: string; unit?: string };
  title?: string;
  // Hex field and alert flash
  mode?: 'operation' | 'breach';
  intensity?: number;
  open?: boolean;
  word?: string;
  variant?: 'emergency' | 'danger' | 'alert';
  /** Chart height in pixels. Expanded widgets pass one that fills the window. */
  height?: number;
  // Area chart
  curve?: 'natural' | 'linear' | 'step';
  axes?: boolean;
  formatY?: (value: number) => string;
  // Flow graph
  graph?: unknown;
  breached?: boolean;
  min?: number;
  max?: number;
  label?: string;
  caption?: string;
  unit?: string;
  checked?: boolean;
  onChange?: (checked: boolean) => void;
  tone?: string;
  children?: ReactNode;
}

type Component = ComponentType<Record<string, unknown>>;

/**
 * Renders a library component through the prop shape the dashboard expects for its slot.
 * Prop names follow the Evangelion UI docs; other libraries may need an adapter added here.
 */
export function renderSlotComponent(slot: SlotName, Component: Component, p: SlotProps): ReactNode {
  switch (slot) {
    case 'Shell':
      return <Component theme="original">{p.children}</Component>;
    case 'Switch':
      return <Component checked={p.checked} onCheckedChange={p.onChange} className="eu-switch" />;
    case 'Meter':
      return (
        <Component value={Number(p.value ?? 0)} min={p.min} max={p.max} label={p.label} showValue tone={p.tone ?? 'mint'} size="sm" />
      );
    case 'Progress':
      return (
        <Component
          value={p.value === null || p.value === undefined ? null : Number(p.value)}
          min={p.min}
          max={p.max}
          label={p.label}
          showValue
          tone={p.tone ?? 'mint'}
          size="sm"
        />
      );
    case 'StatTile':
      return <Component label={p.label} value={p.value} unit={p.unit} caption={p.caption} tone={p.tone ?? 'default'} />;
    case 'StatusPlate':
      return <Component tone={p.tone ?? 'neutral'} label={p.label} />;
    case 'LineChart':
      return (
        <Component
          data={p.data}
          xKey={p.xKey}
          series={p.series}
          curve={p.curve ?? 'linear'}
          max={p.max}
          formatY={p.formatY}
          ticks={3}
          height={p.height ?? 160}
        />
      );
    case 'AreaChart':
      return (
        <Component
          data={p.data}
          xKey={p.xKey}
          series={p.series}
          curve={p.curve ?? 'natural'}
          axes={p.axes ?? false}
          formatY={p.formatY}
          legend
          ticks={3}
          height={p.height ?? 180}
        />
      );
    case 'LevelBars':
      return <Component columns={p.columns} max={p.max ?? 100} />;
    case 'Waveform':
      return <Component phase={p.phase} title={p.title} readout={p.readout} height={p.height ?? 180} />;
    case 'HexField':
      return (
        <Component
          mode={p.mode}
          intensity={p.intensity}
          title={p.title}
          label={false}
          bands={false}
          frame={false}
          interactive={false}
        />
      );
    case 'AlertFlash':
      return <Component variant={p.variant ?? 'alert'} open={p.open} word={p.word} contained />;
    case 'Flow':
      return <Component graph={p.graph} breached={p.breached} height={p.height ?? 560} />;
  }
}
