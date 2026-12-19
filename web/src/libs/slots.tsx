import type { ComponentType, ReactNode } from 'react';
import type { SlotName } from '../types';

/** Generic props every slot understands. Each slot picks the ones its component takes. */
export interface SlotProps {
  value?: number | string | null;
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
  }
}
