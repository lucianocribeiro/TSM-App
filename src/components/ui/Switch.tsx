import type { ButtonHTMLAttributes } from "react";
import { cx } from "./cx";

export type SwitchProps = Omit<ButtonHTMLAttributes<HTMLButtonElement>, "role" | "aria-checked" | "onChange"> & {
  checked: boolean;
  // The accessible name (no visible label inside the switch).
  label: string;
  onChange: (checked: boolean) => void;
};

// An on/off switch (role="switch"), colors from the theme tokens: the track
// in the accent with a surface knob when on, a faint track with an ink-soft
// knob when off (visible in both themes); dimmed when disabled.
export function Switch({ checked, label, onChange, disabled, className, ...props }: SwitchProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cx(
        "relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border transition-colors disabled:cursor-not-allowed disabled:opacity-55",
        checked ? "border-accent bg-accent" : "border-line bg-line-soft",
        className,
      )}
      {...props}
    >
      <span
        aria-hidden="true"
        className={cx(
          "inline-block size-[18px] rounded-full shadow transition-transform",
          checked ? "translate-x-[22px] bg-surface" : "translate-x-[2px] bg-ink-soft",
        )}
      />
    </button>
  );
}
