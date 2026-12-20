/**
 * Controls the dashboard uses. Under STATION and NOSTROMO they render the retro markup they always had.
 * Under EVA they render the Evangelion components in web/src/eva.
 */
import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode } from 'react';
import { useDashboard } from '../state/DashboardContext';
import { EvaAlert, EvaBadge, EvaButton, EvaCheckbox, EvaInput, EvaSegmentedControl, EvaSelect, EvaSwitch, EvaTable } from '../eva/components';
import { Plate, Readout, Sparkline, Toggle, type PlateTone } from '../widgets/builtin';

/** True when the EVA theme is active. */
export function useEva(): boolean {
  return useDashboard().state?.theme === 'eva';
}

// Buttons and tabs

export function UiButton({
  variant = 'button',
  active = false,
  className,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'button' | 'danger' | 'primary' | 'tab'; active?: boolean }) {
  const eva = useEva();
  if (eva) {
    const evaVariant = variant === 'danger' ? 'emergency' : variant === 'primary' ? 'primary' : 'secondary';
    return <EvaButton variant={evaVariant} className={className} aria-pressed={variant === 'tab' ? active : undefined} {...rest} />;
  }
  const kind = variant === 'tab' ? 'retro-tab' : 'retro-button';
  const classes = [kind, variant === 'danger' && 'retro-danger', active && 'is-active', className].filter(Boolean).join(' ');
  return <button type="button" className={classes} {...rest} />;
}

/** Row of tabs. Selecting one calls onChange with its value. */
export function UiTabs({
  items,
  value,
  onChange,
  trailing,
}: {
  items: { value: string; label: string }[];
  value: string | null;
  onChange: (value: string) => void;
  trailing?: ReactNode;
}) {
  const eva = useEva();
  if (eva) {
    // The tab list alone, not EvaTabs: EvaTabs adds a panel block, which breaks these inline bars.
    return (
      <>
        <div className="eu-tablist" role="tablist">
          {items.map((item) => (
            <button
              key={item.value}
              type="button"
              role="tab"
              aria-selected={item.value === value}
              className="eu-tab"
              onClick={() => onChange(item.value)}
            >
              {item.label}
            </button>
          ))}
        </div>
        {trailing}
      </>
    );
  }
  return (
    <>
      {items.map((item) => (
        <UiButton key={item.value} variant="tab" active={item.value === value} onClick={() => onChange(item.value)}>
          {item.label}
        </UiButton>
      ))}
      {trailing}
    </>
  );
}

// Switches, status, tags, notices

export function UiSwitch({
  checked,
  onChange,
  label,
  disabled,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
  disabled?: boolean;
}) {
  const eva = useEva();
  if (eva) return <EvaSwitch checked={checked} onCheckedChange={onChange} label={label} disabled={disabled} />;
  return <Toggle on={checked} onChange={onChange} disabled={disabled} />;
}

export function UiStatus({ tone, label }: { tone: PlateTone; label: string }) {
  const eva = useEva();
  if (eva) {
    const variant = { ok: 'nominal', warn: 'warning', alert: 'alert', neutral: 'monolith' }[tone];
    return <EvaBadge variant={variant}>{label}</EvaBadge>;
  }
  return <Plate tone={tone} label={label} />;
}

export function UiTag({ children }: { children: ReactNode }) {
  const eva = useEva();
  return eva ? <EvaBadge variant="primary">{children}</EvaBadge> : <span className="retro-tag">{children}</span>;
}

export function UiNotice({ children }: { children: ReactNode }) {
  const eva = useEva();
  if (eva) return <EvaAlert variant="alert" title={children} />;
  return (
    <p className="retro-alert" role="alert">
      {children}
    </p>
  );
}

// Form controls

export function UiInput({ className, ...rest }: InputHTMLAttributes<HTMLInputElement>) {
  const eva = useEva();
  if (eva) return <EvaInput className={className} {...rest} />;
  return <input className={['retro-input', className].filter(Boolean).join(' ')} {...rest} />;
}

export function UiSelect({
  value,
  onChange,
  options,
  label,
  className,
}: {
  value: string;
  onChange: (next: string) => void;
  options: { value: string; label: string }[];
  label: string;
  className?: string;
}) {
  const eva = useEva();
  if (eva) return <EvaSelect value={value} onValueChange={onChange} items={options} label={label} />;
  return (
    <select className={['retro-select', className].filter(Boolean).join(' ')} aria-label={label} value={value} onChange={(e) => onChange(e.target.value)}>
      {options.map((option) => (
        <option key={option.value} value={option.value}>
          {option.label}
        </option>
      ))}
    </select>
  );
}

/** Checkbox with optional visible text. Without text it is a bare box labelled by ariaLabel. */
export function UiCheckbox({
  checked,
  onChange,
  label,
  ariaLabel,
  disabled,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label?: ReactNode;
  ariaLabel?: string;
  disabled?: boolean;
}) {
  const eva = useEva();
  if (eva) {
    return <EvaCheckbox checked={checked} onCheckedChange={onChange} label={label} ariaLabel={ariaLabel} disabled={disabled} />;
  }
  return (
    <label className="retro-check">
      <input type="checkbox" checked={checked} disabled={disabled} aria-label={label ? undefined : ariaLabel} onChange={(e) => onChange(e.target.checked)} />
      {label}
    </label>
  );
}

/** Pick one of a few options. Retro uses a dropdown; EVA uses a segmented control. */
export function UiChoice({
  value,
  onChange,
  options,
  label,
}: {
  value: string;
  onChange: (next: string) => void;
  options: { value: string; label: string }[];
  label: string;
}) {
  const eva = useEva();
  if (eva) return <EvaSegmentedControl value={value} onValueChange={onChange} items={options} />;
  return <UiSelect value={value} onChange={onChange} options={options} label={label} />;
}

// Tables

export function UiTable({ head, children }: { head: ReactNode[]; children: ReactNode }) {
  const eva = useEva();
  if (eva) return <EvaTable head={head}>{children}</EvaTable>;
  return (
    <div className="table-scroll">
      <table className="retro-table">
        <thead>
          <tr>
            {head.map((h, i) => (
              <th key={i}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}

// Panels, titles and readouts

export function UiPanel({ children }: { children: ReactNode }) {
  return useEva() ? <section className="eu-panel">{children}</section> : <section className="retro-panel">{children}</section>;
}

export function UiPanelHeader({ children }: { children: ReactNode }) {
  return useEva() ? <div className="eu-panel-head">{children}</div> : <header className="retro-panel-header">{children}</header>;
}

export function UiPanelTitle({ children }: { children: ReactNode }) {
  return useEva() ? <span className="eu-panel-title">{children}</span> : <span className="retro-panel-title">{children}</span>;
}

/** A labelled number. Under EVA it is the library's stat tile when one is installed. */
export function UiReadout({ label, value, unit }: { label: string; value: string; unit?: string }) {
  const { libraryComponent } = useDashboard();
  const eva = useEva();
  if (!eva) return <Readout label={label} value={value} unit={unit} />;
  const StatTile = libraryComponent('StatTile');
  if (StatTile) return <StatTile label={label} value={value} unit={unit} tone="default" />;
  return (
    <div className="eu-kpi-card">
      <span className="ui-dim">{label}</span>
      <span className="ui-readout-value">
        {value}
        {unit && <span className="ui-readout-unit"> {unit}</span>}
      </span>
    </div>
  );
}

/** Recent values as a line. Under EVA the line comes from the library's chart, so nothing is drawn without it. */
export function UiSparkline({ values }: { values: number[] }) {
  return useEva() ? null : <Sparkline values={values} />;
}
