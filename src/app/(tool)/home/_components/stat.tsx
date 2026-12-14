import { cn } from "@/shared/utils";

/** A number and what it counts; the first tile carries the brand colour. */
export function Stat({
  label,
  value,
  index,
  accent = false,
}: {
  label: string;
  value: number;
  index: number;
  accent?: boolean;
}) {
  return (
    <li
      style={{ animationDelay: `${index * 50}ms` }}
      className={cn(
        "flex motion-safe:animate-enter flex-col justify-between gap-6 rounded-xl p-5",
        accent
          ? "bg-primary text-primary-foreground"
          : "bg-surface-raised shadow-card",
      )}
    >
      <span
        className={cn(
          "font-label text-[13px] font-medium",
          accent ? "text-primary-foreground/70" : "text-foreground-muted",
        )}
      >
        {label}
      </span>
      <span className="font-display text-4xl leading-none font-semibold tracking-[-0.03em] tabular-nums">
        {value}
      </span>
    </li>
  );
}
