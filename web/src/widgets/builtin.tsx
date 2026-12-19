import type { ReactNode } from 'react';

/** Retro controls used when no component library fills a slot. */

export function Toggle({ on, onChange, disabled }: { on: boolean; onChange: (on: boolean) => void; disabled?: boolean }) {
  return (
    <button
      type="button"
      className={`retro-toggle ${on ? 'is-on' : ''}`}
      aria-pressed={on}
      disabled={disabled}
      onClick={() => onChange(!on)}
    >
      <span className="retro-toggle-thumb" />
      <span className="retro-toggle-text">{on ? 'ON' : 'OFF'}</span>
    </button>
  );
}

export function Readout({ label, value, unit }: { label: string; value: string; unit?: string }): ReactNode {
  return (
    <div className="retro-readout">
      <span className="retro-readout-label">{label}</span>
      <span className="retro-readout-value">
        {value}
        {unit && <span className="retro-readout-unit"> {unit}</span>}
      </span>
    </div>
  );
}

export type PlateTone = 'neutral' | 'ok' | 'warn' | 'alert';

export function Plate({ tone, label }: { tone: PlateTone; label: string }) {
  return (
    <div className={`retro-plate tone-${tone}`} role="status">
      <span className="retro-led" />
      {label}
    </div>
  );
}
