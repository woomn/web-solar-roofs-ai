export type UIconName =
  | "angle-down" | "angle-right" | "arrow-left" | "arrow-right"
  | "bolt" | "chart-histogram" | "check" | "check-circle" | "clock"
  | "cloud-upload" | "cross-small" | "document" | "file-chart-line" | "file-upload"
  | "home" | "marker" | "picture" | "print" | "search" | "settings" | "solar-panel"
  | "spinner" | "table-list" | "time-past" | "trash" | "triangle-warning";

export default function UIcon({ name, size = 16, className = "" }: {
  name: UIconName;
  size?: number;
  className?: string;
}) {
  return (
    <span
      aria-hidden="true"
      className={`fi-rr-${name} inline-grid shrink-0 place-items-center leading-none ${className}`}
      style={{ fontSize: size, width: size, height: size }}
    />
  );
}
