import type { CSSProperties, ReactNode } from "react";

/**
 * The numbered steps of the new-trip page: done steps carry a tick, the
 * current one a ring and its name in ink. `compact` is the trip page's
 * smaller set, which sits beside the agent in a narrow column.
 */
export function ProgressSteps({
  steps,
  current,
  compact = false,
  className = "",
  style,
}: {
  steps: ReactNode[];
  current: number;
  compact?: boolean;
  className?: string;
  style?: CSSProperties;
}) {
  return (
    <ol
      aria-label="Progress"
      className={`flex items-center text-[12.5px] whitespace-nowrap text-muted ${compact ? "gap-1.5 sm:gap-2" : "gap-1 sm:gap-3.5 sm:text-[13.5px]"} ${className}`}
      style={style}
    >
      {steps.map((step, index) => (
        <li
          key={index}
          aria-current={index === current ? "step" : undefined}
          className={`flex items-center aria-[current=step]:font-medium aria-[current=step]:text-ink ${compact ? "gap-1 sm:gap-[7px]" : "gap-1 sm:gap-3.5"}`}
        >
          {index > 0 && (
            <span
              aria-hidden
              className={`h-[1.5px] ${compact ? "w-3 sm:w-[22px]" : "w-2 sm:w-14"} ${index <= current ? "bg-ink" : "bg-ink/20"}`}
            />
          )}
          <span
            className={`grid size-[22px] shrink-0 place-items-center rounded-full font-mono text-[11px] ${compact ? "" : "sm:size-[26px]"} ${index < current ? "bg-ink text-paper" : index === current ? "shadow-[inset_0_0_0_1.5px_var(--color-ink)]" : "shadow-[inset_0_0_0_1.5px_rgb(29_26_22/0.25)]"}`}
          >
            {index < current ? "✓" : index + 1}
          </span>
          {step}
        </li>
      ))}
    </ol>
  );
}
