'use client';

interface CheckboxProps {
  id?: string;
  name?: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  title: string;
  meta?: string;
  disabled?: boolean;
}

export function Checkbox({
  id,
  name,
  checked,
  onChange,
  title,
  meta,
  disabled = false,
}: CheckboxProps) {
  return (
    <label className="flex items-start gap-gutter-md min-h-[44px] py-1 cursor-pointer group">
      <input
        id={id}
        name={name}
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
        className="mb-checkbox mt-0.5"
      />
      <span className="flex flex-col gap-0.5 min-w-0">
        <span
          className={`font-body text-body-md transition-colors duration-120 ease-out break-words ${
            checked
              ? 'text-outline line-through'
              : 'text-on-surface group-hover:text-primary'
          }`}
        >
          {title}
        </span>
        {meta ? (
          <span className="font-mono text-label-sm uppercase text-outline tabular-nums">
            {meta}
          </span>
        ) : null}
      </span>
    </label>
  );
}
