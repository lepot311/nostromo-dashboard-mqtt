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

/** Tiny line of recent values, drawn without a library. */
export function Sparkline({ values: raw }: { values: number[] }) {
  // Rows may lack this field, so skip anything that isn't a number.
  const values = raw.filter((v) => Number.isFinite(v));
  if (values.length < 2) return <p className="ui-dim">COLLECTING…</p>;
  const low = Math.min(...values);
  const span = Math.max(...values) - low || 1;
  const points = values
    .map((v, i) => `${(i / (values.length - 1)) * 100},${100 - ((v - low) / span) * 100}`)
    .join(' ');
  return (
    <svg className="retro-sparkline" viewBox="0 0 100 100" preserveAspectRatio="none" role="img" aria-label="Recent values">
      <polyline points={points} />
    </svg>
  );
}
