/**
 * Evangelion UI components built from the markup in its docs. The registry ships styles for these
 * but no code, so the markup and class names come from https://www.ff.bio/ui/evangelion/components.
 * Styles only apply inside an Evangelion shell (EvaShell), so use these inside one.
 */
import {
  useEffect,
  useId,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
  type TextareaHTMLAttributes,
} from 'react';

function cx(...names: (string | false | null | undefined)[]): string {
  return names.filter(Boolean).join(' ');
}

/** Controlled-or-uncontrolled state, so each component works either way. */
function useControllable<T>(value: T | undefined, initial: T, onChange?: (next: T) => void): [T, (next: T) => void] {
  const [inner, setInner] = useState<T>(initial);
  const current = value ?? inner;
  const set = (next: T) => {
    if (value === undefined) setInner(next);
    onChange?.(next);
  };
  return [current, set];
}

// Buttons, badges, alerts and other static pieces

export function EvaButton({
  variant = 'secondary',
  className,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: string }) {
  return <button type="button" className={cx('eu-btn', className)} data-variant={variant} {...rest} />;
}

export function EvaBadge({ variant = 'blue', children }: { variant?: string; children: ReactNode }) {
  return (
    <span className="eu-badge" data-variant={variant}>
      {children}
    </span>
  );
}

export function EvaAlert({
  variant = 'warning',
  jp,
  title,
  children,
  live = true,
}: {
  variant?: string;
  jp?: string;
  title: ReactNode;
  children?: ReactNode;
  /** Nominal alerts report without interrupting, so they use role=status. */
  live?: boolean;
}) {
  return (
    <div className="eu-alert" data-variant={variant} role={live && variant !== 'nominal' ? 'alert' : 'status'}>
      <div className="eu-alert-rail" aria-hidden />
      <div className="eu-alert-body">
        <div className="eu-alert-head">
          {jp && <span className="eu-alert-jp">{jp}</span>}
          <span className="eu-alert-title">{title}</span>
        </div>
        {children && <p className="eu-alert-desc">{children}</p>}
      </div>
    </div>
  );
}

export function EvaToast({ variant = 'emergency', jp, children }: { variant?: string; jp?: string; children: ReactNode }) {
  return (
    <div className="eu-toast" data-variant={variant} role="status">
      {jp && <span className="eu-toast-jp">{jp}</span>}
      <span className="eu-toast-msg">{children}</span>
    </div>
  );
}

export function EvaCard({ top, number, label }: { top: ReactNode; number?: ReactNode; label?: ReactNode }) {
  return (
    <article className="eu-monolith-card">
      <div className="eu-mono-top">{top}</div>
      {number !== undefined && <div className="eu-mono-num">{number}</div>}
      {label !== undefined && <div className="eu-mono-label">{label}</div>}
    </article>
  );
}

export function EvaTable({ head, children }: { head: ReactNode[]; children: ReactNode }) {
  // Scrolls sideways inside its own box, so the page itself doesn't scroll and columns keep their width.
  return (
    <div className="table-scroll">
      <div className="eu-table-wrap">
        <table className="eu-table">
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
    </div>
  );
}

// Text input

export function EvaInput(props: InputHTMLAttributes<HTMLInputElement>) {
  return <input className={cx('eu-input', props.className)} {...props} />;
}

export function EvaTextarea(props: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea className={cx('eu-input', props.className)} {...props} />;
}

export function EvaInputGroup({ value, onValueChange, placeholder, label }: {
  value: string;
  onValueChange: (next: string) => void;
  placeholder?: string;
  label: string;
}) {
  return (
    <div className="eu-input-group">
      <EvaInput
        aria-label={label}
        placeholder={placeholder}
        value={value}
        onChange={(e) => onValueChange(e.target.value)}
      />
      <button type="button" className="eu-input-clear" onClick={() => onValueChange('')} aria-label="Clear">
        CLR
      </button>
    </div>
  );
}

// Switches, checkboxes, radios, sliders, toggles

export function EvaSwitch({
  checked,
  onCheckedChange,
  label,
  disabled,
}: {
  checked?: boolean;
  onCheckedChange?: (next: boolean) => void;
  label?: string;
  disabled?: boolean;
}) {
  const [on, setOn] = useControllable(checked, false, onCheckedChange);
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      disabled={disabled}
      className="eu-switch"
      onClick={() => setOn(!on)}
    >
      <span className="eu-switch-thumb" />
    </button>
  );
}

export function EvaCheckbox({
  checked,
  onCheckedChange,
  label,
  ariaLabel,
  disabled,
}: {
  checked?: boolean;
  onCheckedChange?: (next: boolean) => void;
  /** Visible text. Omit it and pass ariaLabel for a bare box, such as in a table row. */
  label?: ReactNode;
  ariaLabel?: string;
  disabled?: boolean;
}) {
  const [on, setOn] = useControllable(checked, false, onCheckedChange);
  const box = (
    <button
      type="button"
      role="checkbox"
      aria-checked={on}
      aria-label={label ? undefined : ariaLabel}
      disabled={disabled}
      className="eu-check-box"
      onClick={() => setOn(!on)}
    >
      {on && <span className="eu-check-ind">■</span>}
    </button>
  );
  if (label === undefined) return box;
  return (
    <label className="eu-check-row">
      {box}
      <span className="eu-check-label">{label}</span>
    </label>
  );
}

