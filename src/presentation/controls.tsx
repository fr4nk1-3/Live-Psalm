import React from 'react';
import { cn } from '../lib/utils';
import { Input } from '../components/ui/input';
import { Label } from '../components/ui/label';
import { Slider } from '../components/ui/slider';
import { Switch } from '../components/ui/switch';
import { isHexColor, normaliseHex } from './color';

/** Compact form primitives shared by the presentation inspector and dialogs. */

export function InspectorSection({
  title,
  action,
  children,
  className
}: {
  title: string;
  action?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section className={cn('space-y-2.5 border-b border-border/70 px-3 py-3 last:border-b-0', className)}>
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-[10px] font-semibold uppercase tracking-[0.08em] text-muted-foreground">{title}</h3>
        {action}
      </div>
      {children}
    </section>
  );
}

export function ControlRow({
  label,
  children,
  hint,
  className
}: {
  label: React.ReactNode;
  children: React.ReactNode;
  hint?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('space-y-1', className)}>
      <Label className="text-[11px]">{label}</Label>
      {children}
      {hint ? <p className="text-2xs leading-snug text-muted-foreground/80">{hint}</p> : null}
    </div>
  );
}

export function NumberField({
  label,
  value,
  min,
  max,
  step = 1,
  suffix,
  disabled,
  onChange,
  className
}: {
  label: React.ReactNode;
  value: number;
  min?: number;
  max?: number;
  step?: number;
  suffix?: string;
  disabled?: boolean;
  onChange: (value: number) => void;
  className?: string;
}) {
  const [draft, setDraft] = React.useState(String(Math.round(value * 100) / 100));
  const focused = React.useRef(false);
  React.useEffect(() => {
    if (!focused.current) setDraft(String(Math.round(value * 100) / 100));
  }, [value]);
  return (
    <ControlRow label={label} className={className}>
      <div className="relative">
        <Input
          type="number"
          value={draft}
          min={min}
          max={max}
          step={step}
          disabled={disabled}
          onFocus={() => {
            focused.current = true;
          }}
          onBlur={() => {
            focused.current = false;
            setDraft(String(Math.round(value * 100) / 100));
          }}
          onChange={event => {
            setDraft(event.target.value);
            const next = Number(event.target.value);
            if (event.target.value.trim() !== '' && Number.isFinite(next)) {
              onChange(next);
            }
          }}
          className={cn('h-7 pr-8 text-xs tabular', suffix && 'pr-10')}
        />
        {suffix ? (
          <span className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-2xs text-muted-foreground">
            {suffix}
          </span>
        ) : null}
      </div>
    </ControlRow>
  );
}

export function ColorField({
  label,
  value,
  onChange,
  hint,
  className
}: {
  label: React.ReactNode;
  value: string;
  onChange: (value: string) => void;
  hint?: string;
  className?: string;
}) {
  const pickerValue = isHexColor(value) ? normaliseHex(value) : '#000000';
  return (
    <ControlRow label={label} hint={hint} className={className}>
      <div className="flex items-center gap-1.5">
        <label
          className="relative h-7 w-8 shrink-0 cursor-pointer overflow-hidden rounded-md border border-input bg-background"
          title="Pick a colour"
        >
          <span className="absolute inset-0" style={{ background: value || 'transparent' }} />
          <input
            type="color"
            value={pickerValue}
            onChange={event => onChange(event.target.value)}
            className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
            aria-label={`${typeof label === 'string' ? label : 'Colour'} picker`}
          />
        </label>
        <Input
          value={value}
          onChange={event => onChange(event.target.value)}
          spellCheck={false}
          className="h-7 flex-1 font-mono text-2xs"
          aria-label={typeof label === 'string' ? `${label} value` : 'Colour value'}
        />
      </div>
    </ControlRow>
  );
}

export function SliderField({
  label,
  value,
  min = 0,
  max = 100,
  step = 1,
  format,
  onChange,
  className
}: {
  label: React.ReactNode;
  value: number;
  min?: number;
  max?: number;
  step?: number;
  format?: (value: number) => string;
  onChange: (value: number) => void;
  className?: string;
}) {
  return (
    <div className={cn('space-y-1.5', className)}>
      <div className="flex items-baseline justify-between gap-2">
        <Label className="text-[11px]">{label}</Label>
        <span className="tabular text-2xs text-muted-foreground">
          {format ? format(value) : Math.round(value * 100) / 100}
        </span>
      </div>
      <Slider
        value={[Math.min(max, Math.max(min, value))]}
        min={min}
        max={max}
        step={step}
        onValueChange={values => onChange(values[0])}
      />
    </div>
  );
}

export function SwitchField({
  label,
  checked,
  onCheckedChange,
  hint,
  disabled
}: {
  label: React.ReactNode;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  hint?: React.ReactNode;
  disabled?: boolean;
}) {
  return (
    <div className="flex items-start justify-between gap-3">
      <div className="min-w-0 space-y-0.5">
        <Label className="block cursor-pointer text-[11px]">{label}</Label>
        {hint ? <p className="text-2xs leading-snug text-muted-foreground/80">{hint}</p> : null}
      </div>
      <Switch checked={checked} disabled={disabled} onCheckedChange={onCheckedChange} className="mt-0.5" />
    </div>
  );
}

export interface SegmentedOption<T extends string> {
  value: T;
  label?: string;
  title?: string;
  icon?: React.ReactNode;
}

export function Segmented<T extends string>({
  value,
  options,
  onChange,
  className
}: {
  value: T;
  options: SegmentedOption<T>[];
  onChange: (value: T) => void;
  className?: string;
}) {
  return (
    <div
      className={cn(
        'inline-flex h-7 w-full items-center gap-0.5 rounded-md border border-border bg-background/60 p-0.5',
        className
      )}
    >
      {options.map(option => (
        <button
          key={option.value}
          type="button"
          title={option.title || option.label}
          aria-label={option.title || option.label}
          aria-pressed={value === option.value}
          onClick={() => onChange(option.value)}
          className={cn(
            'flex h-6 flex-1 items-center justify-center gap-1 rounded-sm px-1 text-2xs font-medium transition-colors',
            value === option.value
              ? 'bg-accent text-accent-foreground'
              : 'text-muted-foreground hover:text-foreground'
          )}
        >
          {option.icon}
          {option.label ? <span className="truncate">{option.label}</span> : null}
        </button>
      ))}
    </div>
  );
}

/** Two compact buttons that behave like a micro toolbar. */
export function InlineButtons({ children, className }: { children: React.ReactNode; className?: string }) {
  return <div className={cn('flex items-center gap-1', className)}>{children}</div>;
}
