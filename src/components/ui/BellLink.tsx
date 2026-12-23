import type { Ref } from "react";
import { cx } from "./cx";

export type BellLinkProps = {
  // Accessible name, with the exact counts.
  label: string;
  // Badge text ("3", "9+"); no badge when null.
  badge: string | null;
  // Whether the panel it controls is open, and the panel's id.
  expanded: boolean;
  controls: string;
  onClick: () => void;
  ref?: Ref<HTMLButtonElement>;
  className?: string;
};

// The bell: a button that opens a panel (F3-02; a link before), with an
// optional count badge. Neutral (ink) with no badge; accent badge when there
// is something to see.
export function BellLink({ label, badge, expanded, controls, onClick, ref, className }: BellLinkProps) {
  return (
    <button
      ref={ref}
      type="button"
      aria-label={label}
      title={label}
      aria-haspopup="dialog"
      aria-expanded={expanded}
      aria-controls={expanded ? controls : undefined}
      onClick={onClick}
      data-testid="campana"
      className={cx(
        "relative inline-flex size-9 cursor-pointer items-center justify-center rounded-md border border-line text-rail-ink transition-colors hover:border-accent hover:text-accent-deep",
        className,
      )}
    >
      <svg aria-hidden="true" viewBox="0 0 24 24" className="size-[18px]" fill="none" stroke="currentColor" strokeWidth="1.6">
        <path d="M6 16V11a6 6 0 1 1 12 0v5l1.5 2h-15L6 16Z" strokeLinejoin="round" />
        <path d="M10 20.5a2 2 0 0 0 4 0" strokeLinecap="round" />
      </svg>
      {badge ? (
        <span
          data-testid="campana-conteo"
          className="absolute -right-2 -top-2 min-w-5 rounded-full border border-accent bg-rail px-1 text-center text-[10.5px] font-semibold leading-[18px] text-accent-deep tabular-nums"
        >
          {badge}
        </span>
      ) : null}
    </button>
  );
}