export function EvaRadioGroup({
  value,
  onValueChange,
  items,
}: {
  value?: string;
  onValueChange?: (next: string) => void;
  items: { value: string; label: ReactNode }[];
}) {
  const [current, set] = useControllable(value, items[0]?.value ?? '', onValueChange);
  return (
    <div className="eu-radio-group" role="radiogroup">
      {items.map((item) => (
        <label key={item.value} className="eu-radio-row">
          <button
            type="button"
            role="radio"
            aria-checked={current === item.value}
            className="eu-radio-btn"
            onClick={() => set(item.value)}
          >
            {current === item.value && <span className="eu-radio-dot" />}
          </button>
          <span className="eu-check-label">{item.label}</span>
        </label>
      ))}
    </div>
  );
}

export function EvaSegmentedControl({
  value,
  onValueChange,
  items,
}: {
  value?: string;
  onValueChange?: (next: string) => void;
  items: { value: string; label: ReactNode; tone?: 'alert' }[];
}) {
  const [current, set] = useControllable(value, items[0]?.value ?? '', onValueChange);
  return (
    <div className="eu-seg" role="radiogroup">
      {items.map((item) => (
        <button
          key={item.value}
          type="button"
          role="radio"
          aria-checked={current === item.value}
          className="eu-seg-item"
          data-tone={item.tone}
          onClick={() => set(item.value)}
        >
          {item.label}
        </button>
      ))}
    </div>
  );
}

export function EvaSlider({
  value,
  min = 0,
  max = 100,
  onValueChange,
  label,
}: {
  value?: number;
  min?: number;
  max?: number;
  onValueChange?: (next: number) => void;
  label: string;
}) {
  const [current, set] = useControllable(value, min, onValueChange);
  const track = useRef<HTMLDivElement>(null);
  const percent = ((current - min) / (max - min)) * 100;

  const fromPointer = (clientX: number) => {
    const rect = track.current?.getBoundingClientRect();
    if (!rect) return;
    const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
    set(Math.round(min + ratio * (max - min)));
  };

  return (
    <div className="eu-slider">
      <div
        className="eu-slider-ctrl"
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          fromPointer(e.clientX);
        }}
        onPointerMove={(e) => {
          if (e.buttons === 1) fromPointer(e.clientX);
        }}
      >
        <div className="eu-slider-track" ref={track}>
          <div className="eu-slider-fill" style={{ width: `${percent}%` }} />
          <div
            className="eu-slider-thumb"
            role="slider"
            tabIndex={0}
            aria-label={label}
            aria-valuemin={min}
            aria-valuemax={max}
            aria-valuenow={current}
            style={{ left: `${percent}%` }}
            onKeyDown={(e) => {
              if (e.key === 'ArrowRight' || e.key === 'ArrowUp') set(Math.min(max, current + 1));
              if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') set(Math.max(min, current - 1));
            }}
          />
        </div>
      </div>
    </div>
  );
}

export function EvaToggleGroup({
  value,
  onValueChange,
  items,
  multiple = false,
}: {
  value?: string[];
  onValueChange?: (next: string[]) => void;
  items: { value: string; label: ReactNode }[];
  multiple?: boolean;
}) {
  const [current, set] = useControllable<string[]>(value, [], onValueChange);
  const toggle = (item: string) => {
    if (!multiple) return set([item]);
    set(current.includes(item) ? current.filter((v) => v !== item) : [...current, item]);
  };
  return (
    <div className="eu-toggle-group" role="group">
      {items.map((item) => (
        <button
          key={item.value}
          type="button"
          className="eu-toggle"
          aria-pressed={current.includes(item.value)}
          onClick={() => toggle(item.value)}
        >
          {item.label}
        </button>
      ))}
    </div>
  );
}

// Tabs, accordion, collapsible

export function EvaTabs({
  value,
  onValueChange,
  items,
  children,
}: {
  value?: string;
  onValueChange?: (next: string) => void;
  items: { value: string; label: ReactNode }[];
  children?: ReactNode;
}) {
  const [current, set] = useControllable(value, items[0]?.value ?? '', onValueChange);
  const id = useId();
  return (
    <div className="eu-tabs">
      <div className="eu-tablist" role="tablist">
        {items.map((item) => (
          <button
            key={item.value}
            type="button"
            role="tab"
            id={`${id}-${item.value}`}
            aria-selected={current === item.value}
            className="eu-tab"
            onClick={() => set(item.value)}
          >
            {item.label}
          </button>
        ))}
      </div>
      <div className="eu-tabpanel" role="tabpanel" aria-labelledby={`${id}-${current}`}>
        {children}
      </div>
    </div>
  );
}

