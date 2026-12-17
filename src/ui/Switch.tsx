/** On/off switch (role="switch"). The visible label is part of the button, so the whole row is the target. */
export function Switch({ checked, onChange, label, disabled }: {
  checked: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean;
}) {
  return (
    <button type="button" role="switch" aria-checked={checked} className="px-switch" disabled={disabled} onClick={() => onChange(!checked)}>
      <span className="px-label">{label}</span>
      <span className={`px-switch-track ${checked ? 'on' : ''}`} aria-hidden="true">
        <span className="px-switch-knob" />
        <span className="px-switch-text">{checked ? 'ON' : 'OFF'}</span>
      </span>
    </button>
  );
}

/** A row of mutually exclusive options. Each option is a toggle button with aria-pressed. */
export function Segmented<T extends string | number>({ options, value, onChange, label }: {
  options: { value: T; label: string }[]; value: T; onChange: (v: T) => void; label: string;
}) {
  return (
    <div className="px-seg" role="group" aria-label={label}>
      {options.map((o) => (
        <button key={String(o.value)} type="button" aria-pressed={o.value === value} className={o.value === value ? 'on' : ''} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}