export function EvaAccordion({
  items,
  defaultOpen = [],
}: {
  items: { id: string; title: ReactNode; children: ReactNode }[];
  defaultOpen?: string[];
}) {
  const [open, setOpen] = useState<string[]>(defaultOpen);
  const toggle = (id: string) => setOpen(open.includes(id) ? open.filter((o) => o !== id) : [...open, id]);
  return (
    <div className="eu-accordion">
      {items.map((item) => {
        const expanded = open.includes(item.id);
        return (
          <div key={item.id} className="eu-acc-item">
            <div className="eu-acc-header">
              <button type="button" className="eu-acc-trigger" aria-expanded={expanded} onClick={() => toggle(item.id)}>
                {item.title}
              </button>
            </div>
            {expanded && <div className="eu-acc-panel">{item.children}</div>}
          </div>
        );
      })}
    </div>
  );
}

export function EvaCollapsible({
  title,
  defaultOpen = false,
  children,
}: {
  title: ReactNode;
  defaultOpen?: boolean;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="eu-collapsible">
      <button type="button" className="eu-btn" aria-expanded={open} onClick={() => setOpen(!open)}>
        {title}
      </button>
      {open && <div className="eu-coll-panel">{children}</div>}
    </div>
  );
}

// Dialogs, popovers, tooltips, selects

/** Modal dialog. Closes on its close button, a backdrop click, or Escape. */
export function EvaDialog({
  open,
  onOpenChange,
  title,
  children,
  variant,
  alert = false,
}: {
  open: boolean;
  onOpenChange: (next: boolean) => void;
  title: ReactNode;
  children?: ReactNode;
  variant?: string;
  /** Alert dialogs require an explicit choice, so they have no backdrop-dismiss. */
  alert?: boolean;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onOpenChange(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onOpenChange]);

  if (!open) return null;
  return (
    <>
      <div className="eu-dialog-backdrop" onClick={() => !alert && onOpenChange(false)} />
      <div
        className="eu-dialog"
        data-variant={variant}
        role={alert ? 'alertdialog' : 'dialog'}
        aria-modal="true"
        aria-label={typeof title === 'string' ? title : undefined}
      >
        <div className="eu-dialog-title">{title}</div>
        {children}
        <button type="button" className="eu-btn" onClick={() => onOpenChange(false)}>
          CLOSE
        </button>
      </div>
    </>
  );
}

export function EvaAlertDialog(props: {
  open: boolean;
  onOpenChange: (next: boolean) => void;
  title: ReactNode;
  description: ReactNode;
  confirmLabel: string;
  onConfirm: () => void;
}) {
  return (
    <EvaDialog open={props.open} onOpenChange={props.onOpenChange} title={props.title} variant="emergency" alert>
      <p className="eu-alert-desc">{props.description}</p>
      <button type="button" className="eu-btn" data-variant="emergency" onClick={props.onConfirm}>
        {props.confirmLabel}
      </button>
    </EvaDialog>
  );
}

export function EvaPopover({ trigger, title, children }: { trigger: ReactNode; title?: ReactNode; children?: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <span className="eu-popover-wrap" style={{ position: 'relative', display: 'inline-block' }}>
      <button type="button" className="eu-btn" aria-expanded={open} onClick={() => setOpen(!open)}>
        {trigger}
      </button>
      {open && (
        <div className="eu-popover" role="dialog" style={{ position: 'absolute', top: '100%', left: 0, marginTop: 8 }}>
          {title && <div className="eu-pop-title">{title}</div>}
          {children}
        </div>
      )}
    </span>
  );
}

export function EvaTooltip({ trigger, children }: { trigger: ReactNode; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <span
      className="eu-tooltip-wrap"
      style={{ position: 'relative', display: 'inline-block' }}
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
      onFocus={() => setOpen(true)}
      onBlur={() => setOpen(false)}
    >
      <button type="button" className="eu-btn" aria-describedby={open ? 'tooltip' : undefined}>
        {trigger}
      </button>
      {open && (
        <div className="eu-tooltip" role="tooltip" id="tooltip" style={{ position: 'absolute', top: '100%', left: 0, marginTop: 8 }}>
          {children}
        </div>
      )}
    </span>
  );
}

export function EvaSelect({
  value,
  onValueChange,
  items,
  label,
}: {
  value?: string;
  onValueChange?: (next: string) => void;
  items: { value: string; label: ReactNode }[];
  label: string;
}) {
  const [current, set] = useControllable(value, items[0]?.value ?? '', onValueChange);
  const [open, setOpen] = useState(false);
  const selected = items.find((i) => i.value === current);
  return (
    <div className="eu-select" style={{ position: 'relative' }}>
      <button
        type="button"
        className="eu-select-trigger"
        aria-label={label}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        {selected?.label ?? '—'}
      </button>
      {open && (
        <div className="eu-select-content" style={{ position: 'absolute', top: '100%', left: 0, right: 0, zIndex: 20 }}>
          <div className="eu-select-list" role="listbox" aria-label={label}>
            {items.map((item) => (
              <button
                key={item.value}
                type="button"
                role="option"
                aria-selected={item.value === current}
                className="eu-select-item"
                onClick={() => {
                  set(item.value);
                  setOpen(false);
                }}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
